// @vitest-environment jsdom
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  aiToolLabel,
  buildIncidentQaMessages,
  buildRoleChatSuggestions,
  buildWorkshopChatMessages,
} from "../src/lib/ai";
import { buildToolResultTable } from "../src/lib/ai/tables";
import { subscribeAiOpenReference } from "../src/lib/aiBridge";
import { AiMarkdownMessage } from "../src/components/ai/AiMarkdownMessage";
import { AiChatMessagesList } from "../src/components/ai/AiChatMessagesList";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Oleada IA-2: glosario, etiquetas y sugerencias por rol", () => {
  it("inyecta vocabulario obligatorio y registro abierto en buildWorkshopChatMessages", () => {
    const messages = buildWorkshopChatMessages({
      question: "¿Cuál es el estado?",
      openRecordSummary: "Incidencia INC-0010 | Estado: En espera de repuestos",
      context: {
        counts: {
          equipment: 5,
          incidents: 3,
          openIncidents: 2,
          spareParts: 10,
          lowStockParts: 1,
          partRequests: 4,
          purchaseOrders: 2,
        },
        equipment: [],
        incidents: [],
        spareParts: [],
        partRequests: [],
        purchaseOrders: [],
      },
    });
    const sys = messages[0].content;
    expect(sys).toContain("VOCABULARIO OBLIGATORIO");
    expect(sys).toContain("Incidencia");
    expect(sys).toContain("Petición de repuesto");
    expect(sys).toContain("REGISTRO ABIERTO EN PANTALLA:");
    expect(sys).toContain("INC-0010");
  });

  it("evita asumir que quien pregunta en incident_qa es siempre técnico", () => {
    const messages = buildIncidentQaMessages({
      question: "Resume las abiertas",
      incidents: [],
      variables: { usuario_nombre: "Laura" },
    });
    expect(messages[1].content).toContain("Pregunta de Laura:");
    expect(messages[1].content).not.toContain("Pregunta del técnico:");
  });

  it("traduce nombres internos de herramientas a español legible", () => {
    expect(aiToolLabel("search_incidents")).toBe("Incidencias");
    expect(aiToolLabel("search_spare_parts")).toBe("Catálogo de repuestos");
    expect(aiToolLabel("search_part_requests")).toBe("Peticiones de repuesto");
    expect(aiToolLabel("search_mailbox")).toBe("Buzón de correo");
  });

  it("adapta las sugerencias de inicio a las capacidades reales del rol", () => {
    const techSuggestions = buildRoleChatSuggestions({
      capabilities: {
        equipment: false,
        incidents: true,
        requests: true,
        purchasing: false,
        parts: false,
        manuals: false,
      },
      requestsOwnOnly: true,
      canViewMailbox: false,
      activeView: "Incidencias",
    });
    expect(techSuggestions).toContain(
      "¿Qué incidencias tengo asignadas ahora mismo?",
    );
    expect(techSuggestions).toContain(
      "¿En qué estado están mis peticiones de repuesto?",
    );
    expect(
      techSuggestions.some((s) => s.toLowerCase().includes("compra")),
    ).toBe(false);
    expect(
      techSuggestions.some((s) => s.toLowerCase().includes("stock mínimo")),
    ).toBe(false);
  });

  it("traduce estados y prioridades al español en buildToolResultTable", () => {
    const incTable = buildToolResultTable("search_incidents", [
      {
        reference: "INC-0001",
        status: "waitingParts",
        reportedAt: "2026-11-28",
        model: "Torno X",
        description: "Fallo motor",
      },
    ]);
    expect(incTable?.rows[0].cells.status).toBe("En espera de repuestos");

    const reqTable = buildToolResultTable("search_part_requests", [
      {
        reference: "PET-0002",
        status: "pending",
        priority: "urgent",
        requesterName: "Ana",
        equipment: "EQ-001",
      },
    ]);
    expect(reqTable?.rows[0].cells.status).toBe("Pendiente");
    expect(reqTable?.rows[0].cells.priority).toBe("Urgente");

    const poTable = buildToolResultTable("search_purchase_orders", [
      {
        reference: "OC-0003",
        status: "partial",
        supplier: "Suministros SA",
        linesCount: 2,
      },
    ]);
    expect(poTable?.rows[0].cells.status).toBe("Parcial");
  });
});

describe("Oleada IA-2: UX del chat y referencias clicables", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it("convierte referencias inline INC/PET/OC/EQ en botones clicables fuera de código", () => {
    const listener = vi.fn();
    const unsub = subscribeAiOpenReference(listener);

    act(() => {
      root.render(
        <AiMarkdownMessage
          content={"Revisa **INC-0042** en el equipo EQ-007 y no `INC-9999`."}
        />,
      );
    });

    const buttons = Array.from(container.querySelectorAll("button"));
    const incBtn = buttons.find((b) => b.textContent?.trim() === "INC-0042");
    const eqBtn = buttons.find((b) => b.textContent?.trim() === "EQ-007");
    const codeBtn = buttons.find((b) => b.textContent?.trim() === "INC-9999");

    expect(incBtn).toBeTruthy();
    expect(eqBtn).toBeTruthy();
    expect(codeBtn).toBeUndefined();

    act(() => {
      incBtn!.click();
      eqBtn!.click();
    });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenNthCalledWith(1, { reference: "INC-0042" });
    expect(listener).toHaveBeenNthCalledWith(2, { reference: "EQ-007" });

    unsub();
  });

  it("muestra etiquetas legibles de herramientas, botón Copiar y Reintentar en errores", () => {
    const onRetry = vi.fn();
    act(() => {
      root.render(
        <AiChatMessagesList
          entries={[
            {
              id: "a1",
              role: "assistant",
              content: "Todo correcto.",
              usedTools: ["search_incidents", "search_spare_parts"],
            },
            {
              id: "e1",
              role: "assistant",
              content: "Error de red",
              error: true,
              retryQuestion: "¿Qué incidencias tengo?",
            },
          ]}
          loading={false}
          suggestions={[]}
          onSelectSuggestion={vi.fn()}
          onRetry={onRetry}
          scrollContainerRef={createRef()}
          messagesEndRef={createRef()}
        />,
      );
    });

    expect(container.textContent).toContain("Incidencias");
    expect(container.textContent).toContain("Catálogo de repuestos");
    expect(container.textContent).not.toContain("search_incidents");

    const buttons = Array.from(container.querySelectorAll("button"));
    expect(buttons.some((b) => b.textContent?.includes("Copiar"))).toBe(true);

    const retryBtn = buttons.find((b) => b.textContent?.includes("Reintentar"));
    expect(retryBtn).toBeTruthy();
    act(() => {
      retryBtn!.click();
    });
    expect(onRetry).toHaveBeenCalledWith("¿Qué incidencias tengo?");
  });
});
