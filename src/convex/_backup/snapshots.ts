import { ConvexError } from "convex/values";
import type { WorkshopBackupPayload } from "../../lib/backup";
import { sha256Hex } from "../_auth/hash";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { backupFaults } from "../backupFaults";
import { walkChunks } from "./restoreHelpers";

const MAX_CLEAR_PASSES = 400;
const SNAPSHOT_CHUNK_CHARS = 200_000;
const SNAPSHOT_HEARTBEAT_MS = 5_000;
const SNAPSHOT_PROGRESS_MS = 1_000;
const MAX_SNAPSHOT_CHUNKS = 2_000;
const MAX_SNAPSHOT_CHARS = 64 * 1024 * 1024;

/** La foto está sellada pero no se puede reconstruir con garantías. */
export class UnusableSnapshotError extends Error {}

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

/**
 * Trocea la foto del taller en documentos por debajo del límite de Convex. La
 * suite baja el tamaño para probar una foto de varios trozos sin sembrar un
 * taller enorme; en producción manda la constante.
 */
export function snapshotChunks(raw: string): string[] {
  const size = backupFaults.snapshotChunkChars ?? SNAPSHOT_CHUNK_CHARS;
  const chunks: string[] = [];
  for (let i = 0; i < raw.length; i += size) {
    chunks.push(raw.slice(i, i + size));
  }
  return chunks;
}

/** Nombre de una foto nueva; la reserva de mantenimiento usa el mismo. */
export function newSnapshotBatch(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Guarda la foto del taller en la base. */
export async function saveSnapshot(
  ctx: ActionCtx,
  userId: Id<"users">,
  tables: WorkshopBackupPayload["tables"],
  batch: string,
  leaseToken: string,
  totalRecords: number,
  sharedBeat?: () => Promise<void>,
): Promise<void> {
  const savedAt = Date.now();
  const beat = sharedBeat ?? snapshotHeartbeat(ctx, userId, batch, leaseToken);
  const raw = JSON.stringify({ tables });
  const chunks = snapshotChunks(raw);
  const checksum = await sha256Hex(raw);
  try {
    for (const [seq, payload] of chunks.entries()) {
      await ctx.runMutation(internal.workshopBackup.saveSnapshotChunk, {
        userId,
        batch,
        seq,
        payload,
        savedAt,
        totalRecords,
      });
      await beat();
    }
    const sealed = await ctx.runMutation(internal.workshopBackup.sealSnapshot, {
      userId,
      batch,
      chunkCount: chunks.length,
      checksum,
      totalRecords,
    });
    if (!sealed) {
      throw new ConvexError(
        "La foto del taller no se pudo sellar; no se ha restaurado nada.",
      );
    }
  } catch (error) {
    try {
      await ctx.runMutation(internal.workshopBackup.clearSnapshot, {
        userId,
        batch,
      });
    } catch {
      // Si tampoco se puede retirar, el fallo original manda.
    }
    throw error;
  }
}

/**
 * Reconstruye las tablas de una foto guardada, pero solo si cuadra con la
 * cabecera: número de trozos esperado, tamaño acotado y suma de verificación.
 */
export async function loadSnapshot(
  ctx: ActionCtx,
  pending: PendingSnapshot,
): Promise<WorkshopBackupPayload["tables"]> {
  if (pending.chunkCount === 0 && pending.checksum === null) {
    throw new UnusableSnapshotError(
      "La foto no guarda su cabecera de integridad.",
    );
  }
  if (
    !Number.isInteger(pending.chunkCount) ||
    pending.chunkCount < 1 ||
    pending.chunkCount > MAX_SNAPSHOT_CHUNKS
  ) {
    throw new UnusableSnapshotError(
      "La foto declara un número de trozos fuera de los límites.",
    );
  }
  if (pending.checksum === null) {
    throw new UnusableSnapshotError(
      "La foto no guarda su suma de verificación.",
    );
  }

  const chunks: string[] = [];
  let totalChars = 0;
  for (let seq = 0; seq < pending.chunkCount; seq += 1) {
    const payload = await ctx.runQuery(
      internal.workshopBackup.readSnapshotChunk,
      { batch: pending.batch, seq },
    );
    if (payload === null) {
      throw new UnusableSnapshotError(
        `Falta el trozo ${seq + 1} de ${pending.chunkCount}.`,
      );
    }
    totalChars += payload.length;
    if (totalChars > MAX_SNAPSHOT_CHARS) {
      throw new UnusableSnapshotError(
        "La foto supera el tamaño máximo que se puede leer.",
      );
    }
    chunks.push(payload);
  }
  const raw = chunks.join("");
  if ((await sha256Hex(raw)) !== pending.checksum) {
    throw new UnusableSnapshotError(
      "La foto no coincide con su suma de verificación.",
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new UnusableSnapshotError("La foto no contiene un JSON válido.");
  }
  if (
    parsed === null ||
    typeof parsed !== "object" ||
    Array.isArray(parsed) ||
    typeof (parsed as { tables?: unknown }).tables !== "object" ||
    (parsed as { tables?: unknown }).tables === null
  ) {
    throw new UnusableSnapshotError(
      "La foto no tiene una tabla de datos válida.",
    );
  }
  return (parsed as { tables: WorkshopBackupPayload["tables"] }).tables;
}

export type SnapshotResolution = {
  recovered: boolean;
  action: "kept" | "discarded" | "cleared" | "recovered";
};

/**
 * Resuelve una foto pendiente que ya no late.
 */
export async function resolvePendingSnapshot(
  ctx: ActionCtx,
  userId: Id<"users">,
  pending: PendingSnapshot,
  leaseToken: string,
): Promise<SnapshotResolution> {
  if (!pending.complete) {
    await ctx.runMutation(internal.workshopBackup.discardSnapshot, {
      userId,
      batch: pending.batch,
      savedBy: pending.savedBy,
      reason: "La foto quedó sin sellar antes de vaciar el taller.",
      chunkCount: pending.chunkCount,
      checksum: pending.checksum ?? undefined,
    });
    return { recovered: false, action: "discarded" };
  }
  if (pending.applied) {
    if (pending.undoUntil !== null && pending.undoUntil > Date.now()) {
      return { recovered: false, action: "kept" };
    }
    await ctx.runMutation(internal.workshopBackup.clearSnapshot, {
      userId,
      batch: pending.batch,
    });
    await ctx.runMutation(internal.workshopBackup.logRecovery, {
      userId,
      savedBy: pending.savedBy,
      totalRecords: pending.appliedRecords,
      applied: true,
    });
    return { recovered: false, action: "cleared" };
  }

  let tables: WorkshopBackupPayload["tables"];
  try {
    tables = await loadSnapshot(ctx, pending);
  } catch (error) {
    if (!(error instanceof UnusableSnapshotError)) throw error;
    await ctx.runMutation(internal.workshopBackup.discardSnapshot, {
      userId,
      batch: pending.batch,
      savedBy: pending.savedBy,
      reason: error.message,
      chunkCount: pending.chunkCount,
      checksum: pending.checksum ?? undefined,
    });
    return { recovered: false, action: "discarded" };
  }

  const restored = await applySnapshot(
    ctx,
    userId,
    tables,
    pending.batch,
    leaseToken,
  );
  await ctx.runMutation(internal.workshopBackup.logRecovery, {
    userId,
    savedBy: pending.savedBy,
    totalRecords: restored,
    applied: false,
  });
  return { recovered: true, action: "recovered" };
}
