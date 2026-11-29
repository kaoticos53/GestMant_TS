import type { WorkshopBackupPayload } from "../../lib/backup";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { walkChunks } from "./restoreHelpers";

const MAX_CLEAR_PASSES = 400;
const SNAPSHOT_HEARTBEAT_MS = 5_000;
const SNAPSHOT_PROGRESS_MS = 1_000;

export type PendingSnapshot = {
  batch: string;
  savedBy: Id<"users">;
  savedAt: number;
  aliveAt: number;
  complete: boolean;
  chunkCount: number;
  checksum: string | null;
  applied: boolean;
  appliedRecords: number;
  phase: "saving" | "clearing" | "inserting" | "completed" | null;
  processedRecords: number;
  totalRecords: number;
  undoUntil: number | null;
  finishedAt: number | null;
};

export type VisibleRestorePhase = "saving" | "clearing" | "inserting";

/** Lo que la pantalla y la recuperación necesitan de una cabecera de foto. */
export function snapshotView(
  head: Doc<"workshopRestoreSnapshots">,
): PendingSnapshot {
  return {
    batch: head.batch,
    savedBy: head.savedBy,
    savedAt: head.savedAt,
    aliveAt: head.aliveAt ?? head.savedAt,
    complete: head.complete === true,
    chunkCount: head.chunkCount ?? 0,
    checksum: head.checksum ?? null,
    applied: head.appliedAt !== undefined,
    appliedRecords: head.appliedRecords ?? 0,
    phase: head.phase ?? null,
    processedRecords: head.processedRecords ?? 0,
    totalRecords: head.totalRecords ?? 0,
    undoUntil: head.undoUntil ?? null,
    finishedAt: head.finishedAt ?? null,
  };
}

/**
 * Latido de una foto en juego. Se manda como mucho cada
 * `SNAPSHOT_HEARTBEAT_MS`: mientras llega, la acción sigue viva; si la acción
 * muere, deja de llegar y la recuperación sabe que puede actuar.
 */
export function snapshotHeartbeat(
  ctx: ActionCtx,
  userId: Id<"users">,
  batch: string,
  leaseToken: string,
): () => Promise<void> {
  let last = Date.now();
  return async () => {
    if (Date.now() - last < SNAPSHOT_HEARTBEAT_MS) return;
    last = Date.now();
    // La foto y la reserva de mantenimiento laten juntas: si la acción muere,
    // las dos caducan y el taller vuelve a admitir operaciones y escrituras. La
    // reserva va primero: si ya no es nuestra, no se refresca la foto y la
    // recuperación no espera de más.
    await ctx.runMutation(internal.workshopMaintenance.renewMaintenanceLease, {
      userId,
      kind: "restore",
      token: leaseToken,
    });
    await ctx.runMutation(internal.workshopBackup.touchRestoreSnapshot, {
      userId,
      batch,
    });
  };
}

/**
 * Escribe el avance de la restauración como mucho una vez por segundo. El
 * latido se manda siempre: es lo que distingue una acción viva de una muerta.
 */
export function restoreProgressReporter(
  ctx: ActionCtx,
  userId: Id<"users">,
  batch: string,
  beat: () => Promise<void>,
): (
  phase: VisibleRestorePhase,
  processedRecords: number,
  totalRecords: number,
) => Promise<void> {
  let lastAt = 0;
  let lastPhase: VisibleRestorePhase | null = null;
  return async (phase, processedRecords, totalRecords) => {
    await beat();
    const now = Date.now();
    const finished = totalRecords > 0 && processedRecords >= totalRecords;
    if (
      !finished &&
      phase === lastPhase &&
      now - lastAt < SNAPSHOT_PROGRESS_MS
    ) {
      return;
    }
    lastAt = now;
    lastPhase = phase;
    await ctx.runMutation(internal.workshopBackup.reportRestoreProgress, {
      userId,
      batch,
      phase,
      processedRecords,
      totalRecords,
    });
  };
}

/** Vacía las tablas restaurables sin tocar `securityAuditLog` ni `users`. */
export async function clearWorkshop(
  ctx: ActionCtx,
  userId: Id<"users">,
  beat?: () => Promise<void>,
  onProgress?: (deleted: number) => Promise<void>,
): Promise<number> {
  let totalDeleted = 0;
  for (let pass = 0; pass < MAX_CLEAR_PASSES; pass++) {
    await beat?.();
    const deleted = await ctx.runMutation(internal.workshopBackup.clearBatch, {
      userId,
    });
    totalDeleted += deleted;
    await onProgress?.(totalDeleted);
    if (deleted === 0) break;
  }
  return totalDeleted;
}

/**
 * Vuelve a dejar el taller como estaba con un estado guardado. Es la red de
 * seguridad si la inserción de la copia se corta a mitad: retira lo que se
 * hubiera alcanzado a escribir y reescribe el estado anterior, también en el
 * orden topológico. Si el estado venía de la base, retira además su foto.
 */
export async function applySnapshot(
  ctx: ActionCtx,
  userId: Id<"users">,
  tables: WorkshopBackupPayload["tables"],
  batch: string | undefined,
  leaseToken: string,
  progress?: (
    phase: "clearing" | "inserting",
    processedRecords: number,
  ) => Promise<void>,
): Promise<number> {
  const beat =
    batch === undefined
      ? undefined
      : snapshotHeartbeat(ctx, userId, batch, leaseToken);
  await progress?.("clearing", 0);
  await clearWorkshop(ctx, userId, beat, async (deleted) => {
    await progress?.("clearing", deleted);
  });
  await progress?.("inserting", 0);
  const written = await walkChunks(
    userId,
    tables,
    new Map(),
    (args) =>
      ctx.runMutation(internal.workshopBackup.insertSnapshotBatch, args),
    async ({ written: current }) => {
      if (progress) await progress("inserting", current);
      else await beat?.();
    },
  );
  if (batch !== undefined) {
    await ctx.runMutation(internal.workshopBackup.clearSnapshot, {
      userId,
      batch,
    });
  }
  return written;
}
