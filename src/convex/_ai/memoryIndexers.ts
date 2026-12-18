import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  formatEquipmentChunk,
  formatEquipmentMovementChunk,
  formatGateLogChunk,
  formatIncidentChunk,
  formatManualChunk,
  formatPartChunk,
  formatPurchaseOrderChunk,
  formatRequestChunk,
  formatStockMovementChunk,
  type MemoryChunkDraft,
} from "../../lib/ai/memory";
import { richDocToPlainText } from "../../lib/richDoc";

export type SyncableWorkshopModule =
  | "incidents"
  | "equipment"
  | "parts"
  | "manuals"
  | "requests"
  | "purchasing"
  | "movements";

export type AiMemoryIndexer = (
  ctx: MutationCtx,
  entityId: string,
) => Promise<MemoryChunkDraft | null>;

const WORKSHOP_MEMORY_INDEXERS: Record<SyncableWorkshopModule, AiMemoryIndexer> =
  {
    incidents: async (ctx, entityId) => {
      const inc = await ctx.db.get(entityId as Id<"incidents">);
      if (!inc || inc.deletedAt !== undefined || inc.archivedAt !== undefined) {
        return null;
      }
      return formatIncidentChunk({
        id: inc._id,
        reference: inc.reference,
        status: inc.status,
        severity: inc.severity,
        equipmentKind: inc.equipmentKind,
        model: inc.model,
        serialNumber: inc.serialNumber,
        description: richDocToPlainText(inc.description),
        resolution: inc.resolvedNote
          ? richDocToPlainText(inc.resolvedNote)
          : undefined,
      });
    },
    equipment: async (ctx, entityId) => {
      const eq = await ctx.db.get(entityId as Id<"equipment">);
      if (!eq) return null;
      return formatEquipmentChunk({
        id: eq._id,
        code: eq.code ?? eq._id,
        name: eq.name,
        brand: eq.brand,
        model: eq.model,
        serialNumber: eq.serialNumber,
        location: eq.location,
        decommissionDate: eq.decommissionDate,
      });
    },
    parts: async (ctx, entityId) => {
      const part = await ctx.db.get(entityId as Id<"spareParts">);
      if (!part) return null;
      return formatPartChunk({
        id: part._id,
        code: part.code,
        name: part.name,
        category: part.category,
        stock: part.stock,
        minStock: part.minStock,
        unit: part.unit,
        location: part.location,
        supplier: part.supplier,
        partNumber: part.partNumber,
      });
    },
    manuals: async (ctx, entityId) => {
      const manual = await ctx.db.get(entityId as Id<"manuals">);
      if (!manual) return null;
      return formatManualChunk({
        id: manual._id,
        title: manual.title,
        type: manual.type,
        brand: manual.brand,
        model: manual.model,
      });
    },
    requests: async (ctx, entityId) => {
      const req = await ctx.db.get(entityId as Id<"partRequests">);
      if (!req || req.deletedAt !== undefined || req.archivedAt !== undefined) {
        return null;
      }
      return formatRequestChunk({
        id: req._id,
        reference: req.reference,
        status: req.status,
        priority: req.priority,
        requesterName: req.requesterName,
        equipment: req.equipment,
        linesSummary: req.lines.map((l) => `${l.quantity}x ${l.name}`).join(", "),
      });
    },
    purchasing: async (ctx, entityId) => {
      const po = await ctx.db.get(entityId as Id<"purchaseOrders">);
      if (!po) return null;
      return formatPurchaseOrderChunk({
        id: po._id,
        reference: po.reference,
        status: po.status,
        supplier: po.supplier,
        linesSummary: po.lines.map((l) => `${l.quantity}x ${l.name}`).join(", "),
      });
    },
    movements: async (ctx, entityId) => {
      const stockMov = await ctx.db.get(entityId as Id<"stockMovements">);
      if (stockMov) {
        return formatStockMovementChunk({
          id: stockMov._id,
          partCode: stockMov.partCode,
          partName: stockMov.partName,
          kind: stockMov.kind,
          delta: stockMov.delta,
          actorName: stockMov.actorName,
          reason: stockMov.reason,
        });
      }
      const eqMov = await ctx.db.get(entityId as Id<"equipmentMovements">);
      if (eqMov) {
        return formatEquipmentMovementChunk({
          id: eqMov._id,
          equipmentCode: eqMov.equipmentCode,
          equipmentName: eqMov.equipmentName,
          kind: eqMov.kind,
          fromLocation: eqMov.fromLocation,
          toLocation: eqMov.toLocation,
          actorName: eqMov.actorName,
          note: eqMov.note,
        });
      }
      const gate = await ctx.db.get(entityId as Id<"workshopGateLog">);
      if (gate) {
        return formatGateLogChunk({
          id: gate._id,
          reference: gate.reference,
          direction: gate.direction,
          category: gate.category,
          status: gate.status,
          title: gate.title,
          carrier: gate.carrier,
          trackingNumber: gate.trackingNumber,
          origin: gate.origin,
          destination: gate.destination,
          storageLocation: gate.storageLocation,
          recipientName: gate.recipientName,
          actorName: gate.actorName,
        });
      }
      return null;
    },
  };

/**
 * Construye el borrador de memoria IA para una entidad concreta usando el
 * indexador registrado para su módulo.
 */
export async function buildWorkshopMemoryDraft(
  ctx: MutationCtx,
  module: SyncableWorkshopModule,
  entityId: string,
): Promise<MemoryChunkDraft | null> {
  return await WORKSHOP_MEMORY_INDEXERS[module](ctx, entityId);
}
