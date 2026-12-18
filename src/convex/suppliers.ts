import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { DAY_MS } from "../lib/constants";
import { hasAnyCapability, memberOrNull } from "./permissions";
import { PURCHASE_ORDER_STATUSES } from "./schema";

async function requireDirectoryViewer(ctx: QueryCtx): Promise<Doc<"users">> {
  const user = await memberOrNull(ctx);
  if (!user) {
    throw new ConvexError("Debes iniciar sesión para ver Proveedores y SAT.");
  }
  const ok = await hasAnyCapability(ctx, user, [
    "viewPurchasing",
    "managePurchasing",
    "viewIncidents",
    "manageIncidents",
    "viewEquipment",
    "manageInventory",
  ]);
  if (!ok) {
    throw new ConvexError(
      "No tienes permisos para consultar el directorio de proveedores y SAT.",
    );
  }
  return user;
}

/**
 * Directorio unificado de Proveedores y Servicios Técnicos Externos (SAT)
 * con métricas reales de pedidos y tiempos de reparación externa.
 */
export const listDirectory = query({
  args: {},
  handler: async (ctx) => {
    await requireDirectoryViewer(ctx);

    const [catalogs, orders, incidents] = await Promise.all([
      ctx.db.query("catalogs").collect(),
      ctx.db.query("purchaseOrders").collect(),
      ctx.db.query("incidents").collect(),
    ]);

    const supplierStats = new Map<
      string,
      { totalOrders: number; openOrders: number; completedOrders: number }
    >();
    for (const po of orders) {
      const key = po.supplier.trim().toLowerCase();
      if (!key) continue;
      const cur = supplierStats.get(key) ?? {
        totalOrders: 0,
        openOrders: 0,
        completedOrders: 0,
      };
      cur.totalOrders += 1;
      if (po.status === PURCHASE_ORDER_STATUSES.COMPLETED) {
        cur.completedOrders += 1;
      } else if (po.status !== PURCHASE_ORDER_STATUSES.CANCELLED) {
        cur.openOrders += 1;
      }
      supplierStats.set(key, cur);
    }

    const now = Date.now();
    const satStats = new Map<
      string,
      {
        totalRepairs: number;
        openRepairs: number;
        overdueRepairs: number;
        totalDaysSum: number;
        completedRepairs: number;
      }
    >();
    for (const inc of incidents) {
      if (!inc.externalRepair) continue;
      const key = inc.externalRepair.companyName.trim().toLowerCase();
      if (!key) continue;
      const cur = satStats.get(key) ?? {
        totalRepairs: 0,
        openRepairs: 0,
        overdueRepairs: 0,
        totalDaysSum: 0,
        completedRepairs: 0,
      };
      cur.totalRepairs += 1;
      if (inc.externalRepair.receivedAt === undefined) {
        cur.openRepairs += 1;
        if (
          inc.externalRepair.expectedReturnAt !== undefined &&
          inc.externalRepair.expectedReturnAt < now
        ) {
          cur.overdueRepairs += 1;
        }
      } else {
        cur.completedRepairs += 1;
        cur.totalDaysSum += Math.max(
          0,
          (inc.externalRepair.receivedAt - inc.externalRepair.sentAt) / DAY_MS,
        );
      }
      satStats.set(key, cur);
    }

    return catalogs
      .filter((c) => c.kind === "supplier" || c.kind === "externalWorkshop")
      .map((c) => {
        const key = c.name.trim().toLowerCase();
        const po = supplierStats.get(key) ?? {
          totalOrders: 0,
          openOrders: 0,
          completedOrders: 0,
        };
        const sat = satStats.get(key) ?? {
          totalRepairs: 0,
          openRepairs: 0,
          overdueRepairs: 0,
          totalDaysSum: 0,
          completedRepairs: 0,
        };
        const avgSatDays =
          sat.completedRepairs > 0
            ? Math.round((sat.totalDaysSum / sat.completedRepairs) * 10) / 10
            : null;
        return {
          _id: c._id,
          kind: c.kind as "supplier" | "externalWorkshop",
          name: c.name,
          address: c.address ?? "",
          contacts: c.contacts ?? [],
          totalOrders: po.totalOrders,
          openOrders: po.openOrders,
          completedOrders: po.completedOrders,
          totalRepairs: sat.totalRepairs,
          openRepairs: sat.openRepairs,
          overdueRepairs: sat.overdueRepairs,
          avgSatDays,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  },
});

export const updateProfile = mutation({
  args: {
    id: v.id("catalogs"),
    address: v.optional(v.string()),
    contacts: v.optional(
      v.array(
        v.object({
          name: v.string(),
          role: v.optional(v.string()),
          phone: v.optional(v.string()),
          email: v.optional(v.string()),
        }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new ConvexError("Debes iniciar sesión para editar contactos.");
    }
    const user = await ctx.db.get(userId);
    if (!user || user.active === false || user.isAnonymous === true) {
      throw new ConvexError("Debes iniciar sesión para editar contactos.");
    }
    const allowed = await hasAnyCapability(ctx, user, [
      "managePurchasing",
      "manageIncidents",
      "manageEquipment",
    ]);
    if (!allowed) {
      throw new ConvexError(
        "No tienes permisos para editar datos de proveedores o SAT.",
      );
    }
    const row = await ctx.db.get(args.id);
    if (!row || (row.kind !== "supplier" && row.kind !== "externalWorkshop")) {
      throw new ConvexError("El proveedor o SAT ya no existe.");
    }
    await ctx.db.patch(args.id, {
      address: args.address?.trim() || undefined,
      contacts:
        args.contacts
          ?.map((c) => ({
            name: c.name.trim(),
            ...(c.role?.trim() ? { role: c.role.trim() } : {}),
            ...(c.phone?.trim() ? { phone: c.phone.trim() } : {}),
            ...(c.email?.trim() ? { email: c.email.trim() } : {}),
          }))
          .filter((c) => c.name !== "") ?? undefined,
    });
  },
});
