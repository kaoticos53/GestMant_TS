import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { QueryCtx, internalMutation, mutation, query } from "./_generated/server";
import { richDocToStore } from "../lib/richDoc";
import { computeInventoryCountDeltas } from "../lib/inventoryStock";
import { validateReplacementPart } from "../lib/partLifecycle";
import { secureMutation } from "./_auth/secureMutation";
import { recordStockMovement } from "./_inventory/movements";
import { reconcileReservedStockImpl } from "./_inventory/reservedStock";
import { syncDashboardStatsIfPresent } from "./_stats/dashboardStats";
import { resolveCatalogId } from "./_catalogs/resolve";
import type { IdentityIssue } from "./permissions";
import { hasAnyCapability, memberOrNull } from "./permissions";
import { scheduleWorkshopMemorySync } from "./aiMemory";

/** Lo que se le dice a quien no puede tocar el catálogo. */
const PART_DENY =
  "No tienes permisos para gestionar el catálogo. Revisa la configuración de tu rol con el administrador.";

/** El aviso de quien no ha entrado, según lo que le pase a su sesión. */
const PART_IDENTITY = (issue: IdentityIssue): string =>
  issue === "anonima"
    ? "Debes iniciar sesión con una cuenta registrada para gestionar los repuestos."
    : issue === "inactiva"
      ? "Esta cuenta ha sido dada de baja o no está activa."
      : "Debes iniciar sesión para gestionar los repuestos.";

/** Valida que los equipos existan y devuelve sus ids. */
async function compatibleIds(
  ctx: QueryCtx,
  ids: Id<"equipment">[],
): Promise<Id<"equipment">[]> {
  const unique = [...new Set(ids)];
  for (const id of unique) {
    const item = await ctx.db.get(id);
    if (!item) {
      throw new ConvexError("Uno de los equipos seleccionados ya no existe en el inventario.");
    }
  }
  return unique;
}

/** Valida que los modelos de equipo existan y devuelve sus ids. */
async function compatibleModelIds(
  ctx: QueryCtx,
  ids: Id<"equipmentModels">[],
): Promise<Id<"equipmentModels">[]> {
  const unique = [...new Set(ids)];
  for (const id of unique) {
    const item = await ctx.db.get(id);
    if (!item) {
      throw new ConvexError("Uno de los modelos seleccionados ya no existe en el catálogo.");
    }
  }
  return unique;
}

/** Igual que `compatibleIds`, listo para esparcir en un insert. */
async function compatibleDocs(
  ctx: QueryCtx,
  equipmentIds: Id<"equipment">[] | undefined,
  modelIds: Id<"equipmentModels">[] | undefined,
) {
  const result: {
    compatibleWith?: Id<"equipment">[];
    compatibleModels?: Id<"equipmentModels">[];
  } = {};
  const modelsSet = new Set<Id<"equipmentModels">>();
  if (modelIds) {
    const validModelIds = await compatibleModelIds(ctx, modelIds);
    for (const id of validModelIds) modelsSet.add(id);
  }
  if (equipmentIds) {
    result.compatibleWith = await compatibleIds(ctx, equipmentIds);
    // Derivar también sus modelos técnicos correspondientes
    for (const eqId of result.compatibleWith) {
      const eq = await ctx.db.get(eqId);
      if (eq?.modelId) modelsSet.add(eq.modelId);
    }
  }
  if (modelsSet.size > 0) {
    result.compatibleModels = Array.from(modelsSet);
  }
  return result;
}

/**
 * Catálogo completo, ordenado por nombre. Se lee desde el módulo de repuestos
 * y desde el formulario de peticiones (elegir referencias), así que basta con
 * una de las dos capacidades; sin ninguna devuelve vacío en vez de un error,
 * para no romper el módulo de peticiones.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    // Invitado o cuenta de baja: vacío en vez de error. El panel pide esta lista
    // al montar, así que lanzar aquí rompía la entrada como invitado; las
    // escrituras siguen exigiendo una cuenta con `manageInventory`.
    const me = await memberOrNull(ctx);
    if (
      !me ||
      !(await hasAnyCapability(ctx, me, ["viewInventory", "lookupCatalog"]))
    ) {
      return [];
    }
    const parts = await ctx.db
      .query("spareParts")
      .withIndex("by_name")
      .collect();

    // Normalización transparente: si existen registros antiguos con compatibleWith pero sin
    // compatibleModels, resolvemos el modelId de los equipos para que no queden desvinculados.
    const hasLegacy = parts.some(
      (p) =>
        (!p.compatibleModels || p.compatibleModels.length === 0) &&
        p.compatibleWith &&
        p.compatibleWith.length > 0,
    );
    if (hasLegacy) {
      const allEquipment = await ctx.db.query("equipment").collect();
      const eqMap = new Map(allEquipment.map((eq) => [eq._id, eq]));
      return parts
        .map((part) => {
          if (
            (!part.compatibleModels || part.compatibleModels.length === 0) &&
            part.compatibleWith &&
            part.compatibleWith.length > 0
          ) {
            const derivedModelIds = [
              ...new Set(
                part.compatibleWith
                  .map((eqId) => eqMap.get(eqId)?.modelId)
                  .filter((id): id is Id<"equipmentModels"> => Boolean(id)),
              ),
            ];
            if (derivedModelIds.length > 0) {
              return {
                ...part,
                compatibleModels: derivedModelIds,
              };
            }
          }
          return part;
        })
        .sort(
          (a, b) =>
            a.name.localeCompare(b.name, "es") ||
            a.code.localeCompare(b.code, "es"),
        );
    }

    return parts.sort(
      (a, b) =>
        a.name.localeCompare(b.name, "es") || a.code.localeCompare(b.code, "es"),
    );
  },
});

/**
 * Consulta paginada del catálogo de repuestos mediante cursor de Convex (para usePaginatedQuery).
 */
export const paginatedList = query({
  args: {
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const me = await memberOrNull(ctx);
    if (
      !me ||
      !(await hasAnyCapability(ctx, me, ["viewInventory", "lookupCatalog"]))
    ) {
      return {
        page: [],
        isDone: true,
        continueCursor: "",
      };
    }
    return await ctx.db
      .query("spareParts")
      .withIndex("by_name")
      .paginate(args.paginationOpts);
  },
});

const createPartArgs = {
  code: v.string(),
  name: v.string(),
  description: v.optional(v.string()),
  category: v.string(),
  unit: v.string(),
  stock: v.number(),
  minStock: v.number(),
  location: v.optional(v.string()),
  supplier: v.optional(v.string()),
  partNumber: v.optional(v.string()),
  unitPrice: v.optional(v.number()),
  purchaseUrl: v.optional(v.string()),
  compatibleWith: v.optional(v.array(v.id("equipment"))),
  compatibleModels: v.optional(v.array(v.id("equipmentModels"))),
  lifecycleStatus: v.optional(
    v.union(
      v.literal("active"),
      v.literal("low_availability"),
      v.literal("discontinued"),
    ),
  ),
  replacementPartId: v.optional(v.id("spareParts")),
  clearReplacementPart: v.optional(v.boolean()),
  discontinuedNote: v.optional(v.string()),
};

export const create = mutation({
  args: createPartArgs,
  handler: secureMutation(
    {
      capability: "manageInventory",
      identityMessage: PART_IDENTITY,
      denyMessage: PART_DENY,
    },
    createPartArgs,
    async (ctx, args, actor) => {
        const code = args.code.trim().toUpperCase();
      const name = args.name.trim();
      if (!code) throw new ConvexError("El código del repuesto es obligatorio.");
      if (!name) throw new ConvexError("El nombre del repuesto es obligatorio.");

      const existing = await ctx.db
        .query("spareParts")
        .withIndex("by_code", (q) => q.eq("code", code))
        .unique();
      if (existing) {
        throw new ConvexError(`Ya existe un repuesto con el código ${code}.`);
      }

      // La descripción llega del editor enriquecido como bloques con formato: se
      // guarda el documento ya normalizado (recortado de párrafos vacíos) y se
      // omite cuando no dice nada. Una descripción escrita en un campo de texto
      // plano —de las de antes— se guarda tal cual se escribió.
      const description = richDocToStore(args.description);
      const now = Date.now();
      const initialStock = Math.max(0, Math.floor(args.stock));
      const supplierName = args.supplier?.trim() || undefined;
      const supplierId = await resolveCatalogId(ctx, "supplier", supplierName);
      const id = await ctx.db.insert("spareParts", {
        code,
        name,
        ...(description ? { description } : {}),
        category: args.category,
        unit: args.unit.trim() || "ud",
        stock: initialStock,
        minStock: Math.max(0, Math.floor(args.minStock)),
        ...(args.location?.trim() ? { location: args.location.trim().toUpperCase() } : {}),
        ...(supplierName ? { supplier: supplierName } : {}),
        ...(supplierId ? { supplierId } : {}),
        ...(args.partNumber?.trim() ? { partNumber: args.partNumber.trim() } : {}),
        ...(typeof args.unitPrice === "number" && args.unitPrice >= 0
          ? { unitPrice: args.unitPrice }
          : {}),
        ...(args.purchaseUrl?.trim() ? { purchaseUrl: args.purchaseUrl.trim() } : {}),
        ...(await compatibleDocs(ctx, args.compatibleWith, args.compatibleModels)),
        createdAt: now,
        updatedAt: now,
      });
      await recordStockMovement(ctx, {
        sparePartId: id,
        partCode: code,
        partName: name,
        kind: "initial",
        previousStock: 0,
        nextStock: initialStock,
        actorId: actor._id,
        actorName: actor.name?.trim() || actor.email?.trim() || "Técnico",
        createdAt: now,
      });
      await syncDashboardStatsIfPresent(ctx);
      await scheduleWorkshopMemorySync(ctx, "parts", id);
      return id;
    },
  ),
});

const updatePartArgs = {
  id: v.id("spareParts"),
  code: v.optional(v.string()),
  name: v.optional(v.string()),
  description: v.optional(v.string()),
  category: v.optional(v.string()),
  unit: v.optional(v.string()),
  stock: v.optional(v.number()),
  minStock: v.optional(v.number()),
  location: v.optional(v.string()),
  supplier: v.optional(v.string()),
  partNumber: v.optional(v.string()),
  unitPrice: v.optional(v.number()),
  purchaseUrl: v.optional(v.string()),
  compatibleWith: v.optional(v.array(v.id("equipment"))),
  compatibleModels: v.optional(v.array(v.id("equipmentModels"))),
  lifecycleStatus: v.optional(
    v.union(
      v.literal("active"),
      v.literal("low_availability"),
      v.literal("discontinued"),
    ),
  ),
  replacementPartId: v.optional(v.id("spareParts")),
  clearReplacementPart: v.optional(v.boolean()),
  discontinuedNote: v.optional(v.string()),
};

export const update = mutation({
  args: updatePartArgs,
  handler: secureMutation(
    {
      capability: "manageInventory",
      identityMessage: PART_IDENTITY,
      denyMessage: PART_DENY,
    },
    updatePartArgs,
    async (ctx, args, actor) => {
        const part = await ctx.db.get(args.id);
      if (!part) throw new ConvexError("El repuesto ya no existe.");

      const patch: Partial<Doc<"spareParts">> = {};
      if (args.code !== undefined) {
        const code = args.code.trim().toUpperCase();
        if (!code) throw new ConvexError("El código del repuesto es obligatorio.");
        if (code !== part.code) {
          const clash = await ctx.db
            .query("spareParts")
            .withIndex("by_code", (q) => q.eq("code", code))
            .unique();
          if (clash) throw new ConvexError(`Ya existe un repuesto con el código ${code}.`);
        }
        patch.code = code;
      }
      if (args.name !== undefined) {
        const name = args.name.trim();
        if (!name) throw new ConvexError("El nombre del repuesto es obligatorio.");
        patch.name = name;
      }
      // Mismo trato que en el alta: lo que emite el editor, normalizado. Si se
      // borra la descripción, el repuesto queda sin nota (en blanco), como hasta
      // ahora.
      if (args.description !== undefined)
        patch.description = richDocToStore(args.description) ?? "";
      if (args.category !== undefined) patch.category = args.category;
      if (args.unit !== undefined) patch.unit = args.unit.trim() || "ud";
      if (args.stock !== undefined) patch.stock = Math.max(0, Math.floor(args.stock));
      if (args.minStock !== undefined) patch.minStock = Math.max(0, Math.floor(args.minStock));
      if (args.location !== undefined) patch.location = args.location.trim().toUpperCase();
      if (args.supplier !== undefined) {
        const cleanSupplier = args.supplier.trim();
        patch.supplier = cleanSupplier;
        patch.supplierId = await resolveCatalogId(
          ctx,
          "supplier",
          cleanSupplier,
        );
      }
      if (args.partNumber !== undefined) patch.partNumber = args.partNumber.trim();
      if (args.purchaseUrl !== undefined) patch.purchaseUrl = args.purchaseUrl.trim();
      if (args.compatibleWith !== undefined) {
        patch.compatibleWith = await compatibleIds(ctx, args.compatibleWith);
      }
      if (args.compatibleModels !== undefined) {
        patch.compatibleModels = await compatibleModelIds(ctx, args.compatibleModels);
      } else if (args.compatibleWith !== undefined) {
        const derived = new Set<Id<"equipmentModels">>();
        for (const eqId of patch.compatibleWith ?? []) {
          const eq = await ctx.db.get(eqId);
          if (eq?.modelId) derived.add(eq.modelId);
        }
        if (derived.size > 0) {
          patch.compatibleModels = Array.from(derived);
        }
      }
      if (args.unitPrice !== undefined) {
        if (args.unitPrice < 0) throw new ConvexError("El precio no puede ser negativo.");
        patch.unitPrice = args.unitPrice;
      }
      if (args.lifecycleStatus !== undefined) {
        patch.lifecycleStatus = args.lifecycleStatus;
      }
      if (args.discontinuedNote !== undefined) {
        patch.discontinuedNote = args.discontinuedNote.trim();
      }
      if (args.clearReplacementPart) {
        patch.replacementPartId = undefined;
      } else if (args.replacementPartId !== undefined) {
        const replacement = await ctx.db.get(args.replacementPartId);
        if (!replacement) {
          throw new ConvexError("El repuesto equivalente seleccionado no existe.");
        }
        const allParts = await ctx.db.query("spareParts").collect();
        try {
          validateReplacementPart(part._id, args.replacementPartId, allParts);
        } catch (error) {
          throw new ConvexError(
            error instanceof Error ? error.message : "Equivalencia no válida.",
          );
        }
        patch.replacementPartId = args.replacementPartId;
      }

      const now = Date.now();
      await ctx.db.patch(args.id, { ...patch, updatedAt: now });
      if (patch.stock !== undefined && patch.stock !== part.stock) {
        await recordStockMovement(ctx, {
          sparePartId: part._id,
          partCode: patch.code ?? part.code,
          partName: patch.name ?? part.name,
          kind: "manual_adjust",
          previousStock: part.stock,
          nextStock: patch.stock,
          reason: "Edición de ficha de repuesto",
          actorId: actor._id,
          actorName: actor.name?.trim() || actor.email?.trim() || "Técnico",
          createdAt: now,
        });
      }
      await syncDashboardStatsIfPresent(ctx);
      await scheduleWorkshopMemorySync(ctx, "parts", args.id);
    },
  ),
});

/** Ajuste rápido de stock desde la tabla (+/- unidades). */
const adjustStockKindValidator = v.union(
  v.literal("manual_adjust"),
  v.literal("loss"),
  v.literal("damage"),
  v.literal("inventory_count"),
  v.literal("salvage"),
);

const adjustStockArgs = {
  id: v.id("spareParts"),
  delta: v.number(),
  kind: v.optional(adjustStockKindValidator),
  reason: v.optional(v.string()),
};

export const adjustStock = mutation({
  args: adjustStockArgs,
  handler: secureMutation(
    {
      capability: "manageInventory",
      identityMessage: PART_IDENTITY,
      denyMessage: PART_DENY,
    },
    adjustStockArgs,
    async (ctx, args, actor) => {
      const part = await ctx.db.get(args.id);
      if (!part) throw new ConvexError("El repuesto ya no existe.");
      const next = Math.max(0, part.stock + Math.trunc(args.delta));
      if (next === part.stock) return;
      const now = Date.now();
      await ctx.db.patch(args.id, { stock: next, updatedAt: now });
      await recordStockMovement(ctx, {
        sparePartId: part._id,
        partCode: part.code,
        partName: part.name,
        kind: args.kind ?? "manual_adjust",
        previousStock: part.stock,
        nextStock: next,
        reason: args.reason?.trim() || "Ajuste rápido desde inventario",
        actorId: actor._id,
        actorName: actor.name?.trim() || actor.email?.trim() || "Técnico",
        createdAt: now,
      });
      await syncDashboardStatsIfPresent(ctx);
      await scheduleWorkshopMemorySync(ctx, "parts", args.id);
    },
  ),
});

/** Regularización en lote por recuento físico de almacén. */
const applyInventoryCountArgs = {
  counts: v.array(
    v.object({
      sparePartId: v.id("spareParts"),
      countedStock: v.number(),
    }),
  ),
  note: v.optional(v.string()),
};

export const applyInventoryCount = mutation({
  args: applyInventoryCountArgs,
  handler: secureMutation(
    {
      capability: "manageInventory",
      identityMessage: PART_IDENTITY,
      denyMessage: PART_DENY,
    },
    applyInventoryCountArgs,
    async (ctx, args, actor) => {
      const parts: Doc<"spareParts">[] = [];
      for (const entry of args.counts) {
        const part = await ctx.db.get(entry.sparePartId);
        if (part) parts.push(part);
      }

      let deltas;
      try {
        deltas = computeInventoryCountDeltas(parts, args.counts);
      } catch (error) {
        throw new ConvexError(
          error instanceof Error ? error.message : "Recuento no válido.",
        );
      }

      const now = Date.now();
      const actorName =
        actor.name?.trim() || actor.email?.trim() || "Responsable de almacén";
      const note = args.note?.trim();

      for (const item of deltas) {
        await ctx.db.patch(item.sparePartId, {
          stock: item.nextStock,
          updatedAt: now,
        });
        await recordStockMovement(ctx, {
          sparePartId: item.sparePartId,
          partCode: item.code,
          partName: item.name,
          kind: "inventory_count",
          previousStock: item.previousStock,
          nextStock: item.nextStock,
          reason: note ? `Recuento físico: ${note}` : "Recuento físico",
          actorId: actor._id,
          actorName,
          createdAt: now,
        });
      }

      if (deltas.length > 0) {
        await syncDashboardStatsIfPresent(ctx);
      }

      return {
        updatedCount: deltas.length,
        totalDelta: deltas.reduce((sum, item) => sum + item.delta, 0),
      };
    },
  ),
});

/** Reconcilia manualmente `reservedStock` desde Inventario/Administración. */
const reconcilePublicArgs = {};

export const reconcileReservedStockPublic = mutation({
  args: reconcilePublicArgs,
  handler: secureMutation(
    {
      capability: "manageInventory",
      identityMessage: PART_IDENTITY,
      denyMessage: PART_DENY,
    },
    reconcilePublicArgs,
    async (ctx) => {
      return await reconcileReservedStockImpl(ctx);
    },
  ),
});

const removePartArgs = { id: v.id("spareParts") };

export const remove = mutation({
  args: removePartArgs,
  handler: secureMutation(
    {
      capability: "manageInventory",
      identityMessage: PART_IDENTITY,
      denyMessage: PART_DENY,
    },
    removePartArgs,
    async (ctx, args) => {
        const part = await ctx.db.get(args.id);
      if (!part) throw new ConvexError("El repuesto ya no existe.");
      await ctx.db.delete(args.id);
      await syncDashboardStatsIfPresent(ctx);
      await scheduleWorkshopMemorySync(ctx, "parts", args.id);
    },
  ),
});

/** Recalcula el stock reservado de todos los repuestos a partir de peticiones activas. */
export const reconcileReservedStock = internalMutation({
  args: {},
  handler: async (ctx) => {
    return await reconcileReservedStockImpl(ctx);
  },
});
