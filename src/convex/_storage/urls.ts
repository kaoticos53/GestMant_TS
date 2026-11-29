import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/**
 * Resuelve URLs firmadas de almacenamiento para una lista de adjuntos o
 * documentos cuando el cliente las solicita explícitamente; si `signUrls` es
 * falso, evita llamadas N+1 devolviendo `url: null`.
 */
export async function resolveSignedStorageUrls<
  T extends { storageId?: Id<"_storage"> },
>(
  ctx: QueryCtx,
  items: readonly T[] | undefined,
  signUrls: boolean,
): Promise<Array<T & { url: string | null }>> {
  const list = items ?? [];
  if (!signUrls) {
    return list.map((item) => ({
      ...item,
      url: null,
    }));
  }
  return await Promise.all(
    list.map(async (item) => ({
      ...item,
      url: item.storageId ? await ctx.storage.getUrl(item.storageId) : null,
    })),
  );
}
