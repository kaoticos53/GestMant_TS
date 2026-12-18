import { ConvexError, v } from "convex/values";
import { Id } from "./_generated/dataModel";
import {
  QueryCtx,
  internalMutation,
  mutation,
  query,
} from "./_generated/server";
import { secureMutation } from "./_auth/secureMutation";
import { memberOrNull, moderatorIds } from "./permissions";
import { notifyUsers } from "./notify";
import { richDocToStore } from "../lib/richDoc";
import {
  PREVENTIVE_STATUS_META,
  computePreventiveSchedule,
  computeWarrantyStatus,
} from "../lib/maintenancePlan";
import { DAY_MS } from "../lib/constants";

/** Historial completo, de la intervención más reciente a la más antigua. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    // Invitado o cuenta de baja: vacío en vez de error. El panel pide esta lista
    // al montar y, además, el historial no es del invitado: no debe ver el del
    // taller. Las escrituras siguen exigiendo una cuenta (`requireManager`).
    if ((await memberOrNull(ctx)) === null) return [];
    const records = await ctx.db.query("maintenanceRecords").collect();
    return records.sort((a, b) => b.performedAt - a.performedAt);
  },
});

const recordArgs = {
  equipmentId: v.id("equipment"),
  kind: v.union(v.literal("repair"), v.literal("preventive")),
  title: v.string(),
  description: v.optional(v.string()),
  performedAt: v.number(),
  technician: v.optional(v.string()),
  requestId: v.optional(v.id("partRequests")),
  checklistResults: v.optional(
    v.array(v.object({ item: v.string(), done: v.boolean() })),
  ),
};

async function validateRecord(
  ctx: QueryCtx,
  args: {
    equipmentId: Id<"equipment">;
    title: string;
    performedAt: number;
  },
) {
  if (!args.title.trim()) {
    throw new ConvexError("El resumen de la intervención es obligatorio.");
  }
  // Un día de margen para no tropezar con las franjas horarias
  if (args.performedAt > Date.now() + 24 * 60 * 60 * 1000) {
    throw new ConvexError("La fecha de la intervención no puede ser futura.");
  }
  const equipment = await ctx.db.get(args.equipmentId);
  if (!equipment) throw new ConvexError("El equipo ya no existe.");
}

const MAINTENANCE_MUTATION_GUARD = {
  capability: "manageEquipment" as const,
  identityMessage: "Debes iniciar sesión para registrar intervenciones.",
  denyMessage:
    "No tienes permisos para registrar intervenciones. Revisa la configuración de tu rol con el administrador.",
};

export const create = mutation({
  args: recordArgs,
  handler: secureMutation(
    MAINTENANCE_MUTATION_GUARD,
    recordArgs,
    async (ctx, args) => {
      await validateRecord(ctx, args);

      const now = Date.now();
      // La descripción es la nota de la intervención y se escribe con formato: se
      // guarda su documento tal cual (y sin restos cuando se queda vacía). Una
      // nota de antes, en texto plano, se guarda igual que estaba.
      const description = richDocToStore(args.description);
      await ctx.db.insert("maintenanceRecords", {
        equipmentId: args.equipmentId,
        kind: args.kind,
        title: args.title.trim(),
        ...(description ? { description } : {}),
        performedAt: args.performedAt,
        ...(args.technician?.trim()
          ? { technician: args.technician.trim() }
          : {}),
        ...(args.requestId ? { requestId: args.requestId } : {}),
        ...(args.checklistResults ? { checklistResults: args.checklistResults } : {}),
        createdAt: now,
        updatedAt: now,
      });
    },
  ),
});

const updateRecordArgs = {
  id: v.id("maintenanceRecords"),
  ...recordArgs,
};

export const update = mutation({
  args: updateRecordArgs,
  handler: secureMutation(
    MAINTENANCE_MUTATION_GUARD,
    updateRecordArgs,
    async (ctx, args) => {
      const record = await ctx.db.get(args.id);
      if (!record) throw new ConvexError("La intervención ya no existe.");
      await validateRecord(ctx, args);

      await ctx.db.patch(args.id, {
        equipmentId: args.equipmentId,
        kind: args.kind,
        title: args.title.trim(),
        // `undefined` en patch elimina el campo: así se vacían los opcionales, y
        // una nota con formato se guarda tal cual la entrega el editor.
        description: richDocToStore(args.description),
        performedAt: args.performedAt,
        technician: args.technician?.trim() || undefined,
        requestId: args.requestId,
        updatedAt: Date.now(),
      });
    },
  ),
});

const removeRecordArgs = { id: v.id("maintenanceRecords") };

export const remove = mutation({
  args: removeRecordArgs,
  handler: secureMutation(
    MAINTENANCE_MUTATION_GUARD,
    removeRecordArgs,
    async (ctx, args) => {
      const record = await ctx.db.get(args.id);
      if (!record) throw new ConvexError("La intervención ya no existe.");
      await ctx.db.delete(args.id);
    },
  ),
});

/** Agenda de mantenimiento preventivo y garantías de todos los equipos activos. */
export const schedule = query({
  args: {},
  handler: async (ctx) => {
    if ((await memberOrNull(ctx)) === null) return [];

    const [equipment, records, models] = await Promise.all([
      ctx.db.query("equipment").collect(),
      ctx.db.query("maintenanceRecords").collect(),
      ctx.db.query("equipmentModels").collect(),
    ]);

    const lastPreventiveByEq = new Map<string, number>();
    for (const rec of records) {
      if (rec.kind !== "preventive") continue;
      const prev = lastPreventiveByEq.get(rec.equipmentId) ?? 0;
      if (rec.performedAt > prev) {
        lastPreventiveByEq.set(rec.equipmentId, rec.performedAt);
      }
    }

    const checklistByModel = new Map<string, string[]>();
    for (const model of models) {
      if (model.checklist && model.checklist.length > 0) {
        checklistByModel.set(model._id, model.checklist);
      }
    }

    const now = Date.now();
    return equipment
      .filter(
        (eq) =>
          eq.decommissionDate === undefined &&
          (eq.maintenanceIntervalDays !== undefined ||
            eq.warrantyEndDate !== undefined),
      )
      .map((eq) => {
        const lastPerformedAt = lastPreventiveByEq.get(eq._id);
        const preventive = computePreventiveSchedule({
          intervalDays: eq.maintenanceIntervalDays,
          lastPerformedAt,
          createdAt: eq.createdAt,
          now,
        });
        const warranty = computeWarrantyStatus({
          warrantyEndDate: eq.warrantyEndDate,
          now,
        });
        return {
          equipmentId: eq._id,
          code: eq.code ?? "",
          name: eq.name,
          brand: eq.brand ?? "",
          model: eq.model,
          location: eq.location ?? "",
          maintenanceIntervalDays: eq.maintenanceIntervalDays,
          lastPerformedAt: lastPerformedAt ?? null,
          preventiveStatus: preventive.status,
          dueAt: preventive.dueAt,
          daysRemaining: preventive.daysRemaining,
          warrantyEndDate: eq.warrantyEndDate ?? null,
          warrantyStatus: warranty.status,
          warrantyDaysRemaining: warranty.daysRemaining,
          checklist: eq.modelId ? (checklistByModel.get(eq.modelId) ?? []) : [],
        };
      })
      .sort((a, b) => {
        const rankDiff =
          PREVENTIVE_STATUS_META[a.preventiveStatus].rank -
          PREVENTIVE_STATUS_META[b.preventiveStatus].rank;
        if (rankDiff !== 0) return rankDiff;
        return (a.daysRemaining ?? 9999) - (b.daysRemaining ?? 9999);
      });
  },
});

const ALERT_COOLDOWN_MS = 7 * DAY_MS;

/** Cron diario: avisa de mantenimientos preventivos vencidos/próximos y garantías por caducar. */
export const notifyDuePreventives = internalMutation({
  args: {},
  handler: async (ctx) => {
    const [equipment, records, recipients] = await Promise.all([
      ctx.db.query("equipment").collect(),
      ctx.db.query("maintenanceRecords").collect(),
      moderatorIds(ctx),
    ]);
    if (recipients.length === 0) return { notified: 0 };

    const lastPreventiveByEq = new Map<string, number>();
    for (const rec of records) {
      if (rec.kind !== "preventive") continue;
      const prev = lastPreventiveByEq.get(rec.equipmentId) ?? 0;
      if (rec.performedAt > prev) {
        lastPreventiveByEq.set(rec.equipmentId, rec.performedAt);
      }
    }

    const now = Date.now();
    let notified = 0;

    for (const eq of equipment) {
      if (eq.decommissionDate !== undefined) continue;
      const label = `${eq.code ? `${eq.code} · ` : ""}${eq.name} (${eq.model})`;

      const preventive = computePreventiveSchedule({
        intervalDays: eq.maintenanceIntervalDays,
        lastPerformedAt: lastPreventiveByEq.get(eq._id),
        createdAt: eq.createdAt,
        now,
      });
      const canAlertPrev =
        (preventive.status === "overdue" || preventive.status === "due_soon") &&
        (eq.preventiveAlertedAt === undefined ||
          now - eq.preventiveAlertedAt >= ALERT_COOLDOWN_MS);

      if (canAlertPrev) {
        const msg =
          preventive.status === "overdue"
            ? `Mantenimiento preventivo vencido: ${label}`
            : `Mantenimiento preventivo próximo (${preventive.daysRemaining} d): ${label}`;
        await notifyUsers(ctx, recipients, msg);
        await ctx.db.patch(eq._id, { preventiveAlertedAt: now });
        notified += 1;
      }

      const warranty = computeWarrantyStatus({
        warrantyEndDate: eq.warrantyEndDate,
        now,
      });
      const canAlertWarranty =
        warranty.status === "expiring_soon" &&
        warranty.daysRemaining !== null &&
        warranty.daysRemaining <= 15 &&
        (eq.warrantyAlertedAt === undefined ||
          now - eq.warrantyAlertedAt >= ALERT_COOLDOWN_MS);

      if (canAlertWarranty) {
        await notifyUsers(
          ctx,
          recipients,
          `Garantía próxima a vencer (${warranty.daysRemaining} d): ${label}`,
        );
        await ctx.db.patch(eq._id, { warrantyAlertedAt: now });
        notified += 1;
      }
    }

    return { notified };
  },
});
