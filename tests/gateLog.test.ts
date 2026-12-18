import { describe, expect, test } from "vitest";
import {
  allowedGateLogTransitions,
  buildGateLogCsv,
  canTransitionGateLog,
  gateLogDaysElapsed,
  initialGateLogStatus,
  isGateLogOverdue,
} from "../src/lib/gateLog";
import { parseParcelLabelResponse } from "../src/lib/ai/parsers";
import { DAY_MS } from "../src/lib/constants";

describe("gateLog (dominio puro)", () => {
  test("asigna el estado inicial correcto según tipo, provisional y preaviso", () => {
    expect(
      initialGateLogStatus({ direction: "in", category: "parcel" }),
    ).toBe("received");
    expect(
      initialGateLogStatus({
        direction: "in",
        category: "material",
        provisional: true,
      }),
    ).toBe("pending_dispatch");
    expect(
      initialGateLogStatus({
        direction: "in",
        category: "parcel",
        expected: true,
      }),
    ).toBe("expected");
    expect(
      initialGateLogStatus({ direction: "out", category: "material" }),
    ).toBe("dispatched");
  });

  test("valida transiciones de la máquina de estados", () => {
    expect(canTransitionGateLog("expected", "received")).toBe(true);
    expect(canTransitionGateLog("received", "delivered")).toBe(true);
    expect(canTransitionGateLog("pending_dispatch", "dispatched")).toBe(true);
    expect(canTransitionGateLog("delivered", "received")).toBe(false);
    expect(allowedGateLogTransitions("pending_dispatch")).toEqual([
      "dispatched",
      "delivered",
      "returned",
    ]);
  });

  test("calcula vencimientos y días en tránsito", () => {
    const now = 1_700_000_000_000;
    expect(
      isGateLogOverdue(
        { status: "pending_dispatch", expectedAt: now - 1000 },
        now,
      ),
    ).toBe(true);
    expect(
      isGateLogOverdue(
        { status: "dispatched", expectedAt: now - 1000 },
        now,
      ),
    ).toBe(false);
    expect(gateLogDaysElapsed(now - 3 * DAY_MS - 100, now)).toBe(3);
  });

  test("exporta CSV con neutralización de fórmulas", () => {
    const csv = buildGateLogCsv([
      {
        reference: "MOV-0001",
        createdAt: 1_700_000_000_000,
        direction: "in",
        category: "parcel",
        status: "received",
        title: "Paquete filtros",
        carrier: "SEUR",
        trackingNumber: "12345",
        actorName: "Admin",
        notes: "=SUM(A1)",
      },
    ]);
    expect(csv).toContain("MOV-0001");
    expect(csv).toContain("SEUR");
    expect(csv).toContain("'=SUM(A1)");
  });

  test("parsea respuesta JSON del escáner de etiquetas de paquetería", () => {
    const parsed = parseParcelLabelResponse(
      '{"carrier":"DHL","trackingNumber":"JD001","sender":"Farnell","recipient":"Marcos","packagesCount":2,"confidence":"high"}',
    );
    expect(parsed).toEqual({
      ok: true,
      value: {
        carrier: "DHL",
        trackingNumber: "JD001",
        sender: "Farnell",
        recipient: "Marcos",
        packagesCount: 2,
        notes: undefined,
        confidence: "high",
      },
    });
  });
});
