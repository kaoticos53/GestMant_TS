import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/convex/_generated/api";
import {
  AI_VARIABLE_CATALOG,
  buildRoleChatSuggestions,
  type AiProposedAction,
  type WorkshopChatTurn,
} from "@/lib/ai";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/lib/workshop";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  Bug,
  Loader2,
  PanelRightClose,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { AiChatMessagesList, type AiChatEntry } from "./AiChatMessagesList";

type ChatEntry = AiChatEntry;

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

function clampPanelWidth(width: number): number {
  const viewportCap =
    typeof window !== "undefined"
      ? Math.max(MIN_PANEL_WIDTH, window.innerWidth - 32)
      : MAX_PANEL_WIDTH;
  const max = Math.min(MAX_PANEL_WIDTH, viewportCap);
  return Math.min(max, Math.max(MIN_PANEL_WIDTH, Math.round(width)));
}

const CHAT_VARIABLES = AI_VARIABLE_CATALOG.filter(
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

interface WorkshopAiChatContextValue {
  chatEnabled: boolean;
  open: boolean;
  toggleOpen: () => void;
}

const WorkshopAiChatContext = createContext<WorkshopAiChatContextValue | null>(
  null,
);

function useWorkshopAiChatController({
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
  const [confirmingActionId, setConfirmingActionId] = useState<string | null>(null);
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

  const startResize = (startEvent: React.MouseEvent<HTMLDivElement>) => {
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
            toast.error("Tu rol no tiene permiso para crear peticiones de repuesto.");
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
            toast.error("Tu rol no tiene permiso para crear órdenes de compra.");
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

function WorkshopAiChatDrawer({
  controller,
}: {
  controller: ReturnType<typeof useWorkshopAiChatController>;
}) {
  const {
    chatEnabled,
    open,
    setOpen,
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
  } = controller;

  if (!chatEnabled || !open || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <aside
      aria-label="Asistente IA del taller"
      style={{ width: `${panelWidth}px` }}
      className="fixed inset-y-0 right-0 z-50 flex max-w-full flex-col border-l border-border bg-background shadow-2xl"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionar panel de IA"
        tabIndex={0}
        onMouseDown={startResize}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            setPanelWidth((prev) => clampPanelWidth(prev + 24));
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            setPanelWidth((prev) => clampPanelWidth(prev - 24));
          }
        }}
        className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-col-resize transition-colors hover:bg-primary/40 focus-visible:bg-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <div className="flex items-start justify-between gap-2 border-b border-border/70 px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="size-4 shrink-0 text-primary" />
            <span>Asistente IA del taller</span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Equipos, incidencias, repuestos, peticiones y compras.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {showDebugTools && (
            <Button
              type="button"
              variant={debugMode ? "secondary" : "ghost"}
              size="sm"
              aria-label="Modo depuración"
              aria-pressed={debugMode}
              title="Activar/desactivar traza de depuración"
              className={cn(
                "h-8 px-2 text-xs",
                debugMode
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-muted-foreground",
              )}
              onClick={() => setDebugMode((prev) => !prev)}
            >
              <Bug className="mr-1 size-3.5" />
              Traza
            </Button>
          )}
          {entries.length > 0 && (
            <Button
              type="button"
              variant={confirmClear ? "destructive" : "ghost"}
              size="sm"
              className={cn(
                "h-8 px-2 text-xs",
                !confirmClear && "text-muted-foreground",
              )}
              onClick={() => {
                if (!confirmClear) {
                  setConfirmClear(true);
                  return;
                }
                setEntries([]);
                setConfirmClear(false);
              }}
              onBlur={() => setConfirmClear(false)}
            >
              <Trash2 className="mr-1 size-3.5" />
              {confirmClear ? "¿Vaciar?" : "Nuevo chat"}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Plegar panel de IA"
            title="Plegar panel"
            className="size-8 text-muted-foreground"
            onClick={() => setOpen(false)}
          >
            <PanelRightClose className="size-4" />
          </Button>
        </div>
      </div>

      <AiChatMessagesList
        entries={entries}
        loading={loading}
        suggestions={suggestions}
        onSelectSuggestion={(text) => void sendQuestion(text)}
        onRetry={(text) => void sendQuestion(text)}
        onCancel={handleCancelRequest}
        onConfirmAction={(id, action) => void handleConfirmAction(id, action)}
        onDiscardAction={handleDiscardAction}
        onFeedback={handleFeedback}
        confirmingActionId={confirmingActionId}
        scrollContainerRef={scrollContainerRef}
        messagesEndRef={messagesEndRef}
      />

      <div className="space-y-2 border-t border-border/70 bg-background p-3">
        {showDebugTools && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[11px] text-muted-foreground">
              Variables:
            </span>
            {CHAT_VARIABLES.map((item) => (
              <Button
                key={item.key}
                type="button"
                size="sm"
                variant="outline"
                title={item.description}
                className="h-5 px-1.5 font-mono text-[10px]"
                onClick={() => insertChatVariable(item.key)}
              >
                {`{{${item.key}}}`}
              </Button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendQuestion();
          }}
          className="flex items-end gap-2"
        >
          <Textarea
            id="workshop-ai-input"
            aria-label="Consulta para el asistente de IA"
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendQuestion();
              }
            }}
            placeholder="Pregunta sobre equipos, stock, incidencias, peticiones u órdenes..."
            disabled={loading}
            className="min-h-[56px] resize-none"
          />
          <Button
            type="submit"
            size="icon"
            aria-label="Enviar consulta"
            disabled={loading || !question.trim()}
            className="size-10 shrink-0"
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
          </Button>
        </form>
      </div>
    </aside>,
    document.body,
  );
}

/**
 * Monta un único panel lateral compartido de IA para todo el panel de taller,
 * evitando perder el historial al cambiar entre vista móvil/escritorio/plegado.
 */
export function WorkshopAiChatProvider({
  enabled = true,
  activeView,
  openRecord,
  showDebugTools = false,
  children,
}: WorkshopAiChatOptions & { children: ReactNode }) {
  const controller = useWorkshopAiChatController({
    enabled,
    activeView,
    openRecord,
    showDebugTools,
  });

  const value = useMemo<WorkshopAiChatContextValue>(
    () => ({
      chatEnabled: controller.chatEnabled,
      open: controller.open,
      toggleOpen: controller.toggleOpen,
    }),
    [controller.chatEnabled, controller.open, controller.toggleOpen],
  );

  return (
    <WorkshopAiChatContext.Provider value={value}>
      {children}
      <WorkshopAiChatDrawer controller={controller} />
    </WorkshopAiChatContext.Provider>
  );
}

function AiTriggerButton({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <Button
      type="button"
      variant={open ? "secondary" : "ghost"}
      size="icon"
      aria-label="Asistente IA del taller"
      aria-expanded={open}
      title={open ? "Plegar asistente IA" : "Abrir asistente IA del taller"}
      className={cn(
        "size-8 shrink-0",
        open ? "text-primary" : "text-muted-foreground hover:text-primary",
      )}
      onClick={onToggle}
    >
      <Sparkles className="size-4" />
    </Button>
  );
}

function StandaloneWorkshopAiChatButton(props: WorkshopAiChatOptions) {
  const controller = useWorkshopAiChatController(props);
  if (!controller.chatEnabled) {
    return null;
  }
  return (
    <>
      <AiTriggerButton open={controller.open} onToggle={controller.toggleOpen} />
      <WorkshopAiChatDrawer controller={controller} />
    </>
  );
}

export function WorkshopAiChatButton(props: WorkshopAiChatOptions = {}) {
  const shared = useContext(WorkshopAiChatContext);
  if (shared) {
    if (!shared.chatEnabled) return null;
    return <AiTriggerButton open={shared.open} onToggle={shared.toggleOpen} />;
  }
  return <StandaloneWorkshopAiChatButton {...props} />;
}
