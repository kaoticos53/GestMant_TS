import { describe, expect, it } from "vitest";
import { api, internal } from "../src/convex/_generated/api";
import { backend } from "./backend";

describe("Oleada IA-3: consumo IA, rendimiento, memoria y escáner por serie", () => {
  it("recordAiUsage y usageSummary agregan llamadas, errores y tokens solo para admin", async () => {
    const t = backend();

    const { adminId, techId } = await t.run(async (ctx) => {
      const adminId = await ctx.db.insert("users", {
        name: "Admin Taller",
        email: "admin@taller.local",
        role: "admin",
        active: true,
      });
      const techId = await ctx.db.insert("users", {
        name: "Técnico Uno",
        email: "tec1@taller.local",
        role: "tecnico",
        active: true,
      });
      return { adminId, techId };
    });

    await t.mutation(internal.ai.recordAiUsage, {
      userId: techId,
      userName: "Técnico Uno",
      task: "workshop_chat",
      model: "deepseek-chat",
      promptTokens: 120,
      completionTokens: 80,
      totalTokens: 200,
      durationMs: 450,
      ok: true,
    });

    await t.mutation(internal.ai.recordAiUsage, {
      userId: techId,
      userName: "Técnico Uno",
      task: "label_scanner",
      model: "deepseek-chat",
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      durationMs: 200,
      ok: false,
      errorMessage: "Timeout",
    });

    const asTech = t.withIdentity({ subject: techId });
    expect(await asTech.query(api.ai.usageSummary, {})).toBeNull();

    const asAdmin = t.withIdentity({ subject: adminId });
    const summary = await asAdmin.query(api.ai.usageSummary, {});
    expect(summary).not.toBeNull();
    expect(summary!.totalCalls).toBe(2);
    expect(summary!.errorCalls).toBe(1);
    expect(summary!.totalTokens).toBe(200);
    expect(summary!.byTask).toHaveLength(2);
    expect(summary!.byUser[0].userName).toBe("Técnico Uno");
  });

  it("findEquipmentBySerial detecta duplicados sin distinguir mayúsculas ni espacios", async () => {
    const t = backend();

    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("equipment", {
        code: "EQ-009",
        name: "Compresor Atlas",
        model: "GA-15",
        serialNumber: "SN-9988-XY",
        createdAt: now,
        updatedAt: now,
      });
    });

    const found = await t.query(internal.ai.findEquipmentBySerial, {
      serialNumber: "  sn-9988-xy ",
    });
    expect(found?.code).toBe("EQ-009");
    expect(found?.model).toBe("GA-15");

    const missing = await t.query(internal.ai.findEquipmentBySerial, {
      serialNumber: "NO-EXISTE",
    });
    expect(missing).toBeNull();
  });

  it("workshopChatContext devuelve contadores y referencias válidas ligeras", async () => {
    const t = backend();

    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("equipment", {
        code: "EQ-010",
        name: "Torno",
        model: "TX-1",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("spareParts", {
        code: "REP-01",
        name: "Filtro",
        category: "Hidráulica",
        stock: 1,
        minStock: 3,
        unit: "ud",
        createdAt: now,
        updatedAt: now,
      });
    });

    const chatCtx = await t.query(internal.ai.workshopChatContext, {});
    expect(chatCtx.counts.equipment).toBe(1);
    expect(chatCtx.counts.spareParts).toBe(1);
    expect(chatCtx.counts.lowStockParts).toBe(1);
    expect(chatCtx.validRefs).toContain("EQ-010");
    expect(chatCtx.validRefs).toContain("REP-01");
  });

  it("searchMemory activa movimientos cuando el usuario tiene permiso de parts o equipment", async () => {
    const t = backend();

    const userId = await t.run(async (ctx) => {
      const now = Date.now();
      const uid = await ctx.db.insert("users", {
        name: "Operador",
        email: "op@taller.local",
        role: "tecnico",
        active: true,
      });
      await ctx.db.insert("aiKnowledgeChunks", {
        scope: "shared",
        module: "movements",
        entityId: "mov-1",
        reference: "REP-77",
        title: "REP-77 Rodamiento SKF",
        compactText: "[Mov. stock | ajuste] REP-77 Rodamiento SKF (+5) por Operador",
        tags: ["stock", "ajuste"],
        updatedAt: now,
      });
      return uid;
    });

    const res = await t.query(internal.aiMemory.searchMemory, {
      userId,
      query: "rodamiento",
      allowedModules: ["parts"],
      includeMailbox: false,
    });
    expect(res.chunks.some((c) => c.reference === "REP-77")).toBe(true);
  });
});
