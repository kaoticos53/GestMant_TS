import { ConvexError } from "convex/values";
import {
  BACKUP_TABLES,
  MAX_BACKUP_FILE_BYTES,
  MAX_BACKUP_FILES,
  MAX_BACKUP_FILES_BYTES,
  collectBackupStorageIds,
  decodeBackupFile,
  encodeBackupFile,
  type BackupFile,
  type BackupTableName,
  type StorageIdResolver,
  type WorkshopBackupPayload,
} from "../../lib/backup";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";

export const BACKUP_CHUNK_SIZE = 40;

export type InsertedPairs = Array<{ oldId: string; newId: string }>;

export type { StorageIdResolver };

export const EMPTY_STORAGE_ID_RESOLVER: StorageIdResolver = new Map<
  string,
  string
>();

export type BatchArgs = {
  userId: Id<"users">;
  table: BackupTableName;
  rowsJson: string;
  idMapJson: string;
  storageIdMapJson?: string;
};

/** Nombre de tabla del archivo, ya comprobado contra las permitidas. */
export function restoreTable(tableName: string): BackupTableName {
  const table = BACKUP_TABLES.find((t) => t === tableName);
  if (!table) {
    throw new ConvexError(`Tabla de backup no permitida: ${tableName}`);
  }
  return table;
}

/** Lote deserializado de la copia: filas y remapeo acumulado. */
export function readBatch(args: {
  rowsJson: string;
  idMapJson: string;
  storageIdMapJson?: string;
}) {
  const rows = JSON.parse(args.rowsJson) as Array<Record<string, unknown>>;
  const idEntries = JSON.parse(args.idMapJson) as Array<[string, string]>;
  const storageEntries = args.storageIdMapJson
    ? (JSON.parse(args.storageIdMapJson) as Array<[string, string]>)
    : [];
  return {
    rows,
    idMap: new Map<string, string>(idEntries),
    storageIdMap: new Map<string, string>(storageEntries),
  };
}

/**
 * Recorre unas tablas —las de una copia o las del estado guardado— en el orden
 * topológico, lote a lote, y acumula el remapeo entre lotes. Devuelve las filas
 * que el lote correspondiente dice haber escrito.
 */
export async function walkChunks(
  userId: Id<"users">,
  tables: WorkshopBackupPayload["tables"],
  storageIdMap: StorageIdResolver,
  run: (args: BatchArgs) => Promise<InsertedPairs>,
  onChunk?: (progress: {
    written: number;
    table: BackupTableName;
  }) => Promise<void>,
): Promise<number> {
  const idMap = new Map<string, string>();
  let written = 0;

  for (const table of BACKUP_TABLES) {
    const rows = tables[table];
    if (!rows || rows.length === 0) continue;

    for (let i = 0; i < rows.length; i += BACKUP_CHUNK_SIZE) {
      const pairs = await run({
        userId,
        table,
        rowsJson: JSON.stringify(rows.slice(i, i + BACKUP_CHUNK_SIZE)),
        idMapJson: JSON.stringify(Array.from(idMap.entries())),
        storageIdMapJson: JSON.stringify(Array.from(storageIdMap.entries())),
      });
      for (const pair of pairs) idMap.set(pair.oldId, pair.newId);
      // Solo cuentan las filas que de verdad volvieron: una copia de correo
      // omitida por no encontrar su ficha no es un registro restaurado.
      written += pairs.length;
      await onChunk?.({ written, table });
    }
  }

  return written;
}

export interface BackupFileDescriptor {
  storageId: string;
  contentType: string;
  size: number;
  url: string;
}

/**
 * Valida y resuelve URLs firmadas de descarga para los archivos citados por las
 * tablas exportables, sin cargar los binarios en la memoria V8 de Convex.
 */
export async function collectBackupFileDescriptors(
  ctx: ActionCtx,
  userId: Id<"users">,
  tables: WorkshopBackupPayload["tables"],
): Promise<{ files: BackupFileDescriptor[]; bytes: number }> {
  const stored = await ctx.runQuery(internal.workshopBackup.listStorageFiles, {
    userId,
  });
  const byId = new Map(stored.map((file) => [file.storageId, file]));
  const ids = collectBackupStorageIds(tables, new Set(byId.keys()));
  if (ids.length > MAX_BACKUP_FILES) {
    throw new ConvexError(
      "La copia no se ha podido generar: supera el número máximo de archivos.",
    );
  }
  const files: BackupFileDescriptor[] = [];
  let bytes = 0;

  for (const storageId of ids) {
    const meta = byId.get(storageId);
    const url = await ctx.storage.getUrl(storageId as Id<"_storage">);
    if (!meta || !url) {
      throw new ConvexError(
        "La copia no se ha podido generar: un archivo citado ya no está en el almacén.",
      );
    }
    if (meta.size > MAX_BACKUP_FILE_BYTES) {
      throw new ConvexError(
        "La copia no se ha podido generar: un archivo supera el tamaño máximo que cabe en ella.",
      );
    }
    bytes += meta.size;
    if (bytes > MAX_BACKUP_FILES_BYTES) {
      throw new ConvexError(
        "La copia no se ha podido generar: entre todos los archivos superan el tamaño máximo que cabe en ella.",
      );
    }
    files.push({
      storageId,
      contentType: meta.contentType || "application/octet-stream",
      size: meta.size,
      url,
    });
  }

  return { files, bytes };
}

/**
 * Lee del almacén todos los archivos citados por las tablas exportables y los
 * codifica para incluirlos en el JSON de copia de seguridad.
 */
export async function collectBackupFiles(
  ctx: ActionCtx,
  userId: Id<"users">,
  tables: WorkshopBackupPayload["tables"],
): Promise<{ files: BackupFile[]; bytes: number }> {
  const stored = await ctx.runQuery(internal.workshopBackup.listStorageFiles, {
    userId,
  });
  const byId = new Map(stored.map((file) => [file.storageId, file]));
  const ids = collectBackupStorageIds(tables, new Set(byId.keys()));
  const files: BackupFile[] = [];
  let bytes = 0;

  for (const storageId of ids) {
    const meta = byId.get(storageId);
    const blob = await ctx.storage.get(storageId as Id<"_storage">);
    if (!blob) {
      throw new ConvexError(
        "La copia no se ha podido generar: un archivo citado ya no está en el almacén.",
      );
    }
    if (blob.size > MAX_BACKUP_FILE_BYTES) {
      throw new ConvexError(
        "La copia no se ha podido generar: un archivo supera el tamaño máximo que cabe en ella.",
      );
    }
    bytes += blob.size;
    if (bytes > MAX_BACKUP_FILES_BYTES) {
      throw new ConvexError(
        "La copia no se ha podido generar: entre todos los archivos superan el tamaño máximo que cabe en ella.",
      );
    }
    const content = new Uint8Array(await blob.arrayBuffer());
    files.push({
      storageId,
      contentType: blob.type || meta?.contentType || "application/octet-stream",
      size: content.byteLength,
      data: encodeBackupFile(content),
    });
  }

  return { files, bytes };
}

/**
 * Vuelve a poner en el almacén los archivos de la copia y devuelve el remapeo
 * de sus ids. Los objetos nuevos se apuntan para poder retirarlos si la
 * restauración no llega a escribir las filas que los citan.
 */
export async function storeBackupFiles(
  ctx: ActionCtx,
  files: readonly BackupFile[] | undefined,
  storedIds: Id<"_storage">[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const file of files ?? []) {
    const bytes = decodeBackupFile(file.data);
    if (bytes.byteLength !== file.size) {
      throw new ConvexError(
        "Un archivo de la copia no coincide con el tamaño que declara.",
      );
    }
    const stored = await ctx.storage.store(
      new Blob([bytes], { type: file.contentType }),
    );
    file.data = "";
    storedIds.push(stored);
    map.set(file.storageId, String(stored));
  }
  return map;
}

/** Retira los archivos nuevos de una restauración que no llegó a escribirse. */
export async function discardStoredFiles(
  ctx: ActionCtx,
  storedIds: readonly Id<"_storage">[],
): Promise<void> {
  for (const storageId of storedIds) {
    try {
      await ctx.storage.delete(storageId);
    } catch {
      // La limpieza nocturna los recogerá si el borrado no llega a tiempo.
    }
  }
}
