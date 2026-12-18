import { ConvexError } from "convex/values";
import { describe, expect, test } from "vitest";
import { api } from "../src/convex/_generated/api";
import { backend } from "./backend";

async function setupUsers() {
  const t = backend();
  const { adminId, techId, guestId } = await t.run(async (ctx) => {
    const adminId = await ctx.db.insert("users", {
      name: "Admin",
      email: "admin@taller.es",
      role: "admin",
      active: true,
    });
    const techId = await ctx.db.insert("users", {
      name: "Marcos Técnico",
      email: "marcos@taller.es",
      role: "technician",
      active: true,
    });
    const guestId = await ctx.db.insert("users", {
      name: "Invitado",
      email: "guest@taller.es",
      role: "guest",
      active: true,
      isAnonymous: true,
    });
    return { adminId, techId, guestId };
  });

  return {
    t,
    adminId,
    techId,
    asAdmin: t.withIdentity({ subject: `${adminId}|s-admin` }),
    asTech: t.withIdentity({ subject: `${techId}|s-tech` }),
    asGuest: t.withIdentity({ subject: `${guestId}|s-guest` }),
  };
}

describe("gateLog (Entradas y Salidas)", () => {
  test("protege acceso contra anónimos e invitados sin permisos", async () => {
    const { t, asGuest } = await setupUsers();
    await expect(t.query(api.gateLog.list, {})).rejects.toThrow(ConvexError);
    await expect(asGuest.query(api.gateLog.list, {})).rejects.toThrow(
      /iniciar sesión/i,
    );
    await expect(
      asGuest.mutation(api.gateLog.createEntry, {
        direction: "in",
        category: "parcel",
        title: "Paquete prueba",
      }),
    ).rejects.toThrow(/iniciar sesión/i);
  });

  test("registra paquetería, notifica al destinatario interno y permite entregar", async () => {
    const { t, techId, asAdmin, asTech } = await setupUsers();

    const id = await asAdmin.mutation(api.gateLog.createEntry, {
      direction: "in",
      category: "parcel",
      title: "Caja sensores HidraMax",
      carrier: "SEUR",
      trackingNumber: "SEUR-9988",
      packagesCount: 2,
      origin: "HidraMax SL",
      recipientUserId: techId,
      storageLocation: "Estantería Recepción",
    });

    const list = await asTech.query(api.gateLog.list, { category: "parcel" });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      reference: "MOV-0001",
      status: "received",
      carrier: "SEUR",
      recipientName: "Marcos Técnico",
    });

    const notifs = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notifs.some((n) => n.userId === techId)).toBe(true);

    await asTech.mutation(api.gateLog.transitionStatus, {
      id,
      nextStatus: "delivered",
    });
    const after = await asTech.query(api.gateLog.list, {});
    expect(after[0]?.status).toBe("delivered");
  });

  test("gestiona material provisional en tránsito y vincula su salida posterior", async () => {
    const { t, asTech } = await setupUsers();

    const inId = await asTech.mutation(api.gateLog.createEntry, {
      direction: "in",
      category: "material",
      provisional: true,
      title: "Trípode Sachtler para reenviar",
      origin: "Plató 1",
      destination: "Delegación Sevilla",
      storageLocation: "Zona expedición",
    });

    const stats1 = await asTech.query(api.gateLog.stats, {});
    expect(stats1?.pendingDispatch).toBe(1);

    const outId = await asTech.mutation(api.gateLog.dispatchTransit, {
      id: inId,
      destination: "Delegación Sevilla",
      carrier: "MRW",
      trackingNumber: "MRW-555",
      recipientName: "Delegación Sevilla",
    });

    const inDoc = await t.run((ctx) => ctx.db.get(inId));
    const outDoc = await t.run((ctx) => ctx.db.get(outId));
    expect(inDoc?.status).toBe("dispatched");
    expect(inDoc?.linkedEntryId).toBe(outId);
    expect(outDoc?.direction).toBe("out");
    expect(outDoc?.linkedEntryId).toBe(inId);
  });

  test("crea asientos automáticos al crear equipos y ajustar stock", async () => {
    const { asAdmin } = await setupUsers();

    await asAdmin.mutation(api.equipment.create, {
      name: "Monitor Sony OLED",
      model: "PVM-A250",
      location: "Taller",
    });

    await asAdmin.mutation(api.spareParts.create, {
      code: "REP-100",
      name: "Fusible 5A",
      category: "Eléctrico",
      unit: "ud",
      stock: 10,
      minStock: 2,
    });

    const rows = await asAdmin.query(api.gateLog.list, {});
    expect(rows.some((r) => r.category === "equipment")).toBe(true);
    expect(rows.some((r) => r.category === "part")).toBe(true);
  });
});
