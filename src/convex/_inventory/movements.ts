import { computeStockDelta, type EquipmentMovementKind, type StockMovementKind } from "../../lib/movements";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { scheduleWorkshopMemorySync } from "../aiMemory";
import { recordAutoGateMovement } from "../gateLog";

export async function recordStockMovement(
  ctx: MutationCtx,
  args: {
    sparePartId: Id<"spareParts">;
    partCode: string;
    partName: string;
    kind: StockMovementKind;
    previousStock: number;
    nextStock: number;
    reason?: string;
    reference?: string;
    actorId?: Id<"users">;
    actorName: string;
    createdAt?: number;
  },
): Promise<void> {
  const change = computeStockDelta(args.previousStock, args.nextStock);
  if (change === null && args.kind !== "initial" && args.kind !== "damage") {
    return;
  }
  if (args.kind === "initial" && args.nextStock === 0) {
    return;
  }

  const delta = change ? change.delta : args.nextStock - args.previousStock;
  const now = args.createdAt ?? Date.now();
  const id = await ctx.db.insert("stockMovements", {
    sparePartId: args.sparePartId,
    partCode: args.partCode,
    partName: args.partName,
    kind: args.kind,
    previousStock: args.previousStock,
    delta,
    nextStock: args.nextStock,
    ...(args.reason?.trim() ? { reason: args.reason.trim() } : {}),
    ...(args.reference?.trim() ? { reference: args.reference.trim() } : {}),
    ...(args.actorId ? { actorId: args.actorId } : {}),
    actorName: args.actorName.trim() || "Sistema",
    createdAt: now,
  });
  await scheduleWorkshopMemorySync(ctx, "movements", id);

  const direction =
    delta > 0 ? "in" : delta < 0 ? "out" : "internal";
  await recordAutoGateMovement(ctx, {
    direction,
    category: "part",
    status: "recorded",
    title: `${args.partCode} · ${args.partName}`,
    quantity: Math.abs(delta),
    sparePartId: args.sparePartId,
    sourceTable: "stockMovements",
    sourceId: id,
    notes:
      [args.kind, args.reference, args.reason].filter(Boolean).join(" · ") ||
      undefined,
    actorId: args.actorId,
    actorName: args.actorName.trim() || "Sistema",
    createdAt: now,
  });
}

export async function recordEquipmentMovement(
  ctx: MutationCtx,
  args: {
    equipmentId: Id<"equipment">;
    equipmentCode?: string;
    equipmentName: string;
    kind: EquipmentMovementKind;
    fromLocation?: string;
    toLocation?: string;
    borrowerName?: string;
    expectedReturnAt?: number;
    note?: string;
    actorId?: Id<"users">;
    actorName: string;
    createdAt?: number;
  },
): Promise<void> {
  const now = args.createdAt ?? Date.now();
  const id = await ctx.db.insert("equipmentMovements", {
    equipmentId: args.equipmentId,
    ...(args.equipmentCode ? { equipmentCode: args.equipmentCode } : {}),
    equipmentName: args.equipmentName,
    kind: args.kind,
    ...(args.fromLocation ? { fromLocation: args.fromLocation } : {}),
    ...(args.toLocation ? { toLocation: args.toLocation } : {}),
    ...(args.borrowerName?.trim()
      ? { borrowerName: args.borrowerName.trim() }
      : {}),
    ...(args.expectedReturnAt !== undefined
      ? { expectedReturnAt: args.expectedReturnAt }
      : {}),
    ...(args.note?.trim() ? { note: args.note.trim() } : {}),
    ...(args.actorId ? { actorId: args.actorId } : {}),
    actorName: args.actorName.trim() || "Sistema",
    createdAt: now,
  });
  await scheduleWorkshopMemorySync(ctx, "movements", id);

  const direction =
    args.kind === "loan_out" || args.kind === "decommission"
      ? "out"
      : args.kind === "location_change"
        ? "internal"
        : "in";
  await recordAutoGateMovement(ctx, {
    direction,
    category: "equipment",
    status: "recorded",
    title: `${args.equipmentCode ? `${args.equipmentCode} · ` : ""}${args.equipmentName}`,
    origin: args.fromLocation,
    destination: args.toLocation ?? args.borrowerName,
    recipientName: args.borrowerName,
    expectedAt: args.expectedReturnAt,
    equipmentId: args.equipmentId,
    sourceTable: "equipmentMovements",
    sourceId: id,
    notes: [args.kind, args.note].filter(Boolean).join(" · ") || undefined,
    actorId: args.actorId,
    actorName: args.actorName.trim() || "Sistema",
    createdAt: now,
  });
}
