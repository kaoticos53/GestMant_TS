import { api } from "@/convex/_generated/api";
import {
  AI_VARIABLE_CATALOG,
  buildRoleChatSuggestions,
  type AiProposedAction,
  type WorkshopChatTurn,
} from "@/lib/ai";
import { getErrorMessage } from "@/lib/workshop";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { toast } from "sonner";
import type { AiChatEntry } from "./AiChatMessagesList";

export type ChatEntry = AiChatEntry;

const MIN_PANEL_WIDTH = 320;
const DEFAULT_PANEL_WIDTH = 420;
const MAX_PANEL_WIDTH = 760;
const CHAT_STORAGE_KEY = "pulso-ai-chat-history-v1";

function loadSavedEntries(): ChatEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ChatEntry =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as ChatEntry).id === "string" &&
          typeof (item as ChatEntry).content === "string" &&
          ((item as ChatEntry).role === "user" ||
            (item as ChatEntry).role === "assistant"),
      )
      .slice(-20);
  } catch {
    return [];
  }
}

export function clampPanelWidth(width: number): number {
  const viewportCap =
    typeof window !== "undefined"
      ? Math.max(MIN_PANEL_WIDTH, window.innerWidth - 32)
      : MAX_PANEL_WIDTH;
  const max = Math.min(MAX_PANEL_WIDTH, viewportCap);
  return Math.min(max, Math.max(MIN_PANEL_WIDTH, Math.round(width)));
}

export const CHAT_VARIABLES = AI_VARIABLE_CATALOG.filter(
  (v) => v.scope === "chat" || v.scope === "ambos",
);

export interface OpenAiRecordContext {
  kind: "incident" | "request" | "purchaseOrder";
  id: string;
}

export interface WorkshopAiChatOptions {
  enabled?: boolean;
  activeView?: string;
  openRecord?: OpenAiRecordContext | null;
  showDebugTools?: boolean;
}

export function useWorkshopAiChatController({
  enabled = true,
  activeView,
  openRecord,
  showDebugTools = true,
}: WorkshopAiChatOptions) {
  const availability = useQuery(api.ai.availability, enabled ? {} : "skip");
  const askWorkshop = useAction(api.ai.askWorkshop);
  const createPartRequest = useMutation(api.partRequests.create);
  const reportIncident = useAction(api.incidents.report);
  const confirmPurchaseOrder = useMutation(api.ai.confirmProposedPurchaseOrder);

  const [open, setOpen] = useState(false);
  const [panelWidth, setPanelWidth] = useState(DEFAULT_PANEL_WIDTH);
  const [debugMode, setDebugMode] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmingActionId, setConfirmingActionId] = useState<string | null>(
    null,
  );
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [entries, setEntries] = useState<ChatEntry[]>(loadSavedEntries);
  const nextIdRef = useRef(entries.length);
  const activeRequestRef = useRef(0);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const chatEnabled =
    enabled &&
    Boolean(availability?.available) &&
    (availability?.tasks?.workshopChat ?? true);
  const effectiveOpen = chatEnabled && open;

  const suggestions = useMemo(
    () =>
      buildRoleChatSuggestions({
        capabilities: availability?.capabilities ?? {
          equipment: false,
          incidents: false,
          requests: false,
          purchasing: false,
          parts: false,
          manuals: false,
        },
        canViewMailbox: availability?.canViewMailbox,
        requestsOwnOnly: availability?.requestsOwnOnly,
        activeView,
      }),
    [
      availability?.capabilities,
      availability?.canViewMailbox,
      availability?.requestsOwnOnly,
      activeView,
    ],
  );

  useEffect(() => {
    if (!effectiveOpen) return;
    const focusTimer = window.setTimeout(() => {
      document.getElementById("workshop-ai-input")?.focus();
    }, 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector('[role="dialog"]')) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [effectiveOpen]);

  useEffect(() => {
    if (!effectiveOpen) return;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop =
        scrollContainerRef.current.scrollHeight;
    }
    if (typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({
        behavior: "smooth",
        block: "end",
      });
    }
  }, [entries, loading, effectiveOpen]);

  const startResize = (startEvent: ReactMouseEvent<HTMLDivElement>) => {
    startEvent.preventDefault();
    const onMove = (moveEvent: MouseEvent) => {
      const next = clampPanelWidth(window.innerWidth - moveEvent.clientX);
      setPanelWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const insertChatVariable = (key: string) => {
    const token = `{{${key}}}`;
    setQuestion((prev) =>
      prev === "" || prev.endsWith(" ") || prev.endsWith("\n")
        ? `${prev}${token}`
        : `${prev} ${token}`,
    );
  };

  const sendQuestion = async (rawText?: string) => {
    const trimmed = (rawText ?? question).trim();
    if (!trimmed || loading) return;

    const history: WorkshopChatTurn[] = entries
      .filter((e) => !e.error)
      .map((e) => ({
        role: e.role,
        content: e.content,
      }));
    nextIdRef.current += 1;
    const userEntry: ChatEntry = {
      id: `u-${nextIdRef.current}`,
      role: "user",
      content: trimmed,
    };

    setEntries((prev) => [...prev, userEntry]);
    setConfirmClear(false);
    if (rawText === undefined) {
      setQuestion("");
    }
    setLoading(true);

    const viewContext = activeView?.trim();
    const requestToken = activeRequestRef.current + 1;
    activeRequestRef.current = requestToken;
    try {
      const result = await askWorkshop({
        question: trimmed,
        history,
        ...(viewContext ? { activeView: viewContext } : {}),
        ...(openRecord ? { openRecord } : {}),
        ...(showDebugTools && debugMode ? { debug: true } : {}),
      });
      if (activeRequestRef.current !== requestToken) return;
      nextIdRef.current += 1;
      const assistantEntry: ChatEntry = {
        id: `a-${nextIdRef.current}`,
        role: "assistant",
        content: result.answer,
        citedReferences: result.citedReferences,
        usedTools: result.usedTools,
        tables: result.tables,
        debugTrace: result.debugTrace,
        ...(result.proposedAction
          ? { proposedAction: result.proposedAction }
          : {}),
      };
      setEntries((prev) => [...prev, assistantEntry]);
    } catch (error) {
      if (activeRequestRef.current !== requestToken) return;
      const msg = getErrorMessage(error);
      toast.error(msg);
      nextIdRef.current += 1;
      setEntries((prev) => [
        ...prev,
        {
          id: `e-${nextIdRef.current}`,
          role: "assistant",
          content: msg,
          error: true,
          retryQuestion: trimmed,
        },
      ]);
    } finally {
      if (activeRequestRef.current === requestToken) {
        setLoading(false);
      }
    }
  };

  const handleCancelRequest = useCallback(() => {
    activeRequestRef.current += 1;
    setLoading(false);
    toast.info("Consulta cancelada.");
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const toSave = entries
        .filter((e) => !e.error)
        .slice(-20)
        .map((e) => ({
          id: e.id,
          role: e.role,
          content: e.content,
          citedReferences: e.citedReferences,
          usedTools: e.usedTools,
          proposedAction: e.proposedAction,
          actionStatus: e.actionStatus,
          feedback: e.feedback,
        }));
      window.localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(toSave));
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }, [entries]);

  const handleConfirmAction = useCallback(
    async (entryId: string, action: AiProposedAction) => {
      setConfirmingActionId(entryId);
      try {
        if (action.kind === "create_part_request") {
          if (!availability?.canCreateRequests) {
            toast.error(
              "Tu rol no tiene permiso para crear peticiones de repuesto.",
            );
            return;
          }
          const linesText = action.lines
            .map(
              (l) =>
                `- ${l.quantity}× ${l.name}${l.code ? ` (${l.code})` : ""}`,
            )
            .join("\n");
          const description = [linesText, action.notes?.trim()]
            .filter(Boolean)
            .join("\n\n");
          await createPartRequest({
            requesterName: availability?.userName || "Técnico",
            equipment: action.equipment,
            priority: action.priority ?? "normal",
            description,
          });
          toast.success("Petición de repuesto creada.");
        } else if (action.kind === "create_incident") {
          const created = await reportIncident({
            reporterName: availability?.userName || "Técnico",
            equipmentKind: action.equipmentKind,
            model: action.model,
            serialNumber: action.serialNumber,
            location: action.location,
            priority: action.priority ?? "medium",
            description: action.description,
            reportedAt: Date.now(),
          });
          toast.success(`Incidencia creada (${created.reference}).`);
        } else if (action.kind === "create_purchase_order") {
          if (!availability?.canManagePurchasing) {
            toast.error(
              "Tu rol no tiene permiso para crear órdenes de compra.",
            );
            return;
          }
          const created = await confirmPurchaseOrder({
            supplier: action.supplier,
            notes: action.notes,
            lines: action.lines,
          });
          toast.success(`Orden de compra creada (${created.reference}).`);
        }
        setEntries((prev) =>
          prev.map((e) =>
            e.id === entryId ? { ...e, actionStatus: "confirmed" } : e,
          ),
        );
      } catch (error) {
        toast.error(getErrorMessage(error));
      } finally {
        setConfirmingActionId(null);
      }
    },
    [availability, confirmPurchaseOrder, createPartRequest, reportIncident],
  );

  const handleDiscardAction = useCallback((entryId: string) => {
    setEntries((prev) =>
      prev.map((e) =>
        e.id === entryId ? { ...e, actionStatus: "discarded" } : e,
      ),
    );
  }, []);

  const handleFeedback = useCallback(
    (entryId: string, vote: "up" | "down") => {
      setEntries((prev) =>
        prev.map((e) =>
          e.id === entryId
            ? { ...e, feedback: e.feedback === vote ? undefined : vote }
            : e,
        ),
      );
    },
    [],
  );

  const toggleOpen = useCallback(() => setOpen((prev) => !prev), []);

  return {
    chatEnabled,
    open: effectiveOpen,
    setOpen,
    toggleOpen,
    panelWidth,
    setPanelWidth,
    debugMode,
    setDebugMode,
    confirmClear,
    setConfirmClear,
    confirmingActionId,
    handleConfirmAction,
    handleDiscardAction,
    handleFeedback,
    handleCancelRequest,
    suggestions,
    question,
    setQuestion,
    loading,
    entries,
    setEntries,
    scrollContainerRef,
    messagesEndRef,
    startResize,
    insertChatVariable,
    sendQuestion,
    showDebugTools,
  };
}
