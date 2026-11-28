import { describe, expect, test, vi } from "vitest";
import { api, internal } from "../src/convex/_generated/api";
import { aiCapabilitiesFromGrants, isAiRoleAllowed } from "../src/lib/ai";
import { buildToolResultTable } from "../src/lib/ai/tables";
import { DEFAULT_GRANTS } from "../src/lib/permissions";
import { backend } from "./backend";

const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

describe("Oleada IA-1 (P0 seguridad, permisos y fiabilidad)", () => {
  test("aiCapabilitiesFromGrants no concede acceso a módulos completos desde lookup*", () => {
    const caps = aiCapabilitiesFromGrants({
      ...DEFAULT_GRANTS.technician,
      viewEquipment: false,
      manageEquipment: false,
      lookupEquipment: true,
      viewInventory: false,
      manageInventory: false,
      lookupCatalog: true,
      viewRequests: false,
      decideRequests: false,
      createRequests: true,
    });

    expect(caps.equipment).toBe(false);
    expect(caps.parts).toBe(false);
    expect(caps.requests).toBe(true);
    expect(isAiRoleAllowed(["technician", "manager"], ["manager"])).toBe(true);
    expect(isAiRoleAllowed(["technician"], ["admin"])).toBe(false);
  });

  test("buildToolResultTable usa linesCount para compras", () => {
    const table = buildToolResultTable("search_purchase_orders", [
      {
        reference: "OC-0009",
        status: "pending",
        supplier: "Sony",
        linesCount: 4,
      },
    ]);
    expect(table).not.toBeNull();
    expect(table?.rows[0]?.cells.linesCount).toBe("4");
  });

  test("queryEquipmentHistory oculta incidencias y repuestos sin permiso, y queryPartRequests acota a propias", async () => {
    const t = backend();
    const { eqId, u1Id, u2Id } = await t.run(async (ctx) => {
      const user1 = await ctx.db.insert("users", {
        name: "Ana",
        email: "ana@taller.es",
        role: "technician",
        active: true,
      });
      const user2 = await ctx.db.insert("users", {
        name: "Luis",
        email: "luis@taller.es",
        role: "technician",
        active: true,
      });
      const eq = await ctx.db.insert("equipment", {
        code: "EQ-101",
        name: "Cámara",
        model: "FX6",
        createdAt: 1000,
        updatedAt: 1000,
      });
      await ctx.db.insert("incidents", {
        reference: "INC-0101",
        reporterName: "Ana",
        equipmentId: eq,
        model: "FX6",
        description: `${"a".repeat(198)}😀 fallo con emoji en corte`,
        reportedAt: 1000,
        status: "reported",
        history: [],
        createdAt: 1000,
        updatedAt: 1000,
      });
      await ctx.db.insert("spareParts", {
        code: "REP-1",
        name: "Batería",
        category: "Energía",
        stock: 3,
        minStock: 2,
        unit: "ud",
        compatibleWith: [eq],
        createdAt: 1000,
        updatedAt: 1000,
      });
      await ctx.db.insert("partRequests", {
        reference: "PET-0001",
        requesterId: user1,
        requesterName: "Ana",
        status: "pending",
        priority: "normal",
        lines: [],
        createdAt: 1000,
      });
      await ctx.db.insert("partRequests", {
        reference: "PET-0002",
        requesterId: user2,
        requesterName: "Luis",
        status: "pending",
        priority: "normal",
        lines: [],
        createdAt: 1001,
      });
      return { eqId: eq, u1Id: user1, u2Id: user2 };
    });

    const limited = await t.query(
      internal._ai.workshopTools.queryEquipmentHistory,
      { codeOrModel: "EQ-101", canIncidents: false, canParts: false },
    );
    expect(limited.equipment?.code).toBe("EQ-101");
    expect(limited.incidents).toEqual([]);
    expect(limited.compatibleParts).toEqual([]);

    const full = await t.query(
      internal._ai.workshopTools.queryEquipmentHistory,
      { codeOrModel: "EQ-101", canIncidents: true, canParts: true },
    );
    expect(full.incidents).toHaveLength(1);
    expect(LONE_SURROGATE.test(full.incidents[0]!.description)).toBe(false);
    expect(full.compatibleParts).toHaveLength(1);

    const ownRequests = await t.query(
      internal._ai.workshopTools.queryPartRequests,
      { requesterId: u1Id },
    );
    expect(ownRequests.map((r) => r.reference)).toEqual(["PET-0001"]);
    void eqId;
    void u2Id;
  });

  test("askIncidents exige permiso de incidencias, debug es solo admin y multi-rol admin funciona", async () => {
    process.env.DEEPSEEK_API_KEY = "sk-test";
    const t = backend();
    const { multiAdminId, techNoIncId } = await t.run(async (ctx) => {
      await ctx.db.insert("roles", {
        key: "technician",
        label: "Técnico",
        description: "Solo equipos",
        kind: "system",
        grants: {
          viewEquipment: true,
          viewIncidents: false,
        },
        createdAt: 1000,
        updatedAt: 1000,
      });
      await ctx.db.insert("aiSettings", {
        key: "default",
        enabled: true,
        baseUrl: "https://api.deepseek.com/v1",
        visionModel: "deepseek-chat",
        chatModel: "deepseek-chat",
        enabledModules: ["equipment", "incidents"],
        updatedAt: 1000,
      });
      const admin = await ctx.db.insert("users", {
        name: "MultiAdmin",
        email: "multi@taller.es",
        role: "technician",
        roles: ["technician", "admin"],
        active: true,
      });
      const tech = await ctx.db.insert("users", {
        name: "SinInc",
        email: "sininc@taller.es",
        role: "technician",
        roles: ["technician"],
        active: true,
      });
      return { multiAdminId: admin, techNoIncId: tech };
    });

    const tech = t.withIdentity({ subject: `${techNoIncId}|s1` });
    await expect(
      tech.action(api.ai.askIncidents, { question: "¿Qué pasó?" }),
    ).rejects.toThrow(/permiso/i);

    const multiAdmin = t.withIdentity({ subject: `${multiAdminId}|s1` });
    const canCfg = await t.query(internal.aiSettings.canConfigure, {
      userId: multiAdminId,
    });
    expect(canCfg).toBe(true);
    const stats = await multiAdmin.query(api.aiMemory.memoryStats, {});
    expect(stats).not.toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  answer: "Todo en orden.",
                  citedReferences: [],
                }),
              },
            },
          ],
        }),
      })),
    );

    const adminRes = await multiAdmin.action(api.ai.askWorkshop, {
      question: "Estado general",
      debug: true,
    });
    expect(adminRes.debugTrace).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  test("mailTaggingActions respeta tasks.mailTriage y allowedRoles", async () => {
    process.env.DEEPSEEK_API_KEY = "sk-test";
    const t = backend();
    const { techId } = await t.run(async (ctx) => {
      const uid = await ctx.db.insert("users", {
        name: "Técnico",
        email: "t@taller.es",
        role: "technician",
        roles: ["technician"],
        active: true,
      });
      const accId = await ctx.db.insert("mailAccounts", {
        userId: uid,
        email: "t@taller.es",
        serverUrl: "https://mail.taller.es",
        status: "connected",
        enabled: true,
        cacheLimitBytes: 10_000_000,
        cacheRetentionDays: 30,
        cacheBytes: 0,
        cacheBodyBytes: 0,
        cacheAttachmentBytes: 0,
        createdAt: 1000,
        updatedAt: 1000,
      });
      await ctx.db.insert("mailHeaders", {
        userId: uid,
        accountId: accId,
        folderRemoteId: "inbox",
        messageId: "msg-1",
        subject: "Aviso",
        fromName: "Ana",
        fromAddress: "ana@taller.es",
        date: 1000,
        size: 1024,
        flags: "u",
        hasAttachments: false,
        snippet: "Hola",
        bodyState: "none",
      });
      await ctx.db.insert("aiSettings", {
        key: "default",
        enabled: true,
        baseUrl: "https://api.deepseek.com/v1",
        visionModel: "deepseek-chat",
        chatModel: "deepseek-chat",
        tasks: {
          labelScanner: true,
          incidentQa: true,
          workshopChat: true,
          mailTriage: false,
        },
        updatedAt: 1000,
      });
      return { techId: uid };
    });

    const tech = t.withIdentity({ subject: `${techId}|s1` });
    await expect(
      tech.action(api.mailTaggingActions.analyzeMessageWithBody, {
        messageId: "msg-1",
      }),
    ).rejects.toThrow(/no está habilitado/i);
  });
});
