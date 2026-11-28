import { describe, expect, it } from "vitest";
import { api, internal } from "../src/convex/_generated/api";
import { parseWorkshopQaResponse } from "../src/lib/ai";
import { backend } from "./backend";

describe("Oleada P2 + #12: propuestas incident/compra, presupuesto, privacidad y multi-cuenta", () => {
  it("parseWorkshopQaResponse soporta propuestas create_incident y create_purchase_order", () => {
    const incRaw = JSON.stringify({
      answer: "Propuesta de incidencia lista.",
      citedReferences: [],
      proposedAction: {
        kind: "create_incident",
        title: "Avería en compresor",
        model: "GA-15",
        serialNumber: "SN-100",
        priority: "high",
        description: "Presión inestable en el calderín",
      },
    });
    const incParsed = parseWorkshopQaResponse(incRaw, new Set());
    expect(incParsed.ok).toBe(true);
    if (incParsed.ok) {
      expect(incParsed.value.proposedAction?.kind).toBe("create_incident");
    }

    const poRaw = JSON.stringify({
      answer: "Propuesta de orden de compra lista.",
      citedReferences: ["REP-01"],
      proposedAction: {
        kind: "create_purchase_order",
        title: "Reposición Proveedor X",
        supplier: "Proveedor X",
        lines: [{ code: "REP-01", name: "Filtro", quantity: 4 }],
      },
    });
    const poParsed = parseWorkshopQaResponse(poRaw, new Set(["REP-01"]));
    expect(poParsed.ok).toBe(true);
    if (poParsed.ok) {
      expect(poParsed.value.proposedAction?.kind).toBe("create_purchase_order");
    }
  });

  it("checkMonthlyBudget bloquea al superar el tope mensual y permite si está por debajo", async () => {
    const t = backend();
    await t.mutation(internal.ai.recordAiUsage, {
      userName: "Técnico",
      task: "workshop_chat",
      model: "deepseek-chat",
      promptTokens: 300,
      completionTokens: 200,
      totalTokens: 500,
      durationMs: 100,
      ok: true,
    });

    const under = await t.query(internal.ai.checkMonthlyBudget, {
      budget: 1000,
    });
    expect(under.allowed).toBe(true);
    expect(under.usedTokens).toBe(500);

    const over = await t.query(internal.ai.checkMonthlyBudget, {
      budget: 500,
    });
    expect(over.allowed).toBe(false);
  });

  it("queryMailbox busca en múltiples cuentas y respeta aiMailboxExcluded", async () => {
    const t = backend();

    const userId = await t.run(async (ctx) => {
      const now = Date.now();
      const uid = await ctx.db.insert("users", {
        name: "Multi Correo",
        email: "multi@taller.local",
        role: "admin",
        active: true,
      });
      const acc1 = await ctx.db.insert("mailAccounts", {
        userId: uid,
        email: "uno@taller.local",
        serverUrl: "https://mail.taller.local",
        status: "connected",
        enabled: true,
        cacheLimitBytes: 1000000,
        cacheRetentionDays: 30,
        cacheBytes: 0,
        cacheBodyBytes: 0,
        cacheAttachmentBytes: 0,
        createdAt: now,
        updatedAt: now,
      });
      const acc2 = await ctx.db.insert("mailAccounts", {
        userId: uid,
        email: "dos@taller.local",
        serverUrl: "https://mail.taller.local",
        status: "connected",
        enabled: true,
        cacheLimitBytes: 1000000,
        cacheRetentionDays: 30,
        cacheBytes: 0,
        cacheBodyBytes: 0,
        cacheAttachmentBytes: 0,
        createdAt: now,
        updatedAt: now,
      });

      await ctx.db.insert("mailHeaders", {
        userId: uid,
        accountId: acc1,
        folderRemoteId: "INBOX",
        messageId: "m-1",
        subject: "Presupuesto bomba",
        fromName: "Prov A",
        fromAddress: "a@prov.local",
        date: now,
        size: 100,
        flags: "",
        hasAttachments: false,
        snippet: "Adjunto presupuesto",
        bodyState: "none",
      });
      await ctx.db.insert("mailHeaders", {
        userId: uid,
        accountId: acc2,
        folderRemoteId: "INBOX",
        messageId: "m-2",
        subject: "Envío urgente",
        fromName: "Prov B",
        fromAddress: "b@prov.local",
        date: now - 1000,
        size: 100,
        flags: "",
        hasAttachments: false,
        snippet: "Sale hoy",
        bodyState: "none",
      });
      return uid;
    });

    const multiResults = await t.query(internal._ai.workshopTools.queryMailbox, {
      userId,
      query: "",
    });
    expect(multiResults.map((r) => r.messageId).sort()).toEqual(["m-1", "m-2"]);

    const asUser = t.withIdentity({ subject: userId });
    await asUser.mutation(api.aiMemory.setMyMailboxAiExcluded, {
      excluded: true,
    });

    const afterExclude = await t.query(internal._ai.workshopTools.queryMailbox, {
      userId,
      query: "",
    });
    expect(afterExclude).toEqual([]);
  });
});
