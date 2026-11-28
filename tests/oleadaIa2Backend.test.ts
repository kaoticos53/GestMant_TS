import { describe, expect, it } from "vitest";
import { internal } from "../src/convex/_generated/api";
import { backend } from "./backend";

describe("Oleada IA-2: búsqueda por tokens/sinónimos, Lo mío y registro abierto", () => {
  it("queryIncidents soporta búsqueda por tokens sin tildes, sinónimos y filtro assigneeId", async () => {
    const t = backend();

    const { techA, incAId, reqBId } = await t.run(async (ctx) => {
      const now = Date.now();
      const techA = await ctx.db.insert("users", {
        name: "Carlos Técnico",
        email: "carlos@taller.local",
        role: "tecnico",
        active: true,
      });
      const techB = await ctx.db.insert("users", {
        name: "Lucía Técnica",
        email: "lucia@taller.local",
        role: "tecnico",
        active: true,
      });

      const incAId = await ctx.db.insert("incidents", {
        reference: "INC-0101",
        status: "assigned",
        priority: "high",
        reporterName: "Recepción",
        assigneeId: techA,
        assigneeName: "Carlos Técnico",
        model: "Fresadora CNC Haas",
        description: "Fallo en solenoide hidráulico principal",
        reportedAt: now,
        history: [],
        createdAt: now,
        updatedAt: now,
      });

      await ctx.db.insert("incidents", {
        reference: "INC-0102",
        status: "waitingParts",
        priority: "medium",
        reporterName: "Recepción",
        assigneeId: techB,
        assigneeName: "Lucía Técnica",
        model: "Torno paralelo",
        description: "Correa desgastada",
        reportedAt: now - 1000,
        history: [],
        createdAt: now - 1000,
        updatedAt: now - 1000,
      });

      const reqBId = await ctx.db.insert("partRequests", {
        reference: "PET-0201",
        status: "pending",
        priority: "normal",
        requesterId: techB,
        requesterName: "Lucía Técnica",
        equipment: "Torno paralelo",
        lines: [],
        createdAt: now,
      });

      return { techA, techB, incAId, reqBId };
    });

    // Búsqueda por tokens desordenados + sinónimo (avería -> fallo) + tildes
    const synMatches = await t.query(internal._ai.workshopTools.queryIncidents, {
      query: "avería hidráulico haas",
    });
    expect(synMatches.map((m) => m.reference)).toEqual(["INC-0101"]);
    expect(synMatches[0].statusLabel).toBe("Asignada");
    expect(synMatches[0].assigneeName).toBe("Carlos Técnico");

    // Filtro "Lo mío" (assigneeId)
    const mine = await t.query(internal._ai.workshopTools.queryIncidents, {
      assigneeId: techA,
    });
    expect(mine.map((m) => m.reference)).toEqual(["INC-0101"]);

    // openRecordContext respeta permisos y ownership
    const allowedSummary = await t.query(internal.ai.openRecordContext, {
      kind: "incident",
      id: incAId,
      userId: techA,
      canIncidents: true,
      canRequests: true,
      requestsOwnOnly: true,
      canPurchasing: false,
    });
    expect(allowedSummary).toContain("INC-0101");
    expect(allowedSummary).toContain("Asignada");

    const forbiddenReqSummary = await t.query(internal.ai.openRecordContext, {
      kind: "request",
      id: reqBId,
      userId: techA,
      canIncidents: true,
      canRequests: true,
      requestsOwnOnly: true,
      canPurchasing: false,
    });
    expect(forbiddenReqSummary).toBeNull();
  });
});
