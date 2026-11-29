import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/**
 * Exige una sesión autenticada de un miembro activo y no anónimo.
 */
export async function requireActiveMember(
  ctx: QueryCtx,
  message = "Debes iniciar sesión con una cuenta activa del taller.",
): Promise<Doc<"users">> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    throw new ConvexError(message);
  }
  const user = await ctx.db.get(userId);
  if (user === null || user.active === false || user.isAnonymous === true) {
    throw new ConvexError(message);
  }
  return user;
}

/** Nombre legible para auditoría y firmas dentro de Convex. */
export function actorDisplayName(
  user: Pick<Doc<"users">, "name" | "email"> | null | undefined,
  fallback = "Usuario del taller",
): string {
  return user?.name?.trim() || user?.email?.trim() || fallback;
}
