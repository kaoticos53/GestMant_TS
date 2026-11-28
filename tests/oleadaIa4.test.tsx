// @vitest-environment jsdom
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildIncidentQaMessages,
  parseWorkshopQaResponse,
  PROTECTED_OUTPUT_CONTRACTS,
} from "../src/lib/ai";
import { AiChatMessagesList } from "../src/components/ai/AiChatMessagesList";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Oleada IA-4: propuestas con confirmación, inyección y feedback", () => {
  it("parseWorkshopQaResponse extrae y valida proposedAction cuando viene en JSON", () => {
    const raw = JSON.stringify({
      answer: "He preparado un borrador de petición de repuesto.",
      citedReferences: ["REP-01"],
      proposedAction: {
        kind: "create_part_request",
        title: "Reposición filtro hidráulico",
        equipment: "EQ-005",
        priority: "urgent",
        lines: [{ code: "REP-01", name: "Filtro hidráulico", quantity: 2 }],
      },
    });
    const parsed = parseWorkshopQaResponse(raw, new Set(["REP-01"]));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.proposedAction?.kind).toBe("create_part_request");
      expect(parsed.value.proposedAction?.priority).toBe("urgent");
      expect(parsed.value.proposedAction?.lines[0].quantity).toBe(2);
    }
  });

  it("envuelve datos no confiables e incluye guardia anti-inyección en prompts", () => {
    expect(PROTECTED_OUTPUT_CONTRACTS.workshop_chat).toContain("SEGURIDAD:");
    const msgs = buildIncidentQaMessages({
      question: "Resume",
      incidents: [],
    });
    expect(msgs[1].content).toContain("<datos_no_confiables>");
    expect(msgs[1].content).toContain("</datos_no_confiables>");
  });

  describe("UI de propuesta y feedback 👍/👎", () => {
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

    it("muestra tarjeta de propuesta con Confirmar/Descartar y botones 👍/👎", () => {
      const onConfirm = vi.fn();
      const onDiscard = vi.fn();
      const onFeedback = vi.fn();

      act(() => {
        root.render(
          <AiChatMessagesList
            entries={[
              {
                id: "a1",
                role: "assistant",
                content: "Propuesta lista.",
                proposedAction: {
                  kind: "create_part_request",
                  title: "Petición para Fresadora",
                  equipment: "EQ-002",
                  lines: [{ code: "REP-10", name: "Correa", quantity: 3 }],
                },
              },
            ]}
            loading={false}
            suggestions={[]}
            onSelectSuggestion={vi.fn()}
            onConfirmAction={onConfirm}
            onDiscardAction={onDiscard}
            onFeedback={onFeedback}
            scrollContainerRef={createRef()}
            messagesEndRef={createRef()}
          />,
        );
      });

      const confirmBtn = Array.from(container.querySelectorAll("button")).find(
        (b) => b.textContent?.includes("Confirmar y crear petición"),
      );
      const discardBtn = Array.from(container.querySelectorAll("button")).find(
        (b) => b.textContent?.includes("Descartar"),
      );
      const upBtn = container.querySelector('button[aria-label="Respuesta útil"]');

      expect(confirmBtn).toBeTruthy();
      expect(discardBtn).toBeTruthy();
      expect(upBtn).toBeTruthy();

      act(() => {
        (confirmBtn as HTMLButtonElement).click();
        (discardBtn as HTMLButtonElement).click();
        (upBtn as HTMLButtonElement).click();
      });

      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onDiscard).toHaveBeenCalledWith("a1");
      expect(onFeedback).toHaveBeenCalledWith("a1", "up");
    });
  });
});
