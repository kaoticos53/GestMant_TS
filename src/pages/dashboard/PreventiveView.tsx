import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  PREVENTIVE_STATUS_META,
  WARRANTY_STATUS_META,
  type PreventiveStatus,
} from "@/lib/maintenancePlan";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/lib/workshop";
import { useMutation, useQuery } from "convex/react";
import {
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

export interface PreventiveViewProps {
  canManage: boolean;
}

export function PreventiveView({ canManage }: PreventiveViewProps) {
  const schedule = useQuery(api.maintenance.schedule, {});
  const loans = useQuery(api.equipment.activeLoans, {});
  const createMaintenance = useMutation(api.maintenance.create);
  const returnLoan = useMutation(api.equipment.returnLoan);

  const [tab, setTab] = useState<"preventive" | "loans">("preventive");
  const [filter, setFilter] = useState<"all" | PreventiveStatus | "warranty">(
    "all",
  );
  const [selectedEq, setSelectedEq] = useState<
    NonNullable<typeof schedule>[number] | null
  >(null);
  const [title, setTitle] = useState("Revisión preventiva programada");
  const [technician, setTechnician] = useState("");
  const [notes, setNotes] = useState("");
  const [checklistState, setChecklistState] = useState<
    Array<{ item: string; done: boolean }>
  >([]);
  const [saving, setSaving] = useState(false);
  const [returningId, setReturningId] = useState<Id<"equipment"> | null>(null);

  const counts = useMemo(() => {
    const list = schedule ?? [];
    return {
      overdue: list.filter((i) => i.preventiveStatus === "overdue").length,
      dueSoon: list.filter((i) => i.preventiveStatus === "due_soon").length,
      warrantyExpiring: list.filter(
        (i) => i.warrantyStatus === "expiring_soon",
      ).length,
      loansCount: (loans ?? []).length,
      loansOverdue: (loans ?? []).filter((l) => l.overdue).length,
    };
  }, [loans, schedule]);

  const filteredSchedule = useMemo(() => {
    const list = schedule ?? [];
    if (filter === "all") return list;
    if (filter === "warranty") {
      return list.filter(
        (i) =>
          i.warrantyStatus === "expiring_soon" || i.warrantyStatus === "active",
      );
    }
    return list.filter((i) => i.preventiveStatus === filter);
  }, [filter, schedule]);

  const openPreventiveModal = (
    item: NonNullable<typeof schedule>[number],
  ) => {
    setSelectedEq(item);
    setTitle("Revisión preventiva programada");
    setTechnician("");
    setNotes("");
    setChecklistState(item.checklist.map((c) => ({ item: c, done: false })));
  };

  const handleSavePreventive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEq) return;
    setSaving(true);
    try {
      await createMaintenance({
        equipmentId: selectedEq.equipmentId,
        kind: "preventive",
        title: title.trim() || "Revisión preventiva",
        description: notes.trim() || undefined,
        performedAt: Date.now(),
        technician: technician.trim() || undefined,
        checklistResults:
          checklistState.length > 0 ? checklistState : undefined,
      });
      toast.success("Revisión preventiva registrada.");
      setSelectedEq(null);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleReturnLoan = async (id: Id<"equipment">) => {
    setReturningId(id);
    try {
      await returnLoan({ id });
      toast.success("Devolución de préstamo registrada.");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setReturningId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => {
            setTab("preventive");
            setFilter("overdue");
          }}
        >
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-muted-foreground">
                Preventivos vencidos
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                {schedule ? counts.overdue : "—"}
              </p>
            </div>
            <Wrench className="size-5 text-rose-600" />
          </CardContent>
        </Card>
        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => {
            setTab("preventive");
            setFilter("due_soon");
          }}
        >
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-muted-foreground">Próximos 7 días</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {schedule ? counts.dueSoon : "—"}
              </p>
            </div>
            <CalendarClock className="size-5 text-amber-600" />
          </CardContent>
        </Card>
        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => {
            setTab("preventive");
            setFilter("warranty");
          }}
        >
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-muted-foreground">
                Garantías por vencer
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {schedule ? counts.warrantyExpiring : "—"}
              </p>
            </div>
            <ShieldAlert className="size-5 text-sky-600" />
          </CardContent>
        </Card>
        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => setTab("loans")}
        >
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-muted-foreground">
                Préstamos activos
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {loans ? counts.loansCount : "—"}
                {counts.loansOverdue > 0 && (
                  <span className="ml-1.5 text-xs font-medium text-rose-600">
                    ({counts.loansOverdue} venc.)
                  </span>
                )}
              </p>
            </div>
            <ClipboardCheck className="size-5 text-indigo-600" />
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={tab === "preventive" ? "secondary" : "outline"}
            onClick={() => setTab("preventive")}
          >
            Plan preventivo y garantías
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tab === "loans" ? "secondary" : "outline"}
            onClick={() => setTab("loans")}
          >
            Agenda de préstamos ({counts.loansCount})
          </Button>
        </div>

        {tab === "preventive" && (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", "Todos"],
                ["overdue", "Vencidos"],
                ["due_soon", "Próx. 7d"],
                ["upcoming", "Próx. 30d"],
                ["warranty", "Garantías"],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant={filter === id ? "secondary" : "ghost"}
                className="h-7 text-xs"
                onClick={() => setFilter(id)}
              >
                {label}
              </Button>
            ))}
          </div>
        )}
      </div>

      {tab === "preventive" ? (
        <Card>
          <CardContent className="p-0">
            {schedule === undefined ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Cargando agenda preventiva…
              </p>
            ) : filteredSchedule.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                No hay equipos en esta vista. Configura el intervalo de
                mantenimiento o la fecha de garantía en la ficha del equipo.
              </p>
            ) : (
              <ul className="divide-y">
                {filteredSchedule.map((item) => {
                  const meta = PREVENTIVE_STATUS_META[item.preventiveStatus];
                  const warMeta = WARRANTY_STATUS_META[item.warrantyStatus];
                  return (
                    <li
                      key={item.equipmentId}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {item.code && (
                            <span className="font-mono text-xs text-muted-foreground">
                              {item.code}
                            </span>
                          )}
                          <span className="font-medium">
                            {item.name} · {item.model}
                          </span>
                          <Badge
                            variant="outline"
                            className={cn("text-[11px]", meta.toneClass)}
                          >
                            {meta.label}
                            {item.daysRemaining !== null &&
                              (item.daysRemaining < 0
                                ? ` (${Math.abs(item.daysRemaining)} d)`
                                : ` (${item.daysRemaining} d)`)}
                          </Badge>
                          {item.warrantyStatus !== "none" && (
                            <Badge
                              variant="outline"
                              className={cn("text-[11px]", warMeta.toneClass)}
                            >
                              {warMeta.label}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {[
                            item.location || "Sin ubicación",
                            item.maintenanceIntervalDays
                              ? `Cada ${item.maintenanceIntervalDays} días`
                              : null,
                            item.lastPerformedAt
                              ? `Último: ${new Date(item.lastPerformedAt).toLocaleDateString("es-ES")}`
                              : "Sin preventivos previos",
                            item.warrantyEndDate
                              ? `Fin garantía: ${new Date(item.warrantyEndDate).toLocaleDateString("es-ES")}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>

                      {canManage && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1.5 text-xs"
                          onClick={() => openPreventiveModal(item)}
                        >
                          <CheckCircle2 className="size-3.5" />
                          Registrar preventivo
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            {loans === undefined ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Cargando préstamos activos…
              </p>
            ) : loans.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                No hay equipos prestados actualmente.
              </p>
            ) : (
              <ul className="divide-y">
                {loans.map((loan) => (
                  <li
                    key={loan._id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {loan.code && (
                          <span className="font-mono text-xs text-muted-foreground">
                            {loan.code}
                          </span>
                        )}
                        <span className="font-medium">
                          {loan.name} · {loan.model}
                        </span>
                        <Badge
                          variant={loan.overdue ? "destructive" : "secondary"}
                          className="text-[11px]"
                        >
                          {loan.overdue ? "Devolución vencida" : "En préstamo"}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Prestado a{" "}
                        <span className="font-medium text-foreground">
                          {loan.borrowerName}
                        </span>
                        {loan.loanLocation ? ` (${loan.loanLocation})` : ""}
                        {" · "}Salida:{" "}
                        {new Date(loan.loanedAt).toLocaleDateString("es-ES")}
                        {loan.expectedReturnAt !== null &&
                          ` · Prevista: ${new Date(loan.expectedReturnAt).toLocaleDateString("es-ES")}`}
                      </p>
                    </div>

                    {canManage && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 text-xs"
                        disabled={returningId === loan._id}
                        onClick={() => void handleReturnLoan(loan._id)}
                      >
                        {returningId === loan._id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="size-3.5" />
                        )}
                        Registrar devolución
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog
        open={selectedEq !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedEq(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Registrar mantenimiento preventivo</DialogTitle>
            <DialogDescription>
              {selectedEq
                ? `${selectedEq.code ? `${selectedEq.code} · ` : ""}${selectedEq.name} (${selectedEq.model})`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => void handleSavePreventive(e)}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="prev-title">Resumen *</Label>
              <Input
                id="prev-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prev-tech">Técnico</Label>
              <Input
                id="prev-tech"
                value={technician}
                onChange={(e) => setTechnician(e.target.value)}
                placeholder="Nombre del técnico"
              />
            </div>

            {checklistState.length > 0 && (
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-xs font-semibold">Checklist del modelo</p>
                <div className="space-y-2">
                  {checklistState.map((entry, idx) => (
                    <label
                      key={entry.item}
                      className="flex items-center gap-2 text-xs"
                    >
                      <Checkbox
                        checked={entry.done}
                        onCheckedChange={(checked) => {
                          setChecklistState((prev) =>
                            prev.map((c, i) =>
                              i === idx ? { ...c, done: checked === true } : c,
                            ),
                          );
                        }}
                      />
                      <span>{entry.item}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="prev-notes">Notas técnicas</Label>
              <Textarea
                id="prev-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Observaciones, lecturas, piezas revisadas…"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSelectedEq(null)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
                Guardar preventivo
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
