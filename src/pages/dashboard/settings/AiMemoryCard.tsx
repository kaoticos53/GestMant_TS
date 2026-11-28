import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Brain, Database, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DestructiveConfirmDialog } from "@/components/ui/destructive-confirm-dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/convex/_generated/api";
import { isActiveJobStatus } from "@/lib/backgroundJobs";
import { getErrorMessage } from "@/lib/workshop";

/**
 * Gestión de la memoria unificada de la IA (índice RAG compacto + hechos de largo plazo).
 */
export function AiMemoryCard() {
  const stats = useQuery(api.aiMemory.memoryStats, {});
  const facts = useQuery(api.aiMemory.listFacts, {});
  const jobsRaw = useQuery(api.backgroundJobs.listMine, {});
  const jobs = Array.isArray(jobsRaw) ? jobsRaw : [];
  const usage = useQuery(api.ai.usageSummary, {});
  const rebuildWorkshop = useMutation(api.aiMemory.startRebuildWorkshopIndex);
  const vectorizePending = useMutation(api.aiMemory.startVectorizePending);
  const saveFact = useMutation(api.aiMemory.saveFact);
  const deleteFact = useMutation(api.aiMemory.deleteFact);
  const setMailboxExcluded = useMutation(api.aiMemory.setMyMailboxAiExcluded);
  const availability = useQuery(api.ai.availability, {});

  const [startingWorkshop, setStartingWorkshop] = useState(false);
  const [startingVectors, setStartingVectors] = useState(false);
  const [title, setTitle] = useState("");
  const [factText, setFactText] = useState("");
  const [savingFact, setSavingFact] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: NonNullable<typeof facts>[number]["_id"];
    title: string;
  } | null>(null);
  const [deletingFact, setDeletingFact] = useState(false);

  const rebuilding =
    startingWorkshop ||
    jobs.some((j) => j.type === "ai_memory_workshop" && isActiveJobStatus(j.status));
  const vectorizing =
    startingVectors ||
    jobs.some((j) => j.type === "ai_memory_vectors" && isActiveJobStatus(j.status));

  const handleRebuild = async () => {
    setStartingWorkshop(true);
    try {
      const res = await rebuildWorkshop({});
      toast.info(
        res.reused
          ? "Ya hay una indexación del taller en curso."
          : "Indexación de memoria IA iniciada en segundo plano.",
      );
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setStartingWorkshop(false);
    }
  };

  const handleVectorize = async () => {
    setStartingVectors(true);
    try {
      const res = await vectorizePending({});
      toast.info(
        res.reused
          ? "Ya hay una vectorización en curso."
          : "Vectorización semántica iniciada en segundo plano.",
      );
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setStartingVectors(false);
    }
  };

  const handleAddFact = async () => {
    if (!title.trim() || !factText.trim()) {
      toast.error("Completa el título y el detalle del hecho.");
      return;
    }
    setSavingFact(true);
    try {
      await saveFact({
        title: title.trim(),
        fact: factText.trim(),
        module: "general",
        active: true,
      });
      setTitle("");
      setFactText("");
      toast.success("Hecho guardado en la memoria de la IA.");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSavingFact(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Brain className="size-4 text-primary" />
            Memoria unificada de la IA
          </CardTitle>
          <CardDescription>
            Índice compacto de incidencias, equipos, repuestos y manuales para
            búsquedas rápidas con menor consumo de tokens.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={rebuilding}
            onClick={() => void handleRebuild()}
          >
            <RefreshCw
              className={`size-3.5 ${rebuilding ? "animate-spin" : ""}`}
            />
            {rebuilding ? "Indexando..." : "Indexar todo el taller"}
          </Button>
          {stats && stats.totalChunks > stats.embeddedChunks && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={vectorizing || rebuilding}
              onClick={() => void handleVectorize()}
            >
              <RefreshCw
                className={`size-3.5 ${vectorizing ? "animate-spin" : ""}`}
              />
              {vectorizing
                ? "Vectorizando..."
                : `Vectorizar pendientes (${stats.totalChunks - stats.embeddedChunks})`}
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border bg-muted/20 p-3">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Database className="size-3.5" />
              Fragmentos del taller
            </span>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {stats ? stats.workshopChunks : "—"}
            </p>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <span className="text-xs text-muted-foreground">
              Fragmentos de correo
            </span>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {stats ? stats.mailboxChunks : "—"}
            </p>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <span className="text-xs text-muted-foreground">
              Vectorizados (embeddings)
            </span>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {stats ? `${stats.embeddedChunks} / ${stats.totalChunks}` : "—"}
            </p>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <span className="text-xs text-muted-foreground">
              Hechos aprendidos activos
            </span>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {stats ? stats.factsCount : "—"}
            </p>
          </div>
        </div>

        <div className="space-y-3 rounded-lg border border-border/70 p-3.5">
          <div>
            <h3 className="text-sm font-medium">
              Hechos de largo plazo del taller
            </h3>
            <p className="text-xs text-muted-foreground">
              Conocimiento operativo permanente que la IA prioriza al responder
              (p. ej. particularidades de equipos o proveedores).
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
            <div className="grid gap-1">
              <Label htmlFor="ai-fact-title" className="text-xs">
                Título breve
              </Label>
              <Input
                id="ai-fact-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Proveedor HidraMax"
                className="h-8 text-xs"
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="ai-fact-text" className="text-xs">
                Detalle del hecho
              </Label>
              <Input
                id="ai-fact-text"
                value={factText}
                onChange={(e) => setFactText(e.target.value)}
                placeholder="Ej. Los filtros HF tardan 5 días hábiles."
                className="h-8 text-xs"
              />
            </div>
            <div className="flex items-end">
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1 text-xs"
                disabled={savingFact}
                onClick={() => void handleAddFact()}
              >
                <Plus className="size-3.5" />
                Añadir
              </Button>
            </div>
          </div>

          {facts && facts.length > 0 && (
            <ul className="divide-y rounded-md border">
              {facts.map((fact) => (
                <li
                  key={fact._id}
                  className="flex items-start justify-between gap-3 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold">{fact.title}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {fact.module}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-muted-foreground">{fact.fact}</p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                    aria-label={`Eliminar hecho ${fact.title}`}
                    onClick={() =>
                      setDeleteTarget({ id: fact._id, title: fact.title })
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {usage && typeof usage.totalTokens === "number" && (
            <div className="space-y-2 border-t pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium">
                  Consumo IA (últimos 30 días)
                </p>
                <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                  <span>{usage.totalCalls} llamadas</span>
                  <span>·</span>
                  <span>{usage.totalTokens.toLocaleString("es-ES")} tokens</span>
                  {usage.errorCalls > 0 && (
                    <>
                      <span>·</span>
                      <span className="text-destructive">
                        {usage.errorCalls} errores
                      </span>
                    </>
                  )}
                </div>
              </div>
              {usage.byTask?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {usage.byTask.map((item) => (
                    <Badge
                      key={item.task}
                      variant="secondary"
                      className="text-[11px] font-normal"
                    >
                      {item.task}: {item.calls} ({item.totalTokens.toLocaleString("es-ES")} tok)
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="rounded-md border bg-muted/20 p-3 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="font-medium text-foreground">
                  Privacidad e IA
                </p>
                <p>
                  Solo se envían a DeepSeek los fragmentos necesarios para
                  responder a cada consulta.
                </p>
              </div>
              {availability?.canViewMailbox && (
                <Button
                  type="button"
                  size="sm"
                  variant={availability.aiMailboxExcluded ? "secondary" : "outline"}
                  className="h-7 text-xs"
                  onClick={async () => {
                    try {
                      const next = !availability.aiMailboxExcluded;
                      await setMailboxExcluded({ excluded: next });
                      toast.success(
                        next
                          ? "Tu buzón ha quedado excluido de la IA."
                          : "Tu buzón vuelve a estar disponible para tu asistente IA.",
                      );
                    } catch (err) {
                      toast.error(getErrorMessage(err));
                    }
                  }}
                >
                  {availability.aiMailboxExcluded
                    ? "Incluir mi buzón en IA"
                    : "Excluir mi buzón de IA"}
                </Button>
              )}
            </div>
          </div>

          {deleteTarget && (
            <DestructiveConfirmDialog
              onClose={() => setDeleteTarget(null)}
              busy={deletingFact}
              title={`¿Borrar el hecho «${deleteTarget.title}»?`}
              description="La IA dejará de recordar este conocimiento permanente. Esta acción no se puede deshacer."
              confirmLabel="Borrar hecho"
              onConfirm={async () => {
                setDeletingFact(true);
                try {
                  await deleteFact({ id: deleteTarget.id });
                  setDeleteTarget(null);
                  toast.success("Hecho eliminado de la memoria IA.");
                } catch (err) {
                  toast.error(getErrorMessage(err));
                } finally {
                  setDeletingFact(false);
                }
              }}
            />
          )}
        </div>
      </CardContent>
    </Card>
  );
}
