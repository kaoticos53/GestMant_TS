import { describe, expect, test } from "vitest";
import { api, internal } from "../src/convex/_generated/api";
import { DAY_MS } from "../src/lib/constants";
import {
  computePreventiveSchedule,
  computeWarrantyStatus,
} from "../src/lib/maintenancePlan";
import { backend } from "./backend";

describe("maintenancePlan (dominio puro)", () => {
  test("calcula estados preventivo y garantía correctamente", () => {
    const now = 1_700_000_000_000;
    expect(
      computePreventiveSchedule({
        intervalDays: 30,
        lastPerformedAt: now - 35 * DAY_MS,
        createdAt: now - 60 * DAY_MS,
        now,
      }).status,
    ).toBe("overdue");

    expect(
      computePreventiveSchedule({
        intervalDays: 30,
        lastPerformedAt: now - 25 * DAY_MS,
        createdAt: now - 60 * DAY_MS,
        now,
      }).status,
    ).toBe("due_soon");

    expect(
      computePreventiveSchedule({
        intervalDays: 90,
        lastPerformedAt: now - 70 * DAY_MS,
        createdAt: now - 100 * DAY_MS,
        now,
      }).status,
    ).toBe("upcoming");

    expect(
      computeWarrantyStatus({
        warrantyEndDate: now + 10 * DAY_MS,
        now,
      }).status,
    ).toBe("expiring_soon");
  });
});

describe("preventivos, préstamos y directorio de proveedores/SAT", () => {
  test("schedule, cron de avisos preventivos/garantía, activeLoans y suppliers.listDirectory", async () => {
    const t = backend();
    const now = Date.now();

    const { adminId, eqId, satId } = await t.run(async (ctx) => {
      const adminId = await ctx.db.insert("users", {
        name: "Admin",
        email: "admin@taller.es",
        role: "admin",
        active: true,
      });
      const modelId = await ctx.db.insert("equipmentModels", {
        model: "PXW-Z280",
        name: "Cámara 4K",
        checklist: ["Limpiar sensor", "Revisar firmware"],
        createdAt: now - 100 * DAY_MS,
        updatedAt: now - 100 * DAY_MS,
      });
      const eqId = await ctx.db.insert("equipment", {
        modelId,
        code: "EQ-001",
        name: "Cámara 4K",
        model: "PXW-Z280",
        maintenanceIntervalDays: 30,
        warrantyEndDate: now + 10 * DAY_MS,
        operationalState: "loaned",
        currentLoan: {
          borrowerName: "Plató 2",
          loanedAt: now - 5 * DAY_MS,
          expectedReturnAt: now - DAY_MS,
        },
        createdAt: now - 40 * DAY_MS,
        updatedAt: now - 40 * DAY_MS,
      });
      const satId = await ctx.db.insert("catalogs", {
        kind: "externalWorkshop",
        name: "Sony SAT Oficial",
        normalized: "sony sat oficial",
        address: "Madrid",
        contacts: [{ name: "Soporte", phone: "910000000" }],
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("incidents", {
        reference: "INC-900",
        equipmentKind: "Cámara",
        model: "PXW-Z280",
        description: "Error enfoque",
        severity: "high",
        status: "resolved",
        reportedAt: now - 10 * DAY_MS,
        closedAt: now - 2 * DAY_MS,
        reporterName: "Carlos",
        history: [],
        externalRepair: {
          companyName: "Sony SAT Oficial",
          defectNotes: "Fallo óptica",
          sentAt: now - 8 * DAY_MS,
          sentById: adminId,
          sentByName: "Admin",
          receivedAt: now - 3 * DAY_MS,
          equipmentSnapshot: { name: "Cámara 4K", model: "PXW-Z280" },
        },
        createdAt: now - 10 * DAY_MS,
        updatedAt: now - 2 * DAY_MS,
      });
      return { adminId, eqId, satId };
    });

    const asAdmin = t.withIdentity({ subject: `${adminId}|s-admin` });

    const schedule = await asAdmin.query(api.maintenance.schedule, {});
    expect(schedule).toHaveLength(1);
    expect(schedule[0]?.preventiveStatus).toBe("overdue");
    expect(schedule[0]?.warrantyStatus).toBe("expiring_soon");
    expect(schedule[0]?.checklist).toEqual([
      "Limpiar sensor",
      "Revisar firmware",
    ]);

    const loans = await asAdmin.query(api.equipment.activeLoans, {});
    expect(loans).toHaveLength(1);
    expect(loans[0]?.overdue).toBe(true);
    expect(loans[0]?.borrowerName).toBe("Plató 2");

    const dir = await asAdmin.query(api.suppliers.listDirectory, {});
    expect(dir).toHaveLength(1);
    expect(dir[0]).toMatchObject({
      _id: satId,
      totalRepairs: 1,
      avgSatDays: 5,
    });

    const cronRes = await t.mutation(
      internal.maintenance.notifyDuePreventives,
      {},
    );
    expect(cronRes.notified).toBe(2);

    // Registrar preventivo con checklist resuelve el vencimiento
    await asAdmin.mutation(api.maintenance.create, {
      equipmentId: eqId,
      kind: "preventive",
      title: "Revisión completa",
      performedAt: now,
      checklistResults: [
        { item: "Limpiar sensor", done: true },
        { item: "Revisar firmware", done: true },
      ],
    });
    const afterSchedule = await asAdmin.query(api.maintenance.schedule, {});
    expect(afterSchedule[0]?.preventiveStatus).toBe("upcoming");
  });
});
