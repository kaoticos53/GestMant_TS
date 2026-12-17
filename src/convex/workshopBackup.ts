import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import {
  BACKUP_FORMAT,
  BACKUP_TABLES,
  BACKUP_UNDO_WINDOW_MS,
  BACKUP_VERSION,
  backupMailShareRow,
  backupManifest,
  parseWorkshopBackup,
  remapBackupDocument,
  restoreMailShareRow,
  type BackupSummary,
  type BackupTableName,
  type WorkshopBackupPayload,
} from "../lib/backup";
import {
  detectMergePlan,
  resolveMergeSelection,
  type MergePlan,
} from "../lib/backupMerge";
import {
  buildDecisionMap,
  mergeFieldsFillEmpty,
  prepareMergeTables,
  protectedFieldsForTable,
  type MergeDecisionInput,
} from "./_backup/mergeHelpers";
import {
  EMPTY_STORAGE_ID_RESOLVER,
  collectBackupFileDescriptors,
  collectBackupFiles,
  discardStoredFiles,
  readBatch,
  restoreTable,
  storeBackupFiles,
  walkChunks,
  type BackupFileDescriptor,
  type BatchArgs,
  type InsertedPairs,
  type StorageIdResolver,
} from "./_backup/restoreHelpers";
import {
  UnusableSnapshotError,
  applySnapshot,
  clearWorkshop,
  loadSnapshot,
  newSnapshotBatch,
  resolvePendingSnapshot,
  restoreProgressReporter,
  saveSnapshot,
  snapshotHeartbeat,
  snapshotView,
  type PendingSnapshot,
} from "./_backup/snapshots";
import { RESTORE_PHASE, ROLES } from "./schema";
import { internal } from "./_generated/api";
import type { Id, TableNames } from "./_generated/dataModel";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type ActionCtx,
  type MutationCtx,
} from "./_generated/server";
import { logSecurityEvent, notifySecurityAlert } from "./audit";
import { backupFaults } from "./backupFaults";
import { activeMaintenanceLease } from "./workshopMaintenance";

const BATCH_DELETE = 64;

/** Sin latido este tiempo, la acción que guardó la foto ya no está viva. */
const SNAPSHOT_STALE_MS = 30_000;

/** Documentos que retira una pasada de limpieza; el resto espera a la siguiente. */
const SNAPSHOT_PRUNE_PAGE = 100;

/** Un fallo repetido no debe inundar la campana: se avisa una vez cada 6 h. */
const RECOVERY_FAILURE_COOLDOWN_MS = 6 * 60 * 60 * 1000;

const NO_SESSION_MSG =
  "Debes iniciar sesión con una cuenta activa para gestionar copias de seguridad.";
const NO_ADMIN_MSG =
  "Solo el administrador puede exportar o restaurar copias de seguridad del taller.";

async function assertAdminUser(ctx: MutationCtx, userId: Id<"users">) {
  const user = await ctx.db.get(userId);
  if (!user || user.active === false || user.isAnonymous === true) {
    throw new ConvexError(NO_SESSION_MSG);
  }
  if (user.role !== ROLES.ADMIN) {
    throw new ConvexError(NO_ADMIN_MSG);
  }
  return user;
}

export const checkAdmin = internalQuery({
  args: { userId: v.id("users") },
  handler: async (
    ctx,
    args,
  ): Promise<{ allowed: boolean; actorName: string; reason?: string }> => {
    const user = await ctx.db.get(args.userId);
    if (!user || user.active === false || user.isAnonymous === true) {
      return { allowed: false, actorName: "", reason: NO_SESSION_MSG };
    }
    if (user.role !== ROLES.ADMIN) {
      return { allowed: false, actorName: "", reason: NO_ADMIN_MSG };
    }
    return {
      allowed: true,
      actorName: user.name?.trim() || user.email?.trim() || "Administrador",
    };
  },
});

export const collectAllTables = internalQuery({
  args: {
    userId: v.id("users"),
    /**
     * Sin proyectar: el estado que se guarda antes de vaciar no es una copia de
     * seguridad, así que las copias de correo viajan con su cuerpo, sus adjuntos
     * y su `.eml` para poder devolver el taller tal y como estaba.
     */
    raw: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user || user.active === false || user.isAnonymous === true) {
      throw new ConvexError(NO_SESSION_MSG);
    }
    if (user.role !== ROLES.ADMIN) {
      throw new ConvexError(NO_ADMIN_MSG);
    }

    const tables: Partial<
      Record<BackupTableName, Array<Record<string, unknown>>>
    > = {};
    const tableCounts: Partial<Record<BackupTableName, number>> = {};
    let totalRecords = 0;

    for (const table of BACKUP_TABLES) {
      const rows = await ctx.db.query(table as TableNames).collect();
      // Las copias de correo salen solo como metadatos: el contenido es del
      // expediente y no viaja en un JSON de backup.
      const exported =
        table === "mailShares" && !args.raw
          ? (rows as unknown as Array<Record<string, unknown>>).map(
              backupMailShareRow,
            )
          : (rows as unknown as Array<Record<string, unknown>>);
      tables[table] = exported;
      tableCounts[table] = exported.length;
      totalRecords += exported.length;
    }

    return { tables, tableCounts, totalRecords };
  },
});

/** Los archivos que existen en el almacén, con lo poco que el sistema sabe. */
export const listStorageFiles = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const perm = await ctx.runQuery(internal.workshopBackup.checkAdmin, {
      userId: args.userId,
    });
    if (!perm.allowed) throw new ConvexError(perm.reason ?? NO_ADMIN_MSG);
    const rows = await ctx.db.system.query("_storage").collect();
    return rows.map((row) => ({
      storageId: String(row._id),
      contentType: row.contentType ?? "application/octet-stream",
      size: row.size ?? 0,
    }));
  },
});

export const clearBatch = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args): Promise<number> => {
    await assertAdminUser(ctx, args.userId);
    let deleted = 0;
    for (const table of BACKUP_TABLES) {
      const rows = await ctx.db.query(table as TableNames).take(BATCH_DELETE);
      for (const row of rows) {
        await ctx.db.delete(row._id as Id<TableNames>);
        deleted += 1;
      }
    }
    return deleted;
  },
});

/** Argumentos de un lote: los mismos para escribirlo y para comprobarlo. */
const batchArgs = {
  userId: v.id("users"),
  table: v.string(),
  rowsJson: v.string(),
  idMapJson: v.string(),
  /** Remapeo de ids de archivo; en una foto o copia antigua va vacío. */
  storageIdMapJson: v.optional(v.string()),
};

function normalizeOptionalUserField(
  ctx: MutationCtx,
  obj: Record<string, unknown>,
  field: string,
): void {
  const value = obj[field];
  if (typeof value === "string" && ctx.db.normalizeId("users", value) === null) {
    delete obj[field];
  }
}

function normalizeRequiredUserField(
  ctx: MutationCtx,
  obj: Record<string, unknown>,
  field: string,
  fallbackUserId: Id<"users">,
): void {
  const value = obj[field];
  if (typeof value === "string" && ctx.db.normalizeId("users", value) === null) {
    obj[field] = String(fallbackUserId);
  }
}

function sanitizeCrossDeploymentRefs(
  ctx: MutationCtx,
  table: BackupTableName,
  doc: Record<string, unknown>,
  actorUserId: Id<"users">,
): boolean {
  if (table === "incidentDocumentLog") {
    if (
      typeof doc.documentId !== "string" ||
      ctx.db.normalizeId("incidentDocuments", doc.documentId) === null
    ) {
      return false;
    }
    normalizeRequiredUserField(ctx, doc, "byId", actorUserId);
    return true;
  }

  if (table === "mailShares") {
    normalizeRequiredUserField(ctx, doc, "sharedBy", actorUserId);
    normalizeOptionalUserField(ctx, doc, "contentPurgedBy");
    return true;
  }

  if (table === "incidents") {
    normalizeOptionalUserField(ctx, doc, "assigneeId");
    normalizeOptionalUserField(ctx, doc, "workshopAssigneeId");
    if (
      doc.externalRepair &&
      typeof doc.externalRepair === "object" &&
      !Array.isArray(doc.externalRepair)
    ) {
      const ext = doc.externalRepair as Record<string, unknown>;
      normalizeRequiredUserField(ctx, ext, "sentById", actorUserId);
      normalizeOptionalUserField(ctx, ext, "receivedById");
    }
    if (Array.isArray(doc.lifecycleNotes)) {
      for (const note of doc.lifecycleNotes) {
        if (note && typeof note === "object" && !Array.isArray(note)) {
          normalizeOptionalUserField(
            ctx,
            note as Record<string, unknown>,
            "authorId",
          );
        }
      }
    }
    if (Array.isArray(doc.documents)) {
      doc.documents = doc.documents.filter(
        (entry) =>
          entry &&
          typeof entry === "object" &&
          !Array.isArray(entry) &&
          typeof (entry as Record<string, unknown>)._id === "string" &&
          ctx.db.normalizeId(
            "incidentDocuments",
            (entry as Record<string, unknown>)._id as string,
          ) !== null,
      );
    }
    return true;
  }

  if (table === "roles" || table === "receptions") {
    normalizeOptionalUserField(ctx, doc, "updatedBy");
  } else if (table === "partRequests") {
    normalizeOptionalUserField(ctx, doc, "requesterId");
  } else if (table === "manuals") {
    normalizeOptionalUserField(ctx, doc, "authorId");
    if (Array.isArray(doc.history)) {
      for (const entry of doc.history) {
        if (entry && typeof entry === "object" && !Array.isArray(entry)) {
          normalizeOptionalUserField(
            ctx,
            entry as Record<string, unknown>,
            "byId",
          );
        }
      }
    }
  } else if (table === "stockMovements" || table === "equipmentMovements") {
    normalizeOptionalUserField(ctx, doc, "actorId");
  } else if (table === "notifications") {
    normalizeRequiredUserField(ctx, doc, "userId", actorUserId);
  } else if (table === "messages") {
    normalizeRequiredUserField(ctx, doc, "senderId", actorUserId);
    normalizeRequiredUserField(ctx, doc, "recipientId", actorUserId);
  }
  return true;
}

/**
 * Inserta un lote de filas de una copia remapeando sus referencias. Es el único
 * camino que escribe una restauración: la comprobación previa lo recorre igual y
 * después lo deshace, para que lo validado sea exactamente lo que se escribe.
 */
async function insertBackupRows(
  ctx: MutationCtx,
  userId: Id<"users">,
  table: BackupTableName,
  rows: Array<Record<string, unknown>>,
  idMap: Map<string, string>,
  storageIdMap: StorageIdResolver = EMPTY_STORAGE_ID_RESOLVER,
): Promise<InsertedPairs> {
  const createdPairs: InsertedPairs = [];

  for (const rawRow of rows) {
    const oldId = typeof rawRow._id === "string" ? rawRow._id : undefined;

    // Una copia de correo sin su ficha no se restaura: sería una huérfana
    // artificial. Se omite y queda la traza, sin inventar un destino.
    if (table === "mailShares") {
      const oldDestinationId =
        typeof rawRow.destinationId === "string"
          ? rawRow.destinationId
          : undefined;
      const destinationId =
        oldDestinationId === undefined
          ? undefined
          : idMap.get(oldDestinationId);
      if (destinationId === undefined) {
        await logSecurityEvent(ctx, {
          actorId: userId,
          action: "mail_share_restore_skip",
          target: `mailShares:${String(rawRow.destinationReference ?? "")}`,
          metadata: { reason: "destination_missing" },
        });
        continue;
      }
      const mailDoc = restoreMailShareRow(rawRow, destinationId);
      sanitizeCrossDeploymentRefs(ctx, "mailShares", mailDoc, userId);
      const insertedId = await ctx.db.insert("mailShares", mailDoc as never);
      if (oldId) {
        idMap.set(oldId, String(insertedId));
        createdPairs.push({ oldId, newId: String(insertedId) });
      }
      continue;
    }

    const doc = remapBackupDocument(table, rawRow, idMap, storageIdMap);
    if (!sanitizeCrossDeploymentRefs(ctx, table, doc, userId)) {
      continue;
    }
    const insertedId = await ctx.db.insert(table as TableNames, doc as never);
    if (oldId) {
      idMap.set(oldId, String(insertedId));
      createdPairs.push({ oldId, newId: String(insertedId) });
    }
  }

  return createdPairs;
}

export const insertTableBatch = internalMutation({
  args: batchArgs,
  handler: async (ctx, args): Promise<InsertedPairs> => {
    await assertAdminUser(ctx, args.userId);
    const table = restoreTable(args.table);
    // Punto de ruptura de las pruebas de recuperación: simula un backend que
    // corta entre el vaciado y el último lote. En producción no se rellena.
    if (backupFaults.failOnTable === table) {
      throw new ConvexError(
        "El backend ha cortado a mitad de la inserción (fallo simulado).",
      );
    }
    const { rows, idMap, storageIdMap } = readBatch(args);
    return await insertBackupRows(
      ctx,
      args.userId,
      table,
      rows,
      idMap,
      storageIdMap,
    );
  },
});

/**
 * Reinserta un lote del estado que había antes de vaciar. Es la vuelta atrás de
 * una restauración cortada, así que no se proyecta nada: las copias de correo
 * vuelven con su cuerpo, sus adjuntos y su `.eml`, y su destino se remapea como
 * cualquier otra referencia.
 */
export const insertSnapshotBatch = internalMutation({
  args: batchArgs,
  handler: async (ctx, args): Promise<InsertedPairs> => {
    await assertAdminUser(ctx, args.userId);
    const table = restoreTable(args.table);
    const { rows, idMap } = readBatch(args);
    const createdPairs: InsertedPairs = [];

    for (const rawRow of rows) {
      const oldId = typeof rawRow._id === "string" ? rawRow._id : undefined;
      const doc = remapBackupDocument(table, rawRow, idMap);
      if (table === "mailShares" && typeof doc.destinationId === "string") {
        const mapped = idMap.get(doc.destinationId);
        if (mapped !== undefined) doc.destinationId = mapped;
      }
      const insertedId = await ctx.db.insert(table as TableNames, doc as never);
      if (oldId) {
        idMap.set(oldId, String(insertedId));
        createdPairs.push({ oldId, newId: String(insertedId) });
      }
    }

    return createdPairs;
  },
});

/**
 * Comprueba un lote como lo insertaría la restauración. Al final lanza para que
 * Convex revierta el lote entero —también la traza de una copia de correo
 * omitida—, así que no queda nada escrito: se descubre si el esquema acepta las
 * filas antes de vaciar el taller. El remapeo viaja en el error (`pairs`) porque
 * es la única salida de una mutación deshecha, y los lotes siguientes lo
 * necesitan para no borrar referencias que sí existen en la copia.
 */
export const checkTableBatch = internalMutation({
  args: batchArgs,
  handler: async (ctx, args) => {
    await assertAdminUser(ctx, args.userId);
    const { rows, idMap, storageIdMap } = readBatch(args);
    const pairs = await insertBackupRows(
      ctx,
      args.userId,
      restoreTable(args.table),
      rows,
      idMap,
      storageIdMap,
    );
    throw new ConvexError({ pairs });
  },
});

export const applyMergeBatch = internalMutation({
  args: {
    ...batchArgs,
    decisionsJson: v.string(),
  },
  handler: async (ctx, args): Promise<InsertedPairs> => {
    await assertAdminUser(ctx, args.userId);
    const table = restoreTable(args.table);
    const { rows, idMap, storageIdMap } = readBatch(args);
    const decisions = JSON.parse(args.decisionsJson) as MergeDecisionInput[];
    const decisionMap = buildDecisionMap(decisions);
    const createdPairs: InsertedPairs = [];
    const protectedFields = protectedFieldsForTable(table);

    for (const rawRow of rows) {
      const oldId = typeof rawRow._id === "string" ? rawRow._id : undefined;
      const decision = oldId ? decisionMap.get(`${table}::${oldId}`) : undefined;

      if (decision?.decision === "skip") {
        continue;
      }

      if (decision?.decision === "unify" && decision.targetId) {
        const normalizedTarget = ctx.db.normalizeId(
          table as TableNames,
          decision.targetId,
        );
        if (normalizedTarget !== null) {
          const existing = (await ctx.db.get(normalizedTarget)) as
            | Record<string, unknown>
            | null;
          if (existing) {
            const doc = remapBackupDocument(table, rawRow, idMap, storageIdMap);
            sanitizeCrossDeploymentRefs(ctx, table, doc, args.userId);
            const patch = mergeFieldsFillEmpty(existing, doc, protectedFields);
            if (Object.keys(patch).length > 0) {
              await ctx.db.patch(normalizedTarget, patch as never);
            }
            if (oldId) {
              idMap.set(oldId, String(normalizedTarget));
              createdPairs.push({ oldId, newId: String(normalizedTarget) });
            }
            continue;
          }
        }
      }

      const pairs = await insertBackupRows(
        ctx,
        args.userId,
        table,
        [rawRow],
        idMap,
        storageIdMap,
      );
      createdPairs.push(...pairs);
    }

    return createdPairs;
  },
});

export const syncMergeCounters = internalMutation({
  args: {
    userId: v.id("users"),
    maxByPrefix: v.record(v.string(), v.number()),
  },
  handler: async (ctx, args) => {
    await assertAdminUser(ctx, args.userId);
    const counters = await ctx.db.query("referenceCounters").collect();
    for (const counter of counters) {
      const upperKind = counter.kind.toUpperCase();
      const candidate = args.maxByPrefix[upperKind];
      if (typeof candidate === "number" && candidate > counter.last) {
        await ctx.db.patch(counter._id, { last: candidate });
      }
    }
  },
});

/** Un trozo de la foto del taller, guardada antes de vaciar. */
export const saveSnapshotChunk = internalMutation({
  args: {
    userId: v.id("users"),
    batch: v.string(),
    seq: v.number(),
    payload: v.string(),
    savedAt: v.number(),
    totalRecords: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await assertAdminUser(ctx, args.userId);
    await ctx.db.insert("workshopRestoreSnapshots", {
      batch: args.batch,
      seq: args.seq,
      payload: args.payload,
      savedBy: args.userId,
      savedAt: args.savedAt,
      aliveAt: args.savedAt,
      phase: "saving",
      processedRecords: 0,
      totalRecords: args.totalRecords ?? 0,
    });
  },
});

/**
 * Sella la foto: están todos sus trozos y la restauración puede empezar. En la
 * cabecera quedan el número de trozos y la suma de verificación del JSON.
 */
export const sealSnapshot = internalMutation({
  args: {
    userId: v.id("users"),
    batch: v.string(),
    chunkCount: v.number(),
    checksum: v.string(),
    totalRecords: v.number(),
  },
  handler: async (ctx, args) => {
    await assertAdminUser(ctx, args.userId);
    const head = await ctx.db
      .query("workshopRestoreSnapshots")
      .withIndex("by_batch", (q) => q.eq("batch", args.batch).eq("seq", 0))
      .unique();
    if (!head) return false;
    await ctx.db.patch(head._id, {
      complete: true,
      chunkCount: args.chunkCount,
      checksum: args.checksum,
      aliveAt: Date.now(),
      phase: "clearing",
      processedRecords: 0,
      totalRecords: args.totalRecords,
    });
    return true;
  },
});

/** El latido de una restauración en marcha; si la acción muere, deja de llegar. */
export const touchRestoreSnapshot = internalMutation({
  args: { userId: v.id("users"), batch: v.string() },
  handler: async (ctx, args) => {
    await assertAdminUser(ctx, args.userId);
    const head = await ctx.db
      .query("workshopRestoreSnapshots")
      .withIndex("by_batch", (q) => q.eq("batch", args.batch).eq("seq", 0))
      .unique();
    if (!head) return false;
    await ctx.db.patch(head._id, { aliveAt: Date.now() });
    return true;
  },
});

/**
 * Marca que la copia ya está escrita entera. Si la acción muere después, la
 * recuperación ve la marca y retira la foto sin deshacer la restauración.
 */
export const markSnapshotApplied = internalMutation({
  args: {
    userId: v.id("users"),
    batch: v.string(),
    totalRecords: v.number(),
    undoUntil: v.number(),
  },
  handler: async (ctx, args) => {
    await assertAdminUser(ctx, args.userId);
    const head = await ctx.db
      .query("workshopRestoreSnapshots")
      .withIndex("by_batch", (q) => q.eq("batch", args.batch).eq("seq", 0))
      .unique();
    if (!head) return false;
    const now = Date.now();
    await ctx.db.patch(head._id, {
      appliedAt: now,
      appliedRecords: args.totalRecords,
      phase: RESTORE_PHASE.COMPLETED,
      processedRecords: args.totalRecords,
      totalRecords: args.totalRecords,
      undoUntil: args.undoUntil,
      finishedAt: now,
      aliveAt: now,
    });
    return true;
  },
});

/** Escribe el avance visible sin tocar la integridad de la foto. */
export const reportRestoreProgress = internalMutation({
  args: {
    userId: v.id("users"),
    batch: v.string(),
    phase: v.union(
      v.literal("saving"),
      v.literal("clearing"),
      v.literal("inserting"),
    ),
    processedRecords: v.number(),
    totalRecords: v.number(),
  },
  handler: async (ctx, args) => {
    await assertAdminUser(ctx, args.userId);
    const head = await ctx.db
      .query("workshopRestoreSnapshots")
      .withIndex("by_batch", (q) => q.eq("batch", args.batch).eq("seq", 0))
      .unique();
    if (!head) return false;
    await ctx.db.patch(head._id, {
      phase: args.phase,
      processedRecords: Math.max(0, args.processedRecords),
      totalRecords: Math.max(0, args.totalRecords),
    });
    return true;
  },
});

/**
 * Antes de deshacer, la foto deja de estar marcada como aplicada: mientras la
 * vuelta atrás escribe, el estado visible es el de una restauración en curso y,
 * si la acción muere, la recuperación puede reaplicarla sin creer que ya está.
 */
export const beginSnapshotUndo = internalMutation({
  args: { userId: v.id("users"), batch: v.string() },
  handler: async (ctx, args) => {
    await assertAdminUser(ctx, args.userId);
    const head = await ctx.db
      .query("workshopRestoreSnapshots")
      .withIndex("by_batch", (q) => q.eq("batch", args.batch).eq("seq", 0))
      .unique();
    if (!head) return false;
    await ctx.db.patch(head._id, {
      appliedAt: undefined,
      appliedRecords: undefined,
      undoUntil: undefined,
      finishedAt: undefined,
      phase: "clearing",
      processedRecords: 0,
      aliveAt: Date.now(),
    });
    return true;
  },
});

/** La foto pendiente, si la hay: quién la guardó, cuándo y si está completa. */
export const pendingRestoreSnapshot = internalQuery({
  args: {},
  handler: async (ctx) => {
    // Se leen las cabeceras (`seq` 0), no el último trozo escrito: un lote a
    // medio escribir de un intento muerto no puede esconder una foto anterior
    // que sí está completa.
    const last = await ctx.db
      .query("workshopRestoreSnapshots")
      .withIndex("by_seq_savedAt", (q) => q.eq("seq", 0))
      .order("desc")
      .first();
    if (!last) return null;
    return snapshotView(last);
  },
});

type RestoreStatusView = {
  active: boolean;
  phase:
    | "idle"
    | "preparing"
    | "saving"
    | "clearing"
    | "inserting"
    | "completed"
    | "interrupted";
  processedRecords: number;
  totalRecords: number;
  startedAt: number | null;
  undoAvailable: boolean;
  undoUntil: number | null;
  completedAt: number | null;
};

/**
 * Estado visible de la restauración para la pantalla de Ajustes: fase, avance,
 * si sigue activa y si todavía se puede deshacer. Es una consulta pública de
 * solo lectura; sin sesión de administrador devuelve `null`.
 */
export const getRestoreStatus = query({
  args: {},
  handler: async (ctx): Promise<RestoreStatusView | null> => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get(userId);
    if (
      !user ||
      user.active === false ||
      user.isAnonymous === true ||
      user.role !== ROLES.ADMIN
    ) {
      return null;
    }

    const lease = await activeMaintenanceLease(ctx);
    const active = lease?.kind === "restore";
    const pending: PendingSnapshot | null = await ctx.runQuery(
      internal.workshopBackup.pendingRestoreSnapshot,
      {},
    );

    if (pending === null) {
      return {
        active,
        phase: active ? ("preparing" as const) : ("idle" as const),
        processedRecords: 0,
        totalRecords: 0,
        startedAt: null as number | null,
        undoAvailable: false,
        undoUntil: null as number | null,
        completedAt: null as number | null,
      };
    }

    if (pending.applied) {
      const undoAvailable =
        lease === null &&
        pending.undoUntil !== null &&
        pending.undoUntil > Date.now();
      return {
        active,
        phase: RESTORE_PHASE.COMPLETED,
        processedRecords: pending.appliedRecords,
        totalRecords: pending.totalRecords || pending.appliedRecords,
        startedAt: pending.savedAt,
        undoAvailable,
        undoUntil: undoAvailable ? pending.undoUntil : null,
        completedAt: pending.finishedAt,
      };
    }

    return {
      active,
      phase: active
        ? pending.phase === "saving" || pending.phase === null
          ? ("preparing" as const)
          : pending.phase
        : ("interrupted" as const),
      processedRecords: pending.processedRecords,
      totalRecords: pending.totalRecords,
      startedAt: pending.savedAt,
      undoAvailable: false,
      undoUntil: null as number | null,
      completedAt: null as number | null,
    };
  },
});

/**
 * Quién ejecuta la recuperación de una foto: su dueño si sigue siendo un
 * administrador activo y, si no —cuenta desactivada o borrada—, cualquier otro
 * administrador activo. `savedBy` no se toca: es la traza de quién la guardó.
 */
export const resolveSnapshotAdmin = internalQuery({
  args: { savedBy: v.id("users") },
  handler: async (ctx, args) => {
    const saved = await ctx.db.get(args.savedBy);
    if (
      saved &&
      saved.active !== false &&
      saved.isAnonymous !== true &&
      saved.role === ROLES.ADMIN
    ) {
      return args.savedBy;
    }
    const fallback = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", ROLES.ADMIN))
      .filter((q) =>
        q.and(
          q.neq(q.field("active"), false),
          q.neq(q.field("isAnonymous"), true),
        ),
      )
      .first();
    return fallback?._id ?? null;
  },
});

/** Un trozo de la foto, o `null` cuando ya no hay más. */
export const readSnapshotChunk = internalQuery({
  args: { batch: v.string(), seq: v.number() },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("workshopRestoreSnapshots")
      .withIndex("by_batch", (q) =>
        q.eq("batch", args.batch).eq("seq", args.seq),
      )
      .unique();
    return row?.payload ?? null;
  },
});

/**
 * Retira una foto inservible y deja la traza en la misma mutación: o quedan las
 * dos cosas —foto fuera y descarte auditado— o no queda ninguna.
 */
export const discardSnapshot = internalMutation({
  args: {
    userId: v.id("users"),
    batch: v.string(),
    savedBy: v.id("users"),
    reason: v.string(),
    chunkCount: v.optional(v.number()),
    checksum: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<number> => {
    await assertAdminUser(ctx, args.userId);
    const rows = await ctx.db
      .query("workshopRestoreSnapshots")
      .withIndex("by_batch", (q) => q.eq("batch", args.batch))
      .collect();
    for (const row of rows) await ctx.db.delete(row._id);
    const saved = await ctx.db.get(args.savedBy);
    await logSecurityEvent(ctx, {
      actorId: args.userId,
      action: "workshop_backup_discard",
      target: "system:backup",
      metadata: {
        reason: args.reason,
        snapshotSavedBy: args.savedBy,
        snapshotSavedByEmail: saved?.email ?? null,
        snapshotChunks: args.chunkCount ?? null,
        snapshotChecksum: args.checksum ?? null,
      },
    });
    return rows.length;
  },
});

/** Retira la foto cuando ya no hace falta (restauración hecha o recuperada). */
export const clearSnapshot = internalMutation({
  args: { userId: v.id("users"), batch: v.string() },
  handler: async (ctx, args) => {
    await assertAdminUser(ctx, args.userId);
    const rows = await ctx.db
      .query("workshopRestoreSnapshots")
      .withIndex("by_batch", (q) => q.eq("batch", args.batch))
      .collect();
    for (const row of rows) await ctx.db.delete(row._id);
    return rows.length;
  },
});

/**
 * Retira las fotos que ya no son la actual. La recuperación solo mira la
 * cabecera más reciente: cualquier lote anterior —o los trozos de una escritura
 * que murió antes de sellar— es una foto huérfana que nunca se va a aplicar y
 * que, sin esta pasada, se quedaría en la base para siempre.
 *
 * `keepBatch` es la foto que sigue en juego (restauración viva o ventana de
 * deshacer abierta). Sin él se retiran todas. La traza guarda los lotes y los
 * documentos retirados, no sus contenidos.
 */
export const pruneOrphanSnapshots = internalMutation({
  args: {
    userId: v.optional(v.id("users")),
    keepBatch: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.userId !== undefined) await assertAdminUser(ctx, args.userId);
    // Se recorre de la foto más antigua a la más reciente. Así la foto que se
    // conserva —normalmente la última— no bloquea las páginas antiguas, y cada
    // pasada avanza sin volver a leer lo que ya retiró.
    const rows = await ctx.db
      .query("workshopRestoreSnapshots")
      .withIndex("by_savedAt")
      .order("asc")
      .take(SNAPSHOT_PRUNE_PAGE);
    const touchedPhotos = new Set<string>();
    let removedChunks = 0;
    for (const row of rows) {
      if (args.keepBatch !== undefined && row.batch === args.keepBatch) {
        continue;
      }
      await ctx.db.delete(row._id);
      touchedPhotos.add(row.batch);
      removedChunks += 1;
    }
    // Una foto puede quedar partida entre dos páginas. Solo se cuenta cuando
    // esta página retira su último documento; si aún le quedan trozos, la
    // página siguiente la cerrará y la contará una sola vez. La auditoría, en
    // cambio, se escribe igualmente por página.
    const removedPhotos = new Set<string>();
    for (const batch of touchedPhotos) {
      const remaining = await ctx.db
        .query("workshopRestoreSnapshots")
        .withIndex("by_batch", (q) => q.eq("batch", batch))
        .first();
      if (remaining === null) removedPhotos.add(batch);
    }
    if (removedChunks > 0) {
      await logSecurityEvent(ctx, {
        actorId: args.userId ?? null,
        action: "workshop_backup_prune",
        target: "system:backup",
        metadata: {
          keptBatch: args.keepBatch ?? null,
          photos: [...removedPhotos].sort(),
          chunks: removedChunks,
        },
      });
    }
    // `photos` son lotes; `chunks`, los documentos que los componen. No se
    // mezclan: el aviso usa `photos` y la auditoría guarda ambos por separado.
    return { photos: removedPhotos.size, chunks: removedChunks };
  },
});

/**
 * Avisa a los administradores de que la pasada automática ha tocado algo. No
 * se manda un aviso por cada ejecución: solo cuando hay una recuperación, un
 * descarte, el cierre de una foto o lotes huérfanos retirados.
 */
export const notifyRecoveryIntervention = internalMutation({
  args: {
    action: v.union(
      v.literal("kept"),
      v.literal("discarded"),
      v.literal("cleared"),
      v.literal("recovered"),
    ),
    prunedPhotos: v.number(),
  },
  handler: async (ctx, args) => {
    const parts: string[] = [];
    if (args.action === "recovered") {
      parts.push(
        "ha devuelto el taller al estado anterior a una restauración interrumpida",
      );
    } else if (args.action === "cleared") {
      parts.push("ha retirado la foto de una restauración terminada");
    } else if (args.action === "discarded") {
      parts.push("ha descartado una foto de restauración inservible");
    }
    // Una foto puede estar partida en varios documentos (`seq`): el aviso
    // cuenta fotos, no trozos, para no inflar el número.
    if (args.prunedPhotos > 0) {
      parts.push(
        args.prunedPhotos === 1
          ? "ha retirado 1 foto huérfana de restauraciones anteriores"
          : `ha retirado ${args.prunedPhotos} fotos huérfanas de restauraciones anteriores`,
      );
    }
    if (parts.length === 0) return false;
    await notifySecurityAlert(ctx, {
      message: `La pasada de recuperación ${parts.join(" y ")}.`,
    });
    return true;
  },
});

/**
 * Deja rastro de una pasada que no pudo terminar y avisa a los administradores.
 * La auditoría guarda el mensaje acotado; la campana usa un aviso genérico y un
 * enfriamiento, para que un fallo que se repite cada minuto no la inunde.
 */
export const recordRecoveryFailure = internalMutation({
  args: {
    message: v.string(),
    pendingBatch: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const message =
      args.message.trim().slice(0, 500) || "Error desconocido al recuperar.";
    // Se avisa antes de escribir la traza: el enfriamiento busca eventos
    // anteriores y, si esta fila ya existiera, no avisaría nunca. La
    // notificación no puede impedir que quede el diagnóstico: si falla, la
    // auditoría se escribe igualmente.
    await notifySecurityAlert(ctx, {
      message:
        "La pasada de recuperación ha fallado y no ha podido completarse. Revisa la auditoría de seguridad.",
      cooldownAction: "workshop_backup_recovery_failure",
      cooldownMs: RECOVERY_FAILURE_COOLDOWN_MS,
    }).catch(() => undefined);
    await logSecurityEvent(ctx, {
      actorId: null,
      action: "workshop_backup_recovery_failure",
      target: "system:backup",
      metadata: {
        error: message,
        pendingBatch: args.pendingBatch ?? null,
      },
    });
  },
});

export const logAudit = internalMutation({
  args: {
    userId: v.id("users"),
    kind: v.union(v.literal("export"), v.literal("restore")),
    totalRecords: v.number(),
    fileCount: v.optional(v.number()),
    fileBytes: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await assertAdminUser(ctx, args.userId);
    await logSecurityEvent(ctx, {
      actorId: args.userId,
      action:
        args.kind === "export"
          ? "workshop_backup_export"
          : "workshop_backup_restore",
      target: "system:backup",
      metadata: {
        totalRecords: args.totalRecords,
        fileCount: args.fileCount ?? 0,
        fileBytes: args.fileBytes ?? 0,
      },
    });
  },
});

/**
 * Deja constancia de una restauración recuperada: quién la ejecutó y quién
 * había guardado la foto, que desaparece al retirarla. Así la traza del dueño
 * de la foto sobrevive a la recuperación.
 */
export const logRecovery = internalMutation({
  args: {
    userId: v.id("users"),
    savedBy: v.id("users"),
    totalRecords: v.number(),
    /** `true` si la copia ya estaba puesta y solo se retiró la foto. */
    applied: v.boolean(),
  },
  handler: async (ctx, args) => {
    await assertAdminUser(ctx, args.userId);
    const saved = await ctx.db.get(args.savedBy);
    await logSecurityEvent(ctx, {
      actorId: args.userId,
      action: "workshop_backup_recover",
      target: "system:backup",
      metadata: {
        totalRecords: args.totalRecords,
        snapshotSavedBy: args.savedBy,
        snapshotSavedByEmail: saved?.email ?? null,
        snapshotApplied: args.applied,
      },
    });
  },
});

/** Deja constancia de una vuelta atrás solicitada desde la ventana de deshacer. */
export const logUndo = internalMutation({
  args: {
    userId: v.id("users"),
    savedBy: v.id("users"),
    totalRecords: v.number(),
  },
  handler: async (ctx, args) => {
    await assertAdminUser(ctx, args.userId);
    const saved = await ctx.db.get(args.savedBy);
    await logSecurityEvent(ctx, {
      actorId: args.userId,
      action: "workshop_backup_undo",
      target: "system:backup",
      metadata: {
        totalRecords: args.totalRecords,
        snapshotSavedBy: args.savedBy,
        snapshotSavedByEmail: saved?.email ?? null,
      },
    });
  },
});

/**
 * Pasa un lote por la comprobación previa y devuelve su remapeo. La
 * comprobación siempre se deshace lanzando el remapeo: si lo que llega no es
 * eso, el esquema rechaza la copia y se avisa sin haber borrado nada.
 */
async function checkBackupBatch(
  ctx: ActionCtx,
  args: BatchArgs,
): Promise<InsertedPairs> {
  try {
    await ctx.runMutation(internal.workshopBackup.checkTableBatch, args);
  } catch (error) {
    const data =
      error instanceof ConvexError ? (error.data as { pairs?: unknown }) : null;
    if (Array.isArray(data?.pairs)) return data.pairs as InsertedPairs;
    const detail = error instanceof Error ? error.message : String(error);
    throw new ConvexError(
      `La copia no se ha restaurado y el taller sigue como estaba: ${detail}`,
    );
  }
  throw new ConvexError(
    "La comprobación de la copia no se ha deshecho; no se ha restaurado nada.",
  );
}

/**
 * Recorre la copia: en modo `check` cada lote se inserta y se revierte; en modo
 * `restore` se escribe de verdad. Devuelve las filas que quedaron escritas.
 */
async function walkBackup(
  ctx: ActionCtx,
  userId: Id<"users">,
  tables: WorkshopBackupPayload["tables"],
  mode: "check" | "restore",
  storageIdMap: StorageIdResolver = EMPTY_STORAGE_ID_RESOLVER,
  onChunk?: (progress: {
    written: number;
    table: BackupTableName;
  }) => Promise<void>,
): Promise<number> {
  return await walkChunks(
    userId,
    tables,
    storageIdMap,
    (args) =>
      mode === "check"
        ? checkBackupBatch(ctx, args)
        : ctx.runMutation(internal.workshopBackup.insertTableBatch, args),
    onChunk,
  );
}

/** Exporta una copia completa en JSON de todas las tablas operativas del taller. */
export const exportBackup = action({
  args: {
    fileMode: v.optional(v.union(v.literal("inline"), v.literal("urls"))),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    rawJson: string;
    summary: BackupSummary;
    fileDescriptors?: BackupFileDescriptor[];
  }> => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new ConvexError(NO_SESSION_MSG);
    }
    const perm = await ctx.runQuery(internal.workshopBackup.checkAdmin, {
      userId,
    });
    if (!perm.allowed) {
      throw new ConvexError(perm.reason ?? NO_ADMIN_MSG);
    }

    const collected = await ctx.runQuery(
      internal.workshopBackup.collectAllTables,
      { userId },
    );

    // La copia se comprueba antes de entregarla, con el mismo camino que usará
    // la restauración. Si una fila no se pudiera volver a insertar, es mejor
    // saberlo ahora que cuando alguien intente restaurar el archivo.
    try {
      await walkBackup(ctx, userId, collected.tables, "check");
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new ConvexError(
        `La copia no se ha podido generar porque no se podría restaurar: ${detail}`,
      );
    }

    const exportedAt = Date.now();

    // En modo `urls`, Convex no carga binarios en los 64 MB de heap V8: solo
    // devuelve las URLs firmadas para que el navegador los empaquete.
    if (args.fileMode === "urls") {
      const descriptors = await collectBackupFileDescriptors(
        ctx,
        userId,
        collected.tables,
      );
      const payload = {
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        exportedAt,
        exportedBy: perm.actorName,
        tables: collected.tables,
        manifest: backupManifest(collected.tables),
      };

      await ctx.runMutation(internal.workshopBackup.logAudit, {
        userId,
        kind: "export",
        totalRecords: collected.totalRecords,
        fileCount: descriptors.files.length,
        fileBytes: descriptors.bytes,
      });

      return {
        rawJson: JSON.stringify(payload),
        summary: {
          exportedAt,
          exportedBy: perm.actorName,
          totalRecords: collected.totalRecords,
          tableCounts: collected.tableCounts,
          fileCount: descriptors.files.length,
          fileBytes: descriptors.bytes,
        },
        ...(descriptors.files.length === 0
          ? {}
          : { fileDescriptors: descriptors.files }),
      };
    }

    // La comprobación de esquema va antes de leer los archivos: si la copia no
    // se pudiera restaurar, no se paga el coste de recorrer el almacén.
    const archivedFiles = await collectBackupFiles(
      ctx,
      userId,
      collected.tables,
    );

    const payload = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt,
      exportedBy: perm.actorName,
      tables: collected.tables,
      ...(archivedFiles.files.length === 0
        ? {}
        : { files: archivedFiles.files }),
      manifest: backupManifest(collected.tables, archivedFiles.files),
    };

    await ctx.runMutation(internal.workshopBackup.logAudit, {
      userId,
      kind: "export",
      totalRecords: collected.totalRecords,
      fileCount: archivedFiles.files.length,
      fileBytes: archivedFiles.bytes,
    });

    return {
      rawJson: JSON.stringify(payload),
      summary: {
        exportedAt,
        exportedBy: perm.actorName,
        totalRecords: collected.totalRecords,
        tableCounts: collected.tableCounts,
        fileCount: archivedFiles.files.length,
        fileBytes: archivedFiles.bytes,
      },
    };
  },
});

export const generateBackupUploadUrl = mutation({
  args: {},
  handler: async (ctx): Promise<string> => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new ConvexError(NO_SESSION_MSG);
    }
    await assertAdminUser(ctx, userId);
    return await ctx.storage.generateUploadUrl();
  },
});

async function refreshWorkshopCounters(ctx: ActionCtx): Promise<void> {
  await ctx.runMutation(internal.dashboard.rebuildStats, {});
  await ctx.runMutation(internal.publicStats.refresh, {});
}

/**
 * Restaura una copia de seguridad JSON completa remapeando referencias internas.
 *
 * Antes de vaciar nada recorre la copia entera en seco: un registro que el
 * esquema rechaza detiene la restauración con el taller todavía intacto. Antes
 * de vaciar guarda el estado actual en la base, en trozos: si la inserción se
 * corta a mitad —incluso si la acción muere y no llega a ver el fallo—, la
 * pasada de recuperación o la siguiente restauración reescriben ese estado y el
 * taller deja de estar a medias.
 */
export const restoreBackup = action({
  args: {
    rawJson: v.string(),
    preUploadedFiles: v.optional(
      v.array(
        v.object({
          oldStorageId: v.string(),
          newStorageId: v.id("_storage"),
        }),
      ),
    ),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    restoredRecords: number;
    restoredFiles: number;
    exportedAt: number;
    undoUntil: number;
  }> => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new ConvexError(NO_SESSION_MSG);
    }
    const perm = await ctx.runQuery(internal.workshopBackup.checkAdmin, {
      userId,
    });
    if (!perm.allowed) {
      throw new ConvexError(perm.reason ?? NO_ADMIN_MSG);
    }

    const parsed = parseWorkshopBackup(args.rawJson);
    // Liberamos el JSON bruto nada más parsearlo para no retenerlo en el heap
    // de 64 MB de V8 durante el resto de la restauración.
    (args as { rawJson: string }).rawJson = "";
    if (!parsed.ok) {
      throw new ConvexError(parsed.error);
    }
    const auditFileCount =
      args.preUploadedFiles?.length ?? parsed.summary.fileCount ?? 0;
    const auditFileBytes = parsed.summary.fileBytes ?? 0;

    // 0. Tomar la reserva de mantenimiento antes de tocar nada. Sin ella, un
    //    vaciado o otra restauración podrían entrar entre la comprobación y la
    //    foto; mientras esté viva, `secureMutation` rechaza las escrituras del
    //    taller. Se suelta al terminar —también si algo falla—; si la acción
    //    muere, caduca sola.
    const batch = newSnapshotBatch();
    const leaseToken = await ctx.runMutation(
      internal.workshopMaintenance.acquireMaintenanceLease,
      { userId, kind: "restore" as const, batch },
    );
    const maintenance = { userId, kind: "restore" as const, token: leaseToken };
    const beat = snapshotHeartbeat(ctx, userId, batch, leaseToken);
    try {
      // 1. Si la restauración anterior se quedó a medias, su foto seguirá en la
      //    base: se devuelve el taller a como estaba antes de empezar otra. El
      //    latido distingue una acción viva —que no se toca— de una muerta; una
      //    foto sin sellar es de una escritura cortada y se descarta.
      const pending = await ctx.runQuery(
        internal.workshopBackup.pendingRestoreSnapshot,
        {},
      );
      if (pending !== null) {
        const undoLive =
          pending.applied &&
          pending.undoUntil !== null &&
          pending.undoUntil > Date.now();
        if (undoLive) {
          // Hay una restauración terminada que aún se podía deshacer. La nueva
          // restauración manda: se retira esa foto y su ventana de deshacer.
          await ctx.runMutation(internal.workshopBackup.clearSnapshot, {
            userId,
            batch: pending.batch,
          });
        } else if (Date.now() - pending.aliveAt < SNAPSHOT_STALE_MS) {
          throw new ConvexError(
            "Hay una restauración en marcha. Espera a que termine antes de lanzar otra.",
          );
        } else {
          // Sin latido: la foto es de una acción muerta. `resolvePendingSnapshot`
          // distingue si está sin sellar, aplicada o cortada a mitad.
          await resolvePendingSnapshot(ctx, userId, pending, leaseToken);
        }
      }

      // Cualquier otro lote que quedara de intentos anteriores es una foto
      // huérfana: la restauración nueva va a guardar la suya y solo esa podrá
      // deshacerse. Se retira antes de seguir, con traza.
      await ctx.runMutation(internal.workshopBackup.pruneOrphanSnapshots, {
        userId,
      });
      await refreshWorkshopCounters(ctx);

      // 2. Subir primero los archivos de la copia (si no vienen ya subidos
      //    desde el cliente; si algo falla se retiran con `discardStoredFiles`)
      //    para que la comprobación previa valide las filas con los `storageId`
      //    remapeados del destino.
      const storedFileIds: Id<"_storage">[] = [];
      let storageIdMap = new Map<string, string>();
      try {
        if (args.preUploadedFiles && args.preUploadedFiles.length > 0) {
          for (const entry of args.preUploadedFiles) {
            storedFileIds.push(entry.newStorageId);
            storageIdMap.set(entry.oldStorageId, String(entry.newStorageId));
          }
        } else {
          storageIdMap = await storeBackupFiles(
            ctx,
            parsed.backup.files,
            storedFileIds,
          );
          parsed.backup.files = undefined;
        }
        await walkBackup(
          ctx,
          userId,
          parsed.backup.tables,
          "check",
          storageIdMap,
          async () => {
            await beat();
          },
        );
      } catch (error) {
        await discardStoredFiles(ctx, storedFileIds);
        throw error;
      }
      const restoredFiles = storageIdMap.size;

      // 3. Guardar en la base el estado actual, en trozos, antes de vaciar. Si el
      //    backend muere a mitad —no solo si la acción llega a ver el fallo—, esta
      //    foto es lo que permite devolver el taller a como estaba: la recoge la
      //    pasada de recuperación o la siguiente restauración. Va después de la
      //    comprobación, que no escribe nada.
      const snapshot = await ctx.runQuery(
        internal.workshopBackup.collectAllTables,
        { userId, raw: true },
      );
      await saveSnapshot(
        ctx,
        userId,
        snapshot.tables,
        batch,
        leaseToken,
        snapshot.totalRecords,
        beat,
      );
      const progress = restoreProgressReporter(ctx, userId, batch, beat);
      const targetRecords = parsed.backup.manifest.totalRecords;

      let restoredRecords: number;
      let undoUntil: number;
      try {
        // 4. Vaciar e insertar en orden topológico remapeando oldId -> newId,
        //    latiendo entre lote y lote para que la pasada sepa que sigue viva.
        await progress("clearing", 0, snapshot.totalRecords);
        await clearWorkshop(ctx, userId, beat, async (deleted) => {
          await progress("clearing", deleted, snapshot.totalRecords);
        });
        await progress("inserting", 0, targetRecords);
        restoredRecords = await walkBackup(
          ctx,
          userId,
          parsed.backup.tables,
          "restore",
          storageIdMap,
          async ({ written }) => {
            await progress("inserting", written, targetRecords);
          },
        );
        // La copia está entera: si la acción muere antes de retirar la foto, la
        // recuperación sabrá que no tiene que deshacerla. La marca va en su propia
        // mutación; entre el último lote y ella queda una ventana de una mutación,
        // el precio de no meter la foto en el camino caliente de la inserción.
        undoUntil = Date.now() + BACKUP_UNDO_WINDOW_MS;
        await ctx.runMutation(internal.workshopBackup.markSnapshotApplied, {
          userId,
          batch,
          totalRecords: restoredRecords,
          undoUntil,
        });
        await refreshWorkshopCounters(ctx);
      } catch (error) {
        // Pruebas: como si el backend hubiera muerto antes de recuperar.
        if (backupFaults.simulateCrash) throw error;
        const detail = error instanceof Error ? error.message : String(error);
        try {
          await applySnapshot(ctx, userId, snapshot.tables, batch, leaseToken);
          await discardStoredFiles(ctx, storedFileIds);
        } catch (recoveryError) {
          const recoveryDetail =
            recoveryError instanceof Error
              ? recoveryError.message
              : String(recoveryError);
          throw new ConvexError(
            `La restauración falló a mitad y tampoco se pudo devolver el taller al estado anterior: ${recoveryDetail}. Fallo original: ${detail}`,
          );
        }
        throw new ConvexError(
          `La restauración falló a mitad y se ha devuelto el taller al estado anterior: ${detail}`,
        );
      }

      // Pruebas: como si el backend muriera con la copia entera puesta y la foto
      // todavía sin retirar.
      if (backupFaults.simulateCrashAfterInsert) {
        throw new ConvexError(
          "La restauración se ha cortado después de insertar la copia.",
        );
      }

      // 5. La copia está puesta. La foto no se retira todavía: queda como red
      //    para deshacer durante la ventana. Si la acción muere aquí, la
      //    recuperación la conserva hasta que la ventana expire.
      await ctx.runMutation(internal.workshopBackup.logAudit, {
        userId,
        kind: "restore",
        totalRecords: restoredRecords,
        fileCount: auditFileCount,
        fileBytes: auditFileBytes,
      });

      return {
        restoredRecords,
        restoredFiles,
        exportedAt: parsed.backup.exportedAt,
        undoUntil,
      };
    } finally {
      await ctx.runMutation(
        internal.workshopMaintenance.releaseMaintenanceLease,
        maintenance,
      );
    }
  },
});

/**
 * Deshace la última restauración terminada mientras su ventana siga abierta.
 * La foto previa —el estado exacto de antes de restaurar— se reelige como
 * destino y se reescribe igual que una recuperación. Después se retira.
 */
export const undoRestore = action({
  args: {},
  handler: async (ctx): Promise<{ restoredRecords: number }> => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new ConvexError(NO_SESSION_MSG);
    }
    const perm = await ctx.runQuery(internal.workshopBackup.checkAdmin, {
      userId,
    });
    if (!perm.allowed) {
      throw new ConvexError(perm.reason ?? NO_ADMIN_MSG);
    }

    const pending = await ctx.runQuery(
      internal.workshopBackup.pendingRestoreSnapshot,
      {},
    );
    if (
      pending === null ||
      !pending.complete ||
      !pending.applied ||
      pending.undoUntil === null
    ) {
      throw new ConvexError(
        "No hay una restauración reciente que se pueda deshacer.",
      );
    }
    if (pending.undoUntil <= Date.now()) {
      throw new ConvexError(
        "La ventana para deshacer esta restauración ya ha terminado.",
      );
    }

    const leaseToken = await ctx.runMutation(
      internal.workshopMaintenance.acquireMaintenanceLease,
      { userId, kind: "restore" as const, batch: pending.batch },
    );
    const maintenance = { userId, kind: "restore" as const, token: leaseToken };
    try {
      // Otra operación pudo retirar la foto entre la lectura y la reserva.
      const current = await ctx.runQuery(
        internal.workshopBackup.pendingRestoreSnapshot,
        {},
      );
      if (
        current === null ||
        current.batch !== pending.batch ||
        !current.complete ||
        !current.applied ||
        current.undoUntil === null ||
        current.undoUntil <= Date.now()
      ) {
        throw new ConvexError(
          "La ventana para deshacer esta restauración ya no está disponible.",
        );
      }

      let tables: WorkshopBackupPayload["tables"];
      try {
        tables = await loadSnapshot(ctx, current);
      } catch (error) {
        if (!(error instanceof UnusableSnapshotError)) throw error;
        await ctx.runMutation(internal.workshopBackup.discardSnapshot, {
          userId,
          batch: current.batch,
          savedBy: current.savedBy,
          reason: error.message,
          chunkCount: current.chunkCount,
          checksum: current.checksum ?? undefined,
        });
        throw new ConvexError(
          `No se puede deshacer la restauración: ${error.message}`,
        );
      }

      const beat = snapshotHeartbeat(ctx, userId, current.batch, leaseToken);
      const progress = restoreProgressReporter(
        ctx,
        userId,
        current.batch,
        beat,
      );
      // La foto que se reescribe es el estado anterior, no la copia que se
      // acaba de restaurar: el avance se mide sobre sus filas.
      const totalRecords = BACKUP_TABLES.reduce(
        (total, table) => total + (tables[table]?.length ?? 0),
        0,
      );

      await ctx.runMutation(internal.workshopBackup.beginSnapshotUndo, {
        userId,
        batch: current.batch,
      });
      await progress("clearing", 0, totalRecords);
      const restoredRecords = await applySnapshot(
        ctx,
        userId,
        tables,
        current.batch,
        leaseToken,
        async (phase, processedRecords) => {
          await progress(phase, processedRecords, totalRecords);
        },
      );

      // La foto que se acaba de aplicar ya se retiró; las anteriores tampoco
      // pueden volver a usarse.
      await ctx.runMutation(internal.workshopBackup.pruneOrphanSnapshots, {
        userId,
      });
      await refreshWorkshopCounters(ctx);

      await ctx.runMutation(internal.workshopBackup.logUndo, {
        userId,
        savedBy: current.savedBy,
        totalRecords: restoredRecords,
      });

      return { restoredRecords };
    } finally {
      await ctx.runMutation(
        internal.workshopMaintenance.releaseMaintenanceLease,
        maintenance,
      );
    }
  },
});

/**
 * Recupera una restauración que quedó a medias porque su acción murió (el
 * backend se cayó entre el vaciado y el último lote). La lanza el cron cada
 * minuto: si la foto sigue latiendo, no se toca; sin latido, se resuelve según
 * su estado: sin sellar se descarta; aplicada se conserva hasta que expire su
 * ventana de deshacer y después solo se retira; cortada a mitad se revierte al
 * estado anterior.
 */
export const recoverInterruptedRestore = internalAction({
  args: {},
  handler: async (ctx): Promise<{ recovered: boolean }> => {
    let pendingBatch: string | undefined;
    try {
      const pending = await ctx.runQuery(
        internal.workshopBackup.pendingRestoreSnapshot,
        {},
      );
      if (pending === null) {
        const pruned = await ctx.runMutation(
          internal.workshopBackup.pruneOrphanSnapshots,
          {},
        );
        if (pruned.photos > 0) {
          await ctx.runMutation(
            internal.workshopBackup.notifyRecoveryIntervention,
            { action: "kept" as const, prunedPhotos: pruned.photos },
          );
        }
        return { recovered: false };
      }
      pendingBatch = pending.batch;
      if (Date.now() - pending.aliveAt < SNAPSHOT_STALE_MS) {
        // La foto actual puede ser de una restauración viva: no se toca, pero las
        // anteriores ya no pueden aplicarse y se retiran igualmente.
        const pruned = await ctx.runMutation(
          internal.workshopBackup.pruneOrphanSnapshots,
          { keepBatch: pending.batch },
        );
        if (pruned.photos > 0) {
          await ctx.runMutation(
            internal.workshopBackup.notifyRecoveryIntervention,
            { action: "kept" as const, prunedPhotos: pruned.photos },
          );
        }
        return { recovered: false };
      }
      // La cuenta que guardó la foto puede haberse desactivado o borrado: la
      // recuperación la ejecuta cualquier administrador activo. `savedBy` se
      // queda en la foto y pasa a la auditoría al retirarla.
      const actor = await ctx.runQuery(
        internal.workshopBackup.resolveSnapshotAdmin,
        { savedBy: pending.savedBy },
      );
      if (actor === null) {
        throw new ConvexError(
          "No hay ningún administrador activo que pueda recuperar la restauración interrumpida.",
        );
      }
      // La recuperación también reescribe el taller: toma la misma reserva y deja
      // las escrituras bloqueadas mientras dura. Si otra operación sigue viva, no
      // la pisa; la siguiente pasada lo intentará.
      let leaseToken: string;
      try {
        leaseToken = await ctx.runMutation(
          internal.workshopMaintenance.acquireMaintenanceLease,
          { userId: actor, kind: "restore" as const, batch: pending.batch },
        );
      } catch (error) {
        if (error instanceof ConvexError) return { recovered: false };
        throw error;
      }
      const maintenance = {
        userId: actor,
        kind: "restore" as const,
        token: leaseToken,
      };
      try {
        const resolution = await resolvePendingSnapshot(
          ctx,
          actor,
          pending,
          leaseToken,
        );
        // Si la foto se conserva (ventana de deshacer), se queda ella sola; si se
        // resolvió o se descartó, no queda ninguna que preserve. En los dos casos
        // los lotes anteriores son huérfanos.
        const current = await ctx.runQuery(
          internal.workshopBackup.pendingRestoreSnapshot,
          {},
        );
        const pruned = await ctx.runMutation(
          internal.workshopBackup.pruneOrphanSnapshots,
          {
            // Si la foto resuelta era la última y se descartó, `current` puede ser
            // una anterior: esa tampoco se aplica, porque la última era la única
            // que correspondía al estado que se estaba restaurando.
            keepBatch:
              current?.batch === pending.batch ? current.batch : undefined,
          },
        );
        if (resolution.action !== "kept" || pruned.photos > 0) {
          await ctx.runMutation(
            internal.workshopBackup.notifyRecoveryIntervention,
            { action: resolution.action, prunedPhotos: pruned.photos },
          );
        }
        if (resolution.recovered) {
          await refreshWorkshopCounters(ctx);
        }
        return { recovered: resolution.recovered };
      } finally {
        await ctx.runMutation(
          internal.workshopMaintenance.releaseMaintenanceLease,
          maintenance,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // El fallo no puede tapar el error original: si la propia traza falla,
      // la pasada sigue propagando lo que de verdad ocurrió.
      await ctx
        .runMutation(internal.workshopBackup.recordRecoveryFailure, {
          message,
          ...(pendingBatch === undefined ? {} : { pendingBatch }),
        })
        .catch(() => undefined);
      throw error;
    }
  },
});

function toValidBackupTables(names: readonly string[]): Set<BackupTableName> {
  const valid = new Set<BackupTableName>();
  for (const name of names) {
    if (BACKUP_TABLES.includes(name as BackupTableName)) {
      valid.add(name as BackupTableName);
    }
  }
  return valid;
}

/**
 * Analiza en seco una copia frente al taller actual para proponer
 * unificaciones, detectar colisiones de código y resumir cambios del merge.
 */
export const analyzeBackupMerge = action({
  args: {
    rawJson: v.string(),
    selectedTables: v.array(v.string()),
    unlinkedOptional: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args): Promise<MergePlan> => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new ConvexError(NO_SESSION_MSG);
    }
    const perm = await ctx.runQuery(internal.workshopBackup.checkAdmin, {
      userId,
    });
    if (!perm.allowed) {
      throw new ConvexError(perm.reason ?? NO_ADMIN_MSG);
    }

    const parsed = parseWorkshopBackup(args.rawJson);
    (args as { rawJson: string }).rawJson = "";
    if (!parsed.ok) {
      throw new ConvexError(parsed.error);
    }

    const resolved = resolveMergeSelection(
      toValidBackupTables(args.selectedTables),
      toValidBackupTables(args.unlinkedOptional ?? []),
    );
    const target = await ctx.runQuery(
      internal.workshopBackup.collectAllTables,
      { userId },
    );

    return detectMergePlan(
      resolved.effectiveTables,
      parsed.backup.tables,
      target.tables,
    );
  },
});

/**
 * Fusiona selectivamente las tablas elegidas de una copia con el taller actual,
 * aplicando las decisiones de conflicto del administrador y guardando foto
 * previa para poder deshacer durante 10 minutos.
 */
export const mergeBackup = action({
  args: {
    rawJson: v.string(),
    selectedTables: v.array(v.string()),
    unlinkedOptional: v.optional(v.array(v.string())),
    decisions: v.array(
      v.object({
        table: v.string(),
        oldId: v.string(),
        decision: v.union(
          v.literal("unify"),
          v.literal("create_new"),
          v.literal("skip"),
        ),
        targetId: v.optional(v.string()),
      }),
    ),
    preUploadedFiles: v.optional(
      v.array(
        v.object({
          oldStorageId: v.string(),
          newStorageId: v.id("_storage"),
        }),
      ),
    ),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    mergedRecords: number;
    mergedFiles: number;
    undoUntil: number;
  }> => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new ConvexError(NO_SESSION_MSG);
    }
    const perm = await ctx.runQuery(internal.workshopBackup.checkAdmin, {
      userId,
    });
    if (!perm.allowed) {
      throw new ConvexError(perm.reason ?? NO_ADMIN_MSG);
    }

    const parsed = parseWorkshopBackup(args.rawJson);
    (args as { rawJson: string }).rawJson = "";
    if (!parsed.ok) {
      throw new ConvexError(parsed.error);
    }

    const resolved = resolveMergeSelection(
      toValidBackupTables(args.selectedTables),
      toValidBackupTables(args.unlinkedOptional ?? []),
    );
    if (resolved.effectiveTables.length === 0) {
      throw new ConvexError("Debes seleccionar al menos una tabla para fusionar.");
    }

    const batch = newSnapshotBatch();
    const leaseToken = await ctx.runMutation(
      internal.workshopMaintenance.acquireMaintenanceLease,
      { userId, kind: "restore" as const, batch },
    );
    const maintenance = { userId, kind: "restore" as const, token: leaseToken };
    const beat = snapshotHeartbeat(ctx, userId, batch, leaseToken);

    try {
      const pending = await ctx.runQuery(
        internal.workshopBackup.pendingRestoreSnapshot,
        {},
      );
      if (pending !== null) {
        const undoLive =
          pending.applied &&
          pending.undoUntil !== null &&
          pending.undoUntil > Date.now();
        if (undoLive) {
          await ctx.runMutation(internal.workshopBackup.clearSnapshot, {
            userId,
            batch: pending.batch,
          });
        } else if (Date.now() - pending.aliveAt < SNAPSHOT_STALE_MS) {
          throw new ConvexError(
            "Hay una restauración o fusión en marcha. Espera a que termine.",
          );
        } else {
          await resolvePendingSnapshot(ctx, userId, pending, leaseToken);
        }
      }

      await ctx.runMutation(internal.workshopBackup.pruneOrphanSnapshots, {
        userId,
      });
      await refreshWorkshopCounters(ctx);

      const storedFileIds: Id<"_storage">[] = [];
      let storageIdMap = new Map<string, string>();
      try {
        if (args.preUploadedFiles && args.preUploadedFiles.length > 0) {
          for (const entry of args.preUploadedFiles) {
            storedFileIds.push(entry.newStorageId);
            storageIdMap.set(entry.oldStorageId, String(entry.newStorageId));
          }
        } else {
          storageIdMap = await storeBackupFiles(
            ctx,
            parsed.backup.files,
            storedFileIds,
          );
          parsed.backup.files = undefined;
        }
      } catch (error) {
        await discardStoredFiles(ctx, storedFileIds);
        throw error;
      }

      const snapshot = await ctx.runQuery(
        internal.workshopBackup.collectAllTables,
        { userId, raw: true },
      );
      await saveSnapshot(
        ctx,
        userId,
        snapshot.tables,
        batch,
        leaseToken,
        snapshot.totalRecords,
        beat,
      );

      const decisionMap = buildDecisionMap(args.decisions);
      const prepared = prepareMergeTables(
        resolved.effectiveTables,
        parsed.backup.tables,
        snapshot.tables,
        decisionMap,
      );

      const targetRecords = BACKUP_TABLES.reduce(
        (acc, t) => acc + (prepared.tables[t]?.length ?? 0),
        0,
      );
      const progress = restoreProgressReporter(ctx, userId, batch, beat);
      const decisionsJson = JSON.stringify(args.decisions);

      let mergedRecords: number;
      let undoUntil: number;
      try {
        await progress("inserting", 0, targetRecords);
        mergedRecords = await walkChunks(
          userId,
          prepared.tables,
          storageIdMap,
          async (chunkArgs) => {
            return await ctx.runMutation(
              internal.workshopBackup.applyMergeBatch,
              {
                ...chunkArgs,
                decisionsJson,
              },
            );
          },
          async ({ written }) => {
            await progress("inserting", written, targetRecords);
          },
        );
        if (Object.keys(prepared.maxNumberByPrefix).length > 0) {
          await ctx.runMutation(internal.workshopBackup.syncMergeCounters, {
            userId,
            maxByPrefix: prepared.maxNumberByPrefix,
          });
        }
        undoUntil = Date.now() + BACKUP_UNDO_WINDOW_MS;
        await ctx.runMutation(internal.workshopBackup.markSnapshotApplied, {
          userId,
          batch,
          totalRecords: mergedRecords,
          undoUntil,
        });
        await refreshWorkshopCounters(ctx);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        try {
          await applySnapshot(ctx, userId, snapshot.tables, batch, leaseToken);
          await discardStoredFiles(ctx, storedFileIds);
        } catch (recoveryError) {
          const recoveryDetail =
            recoveryError instanceof Error
              ? recoveryError.message
              : String(recoveryError);
          throw new ConvexError(
            `La fusión falló a mitad y no se pudo devolver el taller al estado anterior: ${recoveryDetail}. Fallo original: ${detail}`,
          );
        }
        throw new ConvexError(
          `La fusión falló a mitad y se ha devuelto el taller al estado anterior: ${detail}`,
        );
      }

      await ctx.runMutation(internal.workshopBackup.logAudit, {
        userId,
        kind: "restore",
        totalRecords: mergedRecords,
        fileCount: storageIdMap.size,
        fileBytes: parsed.summary.fileBytes ?? 0,
      });

      return {
        mergedRecords,
        mergedFiles: storageIdMap.size,
        undoUntil,
      };
    } finally {
      await ctx.runMutation(
        internal.workshopMaintenance.releaseMaintenanceLease,
        maintenance,
      );
    }
  },
});
