import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import {
  canTransitionGateLog,
  initialGateLogStatus,
  type GateCategory,
  type GateDirection,
  type GateStatus,
} from "../lib/gateLog";
import { DAY_MS } from "../lib/constants";
import { freeReference } from "./references";
import { notifyUsers } from "./notify";
import { hasAnyCapability, hasCapability, memberOrNull } from "./permissions";
import { scheduleWorkshopMemorySync } from "./aiMemory";
import { GATE_LOG_STATUSES, gateLogStatusValidator } from "./schema";

const directionValidator = v.union(
  v.literal("in"),
  v.literal("out"),
  v.literal("internal"),
);

const categoryValidator = v.union(
  v.literal("parcel"),
  v.literal("material"),
  v.literal("equipment"),
  v.literal("part"),
  v.literal("other"),
);

const statusValidator = gateLogStatusValidator;

async function requireGateViewer(ctx: QueryCtx): Promise<Doc<"users">> {
  const user = await memberOrNull(ctx);
  if (!user) {
    throw new ConvexError("Debes iniciar sesión para ver Entradas y Salidas.");
  }
  const allowed = await hasAnyCapability(ctx, user, [
    "viewGateLog",
    "manageGateLog",
  ]);
  if (!allowed) {
    throw new ConvexError(
      "No tienes permisos para consultar el libro de Entradas y Salidas.",
    );
  }
  return user;
}

async function requireGateManager(ctx: MutationCtx): Promise<Doc<"users">> {
  const user = await memberOrNull(ctx);
  if (!user) {
    throw new ConvexError(
      "Debes iniciar sesión para registrar entradas o salidas.",
    );
  }
  const allowed = await hasCapability(ctx, user, "manageGateLog");
  if (!allowed) {
    throw new ConvexError(
      "No tienes permisos para registrar o modificar entradas y salidas.",
    );
  }
  return user;
}

function actorLabel(user: Doc<"users">): string {
  return user.name?.trim() || user.email?.trim() || "Usuario";
}

function cleanOptional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Helper interno para registrar automáticamente asientos en `workshopGateLog`
 * desde movimientos de stock, movimientos de equipos, SAT externo o compras.
 */
export async function recordAutoGateMovement(
  ctx: MutationCtx,
  args: {
    direction: GateDirection;
    category: GateCategory;
    status?: GateStatus;
    title: string;
    quantity?: number;
    unit?: string;
    carrier?: string;
    trackingNumber?: string;
    origin?: string;
    destination?: string;
    recipientName?: string;
    expectedAt?: number;
    equipmentId?: Id<"equipment">;
    sparePartId?: Id<"spareParts">;
    incidentId?: Id<"incidents">;
    purchaseOrderId?: Id<"purchaseOrders">;
    requestId?: Id<"partRequests">;
    sourceTable: string;
    sourceId: string;
    notes?: string;
    actorId?: Id<"users">;
    actorName: string;
    createdAt?: number;
  },
): Promise<Id<"workshopGateLog">> {
  const existing = await ctx.db
    .query("workshopGateLog")
    .withIndex("by_source", (q) =>
      q.eq("sourceTable", args.sourceTable).eq("sourceId", args.sourceId),
    )
    .first();
  if (existing) {
    return existing._id;
  }

  const now = args.createdAt ?? Date.now();
  const reference = await freeReference(ctx, "gateLog");
  const status = args.status ?? GATE_LOG_STATUSES.RECORDED;
  const id = await ctx.db.insert("workshopGateLog", {
    reference,
    direction: args.direction,
    category: args.category,
    status,
    title: args.title.trim() || "Movimiento",
    ...(args.quantity !== undefined ? { quantity: args.quantity } : {}),
    ...(cleanOptional(args.unit) ? { unit: cleanOptional(args.unit) } : {}),
    ...(cleanOptional(args.carrier)
      ? { carrier: cleanOptional(args.carrier) }
      : {}),
    ...(cleanOptional(args.trackingNumber)
      ? { trackingNumber: cleanOptional(args.trackingNumber) }
      : {}),
    ...(cleanOptional(args.origin)
      ? { origin: cleanOptional(args.origin) }
      : {}),
    ...(cleanOptional(args.destination)
      ? { destination: cleanOptional(args.destination) }
      : {}),
    ...(cleanOptional(args.recipientName)
      ? { recipientName: cleanOptional(args.recipientName) }
      : {}),
    ...(args.expectedAt !== undefined ? { expectedAt: args.expectedAt } : {}),
    ...(args.equipmentId ? { equipmentId: args.equipmentId } : {}),
    ...(args.sparePartId ? { sparePartId: args.sparePartId } : {}),
    ...(args.incidentId ? { incidentId: args.incidentId } : {}),
    ...(args.purchaseOrderId ? { purchaseOrderId: args.purchaseOrderId } : {}),
    ...(args.requestId ? { requestId: args.requestId } : {}),
    sourceTable: args.sourceTable,
    sourceId: args.sourceId,
    ...(cleanOptional(args.notes) ? { notes: cleanOptional(args.notes) } : {}),
    ...(args.actorId ? { actorId: args.actorId } : {}),
    actorName: args.actorName.trim() || "Sistema",
    createdAt: now,
    updatedAt: now,
  });
  await scheduleWorkshopMemorySync(ctx, "movements", id);
  return id;
}

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireGateManager(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

export const stats = query({
  args: {},
  handler: async (ctx) => {
    const user = await memberOrNull(ctx);
    if (!user) return null;
    const allowed = await hasAnyCapability(ctx, user, [
      "viewGateLog",
      "manageGateLog",
    ]);
    if (!allowed) return null;

    const all = await ctx.db
      .query("workshopGateLog")
      .withIndex("by_createdAt")
      .order("desc")
      .take(400);

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayCutoff = startOfToday.getTime();
    const now = Date.now();

    let entriesToday = 0;
    let exitsToday = 0;
    let pendingParcels = 0;
    let pendingDispatch = 0;
    let expectedCount = 0;
    let overdueCount = 0;

    for (const row of all) {
      if (row.createdAt >= todayCutoff) {
        if (
          row.direction === "in" &&
          row.status !== GATE_LOG_STATUSES.EXPECTED
        ) {
          entriesToday += 1;
        } else if (row.direction === "out") {
          exitsToday += 1;
        }
      }
      if (row.category === "parcel" && row.status === GATE_LOG_STATUSES.RECEIVED) {
        pendingParcels += 1;
      }
      if (row.status === GATE_LOG_STATUSES.PENDING_DISPATCH) {
        pendingDispatch += 1;
        if (row.expectedAt !== undefined && row.expectedAt < now) {
          overdueCount += 1;
        }
      }
      if (row.status === GATE_LOG_STATUSES.EXPECTED) {
        expectedCount += 1;
        if (row.expectedAt !== undefined && row.expectedAt < now) {
          overdueCount += 1;
        }
      }
    }

    return {
      totalLoaded: all.length,
      entriesToday,
      exitsToday,
      pendingParcels,
      pendingDispatch,
      expectedCount,
      overdueCount,
      badgeCount: pendingParcels + pendingDispatch,
    };
  },
});

export const list = query({
  args: {
    category: v.optional(categoryValidator),
    direction: v.optional(directionValidator),
    status: v.optional(statusValidator),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireGateViewer(ctx);
    const limit = Math.min(250, Math.max(20, args.limit ?? 150));

    const rows = await ctx.db
      .query("workshopGateLog")
      .withIndex("by_createdAt")
      .order("desc")
      .take(400);

    const search = (args.search ?? "").trim().toLowerCase();
    const filtered = rows
      .filter((row) => {
        if (args.category && row.category !== args.category) return false;
        if (args.direction && row.direction !== args.direction) return false;
        if (args.status && row.status !== args.status) return false;
        if (!search) return true;
        const haystack = [
          row.reference,
          row.title,
          row.carrier,
          row.trackingNumber,
          row.origin,
          row.destination,
          row.storageLocation,
          row.recipientName,
          row.actorName,
          row.notes,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(search);
      })
      .slice(0, limit);

    return await Promise.all(
      filtered.map(async (row) => ({
        ...row,
        photoUrl: row.photoStorageId
          ? await ctx.storage.getUrl(row.photoStorageId)
          : null,
      })),
    );
  },
});

export const listUsersForRecipient = query({
  args: {},
  handler: async (ctx) => {
    await requireGateViewer(ctx);
    const users = await ctx.db.query("users").collect();
    return users
      .filter((u) => u.active !== false && u.isAnonymous !== true)
      .map((u) => ({
        _id: u._id,
        name: u.name?.trim() || u.email?.trim() || "Usuario",
        role: u.role ?? "technician",
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  },
});

export const createEntry = mutation({
  args: {
    direction: directionValidator,
    category: categoryValidator,
    provisional: v.optional(v.boolean()),
    expected: v.optional(v.boolean()),
    title: v.string(),
    quantity: v.optional(v.number()),
    unit: v.optional(v.string()),
    carrier: v.optional(v.string()),
    trackingNumber: v.optional(v.string()),
    packagesCount: v.optional(v.number()),
    origin: v.optional(v.string()),
    destination: v.optional(v.string()),
    storageLocation: v.optional(v.string()),
    recipientUserId: v.optional(v.id("users")),
    recipientName: v.optional(v.string()),
    expectedAt: v.optional(v.number()),
    photoStorageId: v.optional(v.id("_storage")),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<Id<"workshopGateLog">> => {
    const actor = await requireGateManager(ctx);
    const title = args.title.trim();
    if (!title) {
      throw new ConvexError("Indica una descripción breve del registro.");
    }

    let recipientName = cleanOptional(args.recipientName);
    if (args.recipientUserId && !recipientName) {
      const recUser = await ctx.db.get(args.recipientUserId);
      if (recUser) {
        recipientName = recUser.name?.trim() || recUser.email?.trim();
      }
    }

    const now = Date.now();
    const reference = await freeReference(ctx, "gateLog");
    const status = initialGateLogStatus({
      direction: args.direction,
      category: args.category,
      provisional: args.provisional,
      expected: args.expected,
    });

    const id = await ctx.db.insert("workshopGateLog", {
      reference,
      direction: args.direction,
      category: args.category,
      status,
      ...(args.provisional ? { provisional: true } : {}),
      title,
      ...(args.quantity !== undefined && Number.isFinite(args.quantity)
        ? { quantity: args.quantity }
        : {}),
      ...(cleanOptional(args.unit) ? { unit: cleanOptional(args.unit) } : {}),
      ...(cleanOptional(args.carrier)
        ? { carrier: cleanOptional(args.carrier) }
        : {}),
      ...(cleanOptional(args.trackingNumber)
        ? { trackingNumber: cleanOptional(args.trackingNumber) }
        : {}),
      ...(args.packagesCount !== undefined &&
      Number.isFinite(args.packagesCount) &&
      args.packagesCount > 0
        ? { packagesCount: Math.round(args.packagesCount) }
        : {}),
      ...(cleanOptional(args.origin)
        ? { origin: cleanOptional(args.origin) }
        : {}),
      ...(cleanOptional(args.destination)
        ? { destination: cleanOptional(args.destination) }
        : {}),
      ...(cleanOptional(args.storageLocation)
        ? { storageLocation: cleanOptional(args.storageLocation) }
        : {}),
      ...(args.recipientUserId
        ? { recipientUserId: args.recipientUserId }
        : {}),
      ...(recipientName ? { recipientName } : {}),
      ...(args.expectedAt !== undefined ? { expectedAt: args.expectedAt } : {}),
      ...(args.photoStorageId ? { photoStorageId: args.photoStorageId } : {}),
      ...(cleanOptional(args.notes)
        ? { notes: cleanOptional(args.notes) }
        : {}),
      actorId: actor._id,
      actorName: actorLabel(actor),
      createdAt: now,
      updatedAt: now,
    });

    // Notificamos al destinatario interno si llegó un paquete/material para él
    if (
      args.recipientUserId &&
      args.direction === "in" &&
      status !== GATE_LOG_STATUSES.EXPECTED
    ) {
      await notifyUsers(
        ctx,
        [args.recipientUserId],
        `Ha llegado ${args.category === "parcel" ? "un paquete" : "material"} para ti (${reference}: ${title})`,
        undefined,
        actor._id,
      );
    }

    await scheduleWorkshopMemorySync(ctx, "movements", id);
    return id;
  },
});

export const transitionStatus = mutation({
  args: {
    id: v.id("workshopGateLog"),
    nextStatus: statusValidator,
    recipientName: v.optional(v.string()),
    storageLocation: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireGateManager(ctx);
    const row = await ctx.db.get(args.id);
    if (!row) {
      throw new ConvexError("El registro de entrada/salida ya no existe.");
    }
    if (!canTransitionGateLog(row.status, args.nextStatus)) {
      throw new ConvexError(
        `No se puede pasar de «${row.status}» a «${args.nextStatus}».`,
      );
    }

    const now = Date.now();
    const nextNotes = cleanOptional(args.notes)
      ? [row.notes, `${actorLabel(actor)}: ${cleanOptional(args.notes)}`]
          .filter(Boolean)
          .join("\n")
      : row.notes;

    await ctx.db.patch(args.id, {
      status: args.nextStatus,
      ...(cleanOptional(args.recipientName)
        ? { recipientName: cleanOptional(args.recipientName) }
        : {}),
      ...(cleanOptional(args.storageLocation)
        ? { storageLocation: cleanOptional(args.storageLocation) }
        : {}),
      ...(args.nextStatus === GATE_LOG_STATUSES.DELIVERED
        ? { deliveredAt: now }
        : {}),
      ...(args.nextStatus === GATE_LOG_STATUSES.DISPATCHED
        ? { dispatchedAt: now }
        : {}),
      ...(nextNotes ? { notes: nextNotes } : {}),
      updatedAt: now,
    });

    // Si se recibe un paquete esperado que tenía destinatario interno, avisamos
    if (
      row.status === GATE_LOG_STATUSES.EXPECTED &&
      args.nextStatus === GATE_LOG_STATUSES.RECEIVED &&
      row.recipientUserId
    ) {
      await notifyUsers(
        ctx,
        [row.recipientUserId],
        `Ha llegado el envío esperado (${row.reference}: ${row.title})`,
        row.incidentId,
        actor._id,
      );
    }

    await scheduleWorkshopMemorySync(ctx, "movements", args.id);
  },
});

/** Da salida a un material provisional en tránsito creando su asiento de salida vinculado. */
export const dispatchTransit = mutation({
  args: {
    id: v.id("workshopGateLog"),
    destination: v.string(),
    carrier: v.optional(v.string()),
    trackingNumber: v.optional(v.string()),
    recipientName: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<Id<"workshopGateLog">> => {
    const actor = await requireGateManager(ctx);
    const entry = await ctx.db.get(args.id);
    if (!entry) {
      throw new ConvexError("El registro de tránsito ya no existe.");
    }
    if (!canTransitionGateLog(entry.status, GATE_LOG_STATUSES.DISPATCHED)) {
      throw new ConvexError(
        "Solo se puede dar salida a material pendiente de envío o recibido.",
      );
    }
    const destination = args.destination.trim() || entry.destination || "";
    if (!destination) {
      throw new ConvexError("Indica el destino de la salida o envío.");
    }

    const now = Date.now();
    const outReference = await freeReference(ctx, "gateLog");
    const outId = await ctx.db.insert("workshopGateLog", {
      reference: outReference,
      direction: "out",
      category: entry.category,
      status: GATE_LOG_STATUSES.DISPATCHED,
      title: entry.title,
      ...(entry.quantity !== undefined ? { quantity: entry.quantity } : {}),
      ...(entry.unit ? { unit: entry.unit } : {}),
      ...(cleanOptional(args.carrier)
        ? { carrier: cleanOptional(args.carrier) }
        : {}),
      ...(cleanOptional(args.trackingNumber)
        ? { trackingNumber: cleanOptional(args.trackingNumber) }
        : {}),
      origin: entry.storageLocation ?? "Taller",
      destination,
      ...(cleanOptional(args.recipientName)
        ? { recipientName: cleanOptional(args.recipientName) }
        : {}),
      linkedEntryId: entry._id,
      ...(entry.equipmentId ? { equipmentId: entry.equipmentId } : {}),
      ...(entry.sparePartId ? { sparePartId: entry.sparePartId } : {}),
      ...(entry.incidentId ? { incidentId: entry.incidentId } : {}),
      ...(entry.purchaseOrderId
        ? { purchaseOrderId: entry.purchaseOrderId }
        : {}),
      dispatchedAt: now,
      ...(cleanOptional(args.notes)
        ? { notes: cleanOptional(args.notes) }
        : {}),
      actorId: actor._id,
      actorName: actorLabel(actor),
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.patch(entry._id, {
      status: GATE_LOG_STATUSES.DISPATCHED,
      dispatchedAt: now,
      linkedEntryId: outId,
      destination,
      updatedAt: now,
    });

    await scheduleWorkshopMemorySync(ctx, "movements", entry._id);
    await scheduleWorkshopMemorySync(ctx, "movements", outId);
    return outId;
  },
});

export const removeEntry = mutation({
  args: { id: v.id("workshopGateLog") },
  handler: async (ctx, args) => {
    const actor = await requireGateManager(ctx);
    const row = await ctx.db.get(args.id);
    if (!row) return;
    if (row.sourceTable && actor.role !== "admin") {
      throw new ConvexError(
        "Los asientos automáticos solo pueden ser eliminados por un administrador.",
      );
    }
    await ctx.db.delete(args.id);
    await scheduleWorkshopMemorySync(ctx, "movements", args.id);
  },
});

/** Resumen rápido de entradas en tránsito vencidas (> 0) para el panel de analítica. */
export async function countOverdueGateLog(ctx: QueryCtx): Promise<number> {
  const now = Date.now();
  const [expected, pending] = await Promise.all([
    ctx.db
      .query("workshopGateLog")
      .withIndex("by_status", (q) => q.eq("status", GATE_LOG_STATUSES.EXPECTED))
      .collect(),
    ctx.db
      .query("workshopGateLog")
      .withIndex("by_status", (q) =>
        q.eq("status", GATE_LOG_STATUSES.PENDING_DISPATCH),
      )
      .collect(),
  ]);
  return [...expected, ...pending].filter(
    (r) =>
      (r.expectedAt !== undefined && r.expectedAt < now) ||
      now - r.createdAt > 7 * DAY_MS,
  ).length;
}
