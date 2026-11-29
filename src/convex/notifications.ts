import { ConvexError, v } from "convex/values";
import { requireActiveMember } from "./_auth/actor";
import { mutation, query } from "./_generated/server";

/** Últimos avisos del usuario (más recientes primero). */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireActiveMember(
      ctx,
      "Debes iniciar sesión para ver tus notificaciones.",
    );
    return await ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(30);
  },
});

/** Marca un aviso como leído (solo el propietario). */
export const markRead = mutation({
  args: { id: v.id("notifications") },
  handler: async (ctx, args) => {
    const user = await requireActiveMember(
      ctx,
      "Debes iniciar sesión para ver tus notificaciones.",
    );
    const notification = await ctx.db.get(args.id);
    if (!notification || notification.userId !== user._id) {
      throw new ConvexError("La notificación ya no existe.");
    }
    if (notification.read) return;
    await ctx.db.patch(args.id, { read: true });
  },
});

/** Marca todos los avisos del usuario como leídos. */
export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireActiveMember(
      ctx,
      "Debes iniciar sesión para ver tus notificaciones.",
    );
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q) =>
        q.eq("userId", user._id).eq("read", false),
      )
      .collect();
    for (const notification of unread) {
      await ctx.db.patch(notification._id, { read: true });
    }
    return unread.length;
  },
});
