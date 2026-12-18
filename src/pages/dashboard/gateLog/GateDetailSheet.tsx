import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { api } from "@/convex/_generated/api";
import {
  GATE_CATEGORY_META,
  GATE_DIRECTION_META,
  GATE_STATUS_META,
  canTransitionGateLog,
  gateLogDaysElapsed,
  isGateLogOverdue,
} from "@/lib/gateLog";
import { getErrorMessage } from "@/lib/workshop";
import { useMutation } from "convex/react";
import {
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  PackageCheck,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { GateLogRow } from "./types";

interface GateDetailSheetProps {
  entry: GateLogRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
  isAdmin: boolean;
}

export function GateDetailSheet({
  entry,
  open,
  onOpenChange,
  canManage,
  isAdmin,
}: GateDetailSheetProps) {
  const transitionStatus = useMutation(api.gateLog.transitionStatus);
  const dispatchTransit = useMutation(api.gateLog.dispatchTransit);
  const removeEntry = useMutation(api.gateLog.removeEntry);

  const [busy, setBusy] = useState(false);
  const [dispatchMode, setDispatchMode] = useState(false);
  const [dispatchDest, setDispatchDest] = useState("");
  const [dispatchCarrier, setDispatchCarrier] = useState("");
  const [dispatchTracking, setDispatchTracking] = useState("");
  const [dispatchRecipient, setDispatchRecipient] = useState("");

  const handleTransition = async (
    nextStatus: "received" | "delivered" | "returned" | "pending_dispatch",
  ) => {
    if (!entry) return;
    setBusy(true);
    try {
      await transitionStatus({ id: entry._id, nextStatus });
      toast.success(
        `Estado actualizado a «${GATE_STATUS_META[nextStatus].label}».`,
      );
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entry) return;
    setBusy(true);
    try {
      await dispatchTransit({
        id: entry._id,
        destination: dispatchDest || entry.destination || "",
        carrier: dispatchCarrier || undefined,
        trackingNumber: dispatchTracking || undefined,
        recipientName: dispatchRecipient || undefined,
      });
      toast.success("Salida registrada y vinculada al tránsito.");
      setDispatchMode(false);
      setDispatchDest("");
      setDispatchCarrier("");
      setDispatchTracking("");
      setDispatchRecipient("");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!entry) return;
    setBusy(true);
    try {
      await removeEntry({ id: entry._id });
      toast.success("Registro eliminado.");
      onOpenChange(false);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const overdue = entry ? isGateLogOverdue(entry) : false;

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setDispatchMode(false);
        onOpenChange(next);
      }}
    >
      <SheetContent className="flex w-full flex-col overflow-y-auto sm:max-w-lg">
        {entry && (
          <>
            <SheetHeader>
              <div className="flex flex-wrap items-center gap-2 pr-8">
                <span className="font-mono text-xs text-muted-foreground">
                  {entry.reference}
                </span>
                <Badge
                  variant="outline"
                  className={GATE_DIRECTION_META[entry.direction].toneClass}
                >
                  {GATE_DIRECTION_META[entry.direction].label}
                </Badge>
                <Badge variant="secondary">
                  {GATE_CATEGORY_META[entry.category].label}
                </Badge>
                <Badge
                  variant="outline"
                  className={GATE_STATUS_META[entry.status].toneClass}
                >
                  {GATE_STATUS_META[entry.status].label}
                </Badge>
                {overdue && <Badge variant="destructive">Vencido</Badge>}
              </div>
              <SheetTitle className="text-left">{entry.title}</SheetTitle>
              <SheetDescription className="text-left">
                Registrado por {entry.actorName} el{" "}
                {new Date(entry.createdAt).toLocaleString("es-ES")}
                {entry.status === "pending_dispatch" &&
                  ` · ${gateLogDaysElapsed(entry.createdAt)} día(s) en tránsito`}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-4 px-4 py-2 sm:px-6">
              <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-3 text-xs">
                {entry.carrier && (
                  <div>
                    <dt className="text-muted-foreground">Transportista</dt>
                    <dd className="font-medium">{entry.carrier}</dd>
                  </div>
                )}
                {entry.trackingNumber && (
                  <div>
                    <dt className="text-muted-foreground">Tracking / Albarán</dt>
                    <dd className="font-mono font-medium">
                      {entry.trackingNumber}
                    </dd>
                  </div>
                )}
                {entry.packagesCount !== undefined && (
                  <div>
                    <dt className="text-muted-foreground">Bultos</dt>
                    <dd className="font-medium">{entry.packagesCount}</dd>
                  </div>
                )}
                {entry.quantity !== undefined && (
                  <div>
                    <dt className="text-muted-foreground">Cantidad</dt>
                    <dd className="font-medium">
                      {entry.quantity}
                      {entry.unit ? ` ${entry.unit}` : ""}
                    </dd>
                  </div>
                )}
                {entry.origin && (
                  <div>
                    <dt className="text-muted-foreground">Origen</dt>
                    <dd className="font-medium">{entry.origin}</dd>
                  </div>
                )}
                {entry.destination && (
                  <div>
                    <dt className="text-muted-foreground">Destino</dt>
                    <dd className="font-medium">{entry.destination}</dd>
                  </div>
                )}
                {entry.storageLocation && (
                  <div>
                    <dt className="text-muted-foreground">Ubicación taller</dt>
                    <dd className="font-medium">{entry.storageLocation}</dd>
                  </div>
                )}
                {entry.recipientName && (
                  <div>
                    <dt className="text-muted-foreground">Destinatario</dt>
                    <dd className="font-medium">{entry.recipientName}</dd>
                  </div>
                )}
                {entry.expectedAt !== undefined && (
                  <div>
                    <dt className="text-muted-foreground">Fecha prevista</dt>
                    <dd className="font-medium">
                      {new Date(entry.expectedAt).toLocaleDateString("es-ES")}
                    </dd>
                  </div>
                )}
              </dl>

              {entry.notes && (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    Observaciones
                  </p>
                  <p className="whitespace-pre-wrap rounded-lg border p-3 text-xs">
                    {entry.notes}
                  </p>
                </div>
              )}

              {entry.photoUrl && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Foto de etiqueta / albarán
                  </p>
                  <a
                    href={entry.photoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="block overflow-hidden rounded-lg border"
                  >
                    <img
                      src={entry.photoUrl}
                      alt={`Comprobante de ${entry.reference}`}
                      className="max-h-64 w-full object-contain bg-muted/20"
                    />
                  </a>
                </div>
              )}

              {canManage && dispatchMode && (
                <form
                  onSubmit={(e) => void handleDispatch(e)}
                  className="space-y-3 rounded-lg border bg-muted/20 p-3"
                >
                  <p className="text-xs font-semibold">
                    Registrar salida / reenvío
                  </p>
                  <div className="space-y-1">
                    <Label htmlFor="dispatch-dest" className="text-xs">
                      Destino *
                    </Label>
                    <Input
                      id="dispatch-dest"
                      className="h-8 text-xs"
                      value={dispatchDest || entry.destination || ""}
                      onChange={(e) => setDispatchDest(e.target.value)}
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="dispatch-carrier" className="text-xs">
                        Transportista
                      </Label>
                      <Input
                        id="dispatch-carrier"
                        className="h-8 text-xs"
                        value={dispatchCarrier}
                        onChange={(e) => setDispatchCarrier(e.target.value)}
                        placeholder="SEUR, propio…"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="dispatch-track" className="text-xs">
                        Tracking
                      </Label>
                      <Input
                        id="dispatch-track"
                        className="h-8 text-xs"
                        value={dispatchTracking}
                        onChange={(e) => setDispatchTracking(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="dispatch-rec" className="text-xs">
                      Quién recoge / destinatario
                    </Label>
                    <Input
                      id="dispatch-rec"
                      className="h-8 text-xs"
                      value={dispatchRecipient}
                      onChange={(e) => setDispatchRecipient(e.target.value)}
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setDispatchMode(false)}
                    >
                      Cancelar
                    </Button>
                    <Button type="submit" size="sm" disabled={busy}>
                      {busy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                      Confirmar salida
                    </Button>
                  </div>
                </form>
              )}
            </div>

            <SheetFooter className="flex-row flex-wrap justify-between gap-2 border-t px-4 py-3 sm:px-6">
              <div className="flex flex-wrap gap-2">
                {canManage &&
                  canTransitionGateLog(entry.status, "received") && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleTransition("received")}
                    >
                      <PackageCheck className="mr-1.5 size-3.5" />
                      Marcar recibido
                    </Button>
                  )}
                {canManage &&
                  canTransitionGateLog(entry.status, "delivered") && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleTransition("delivered")}
                    >
                      <CheckCircle2 className="mr-1.5 size-3.5" />
                      Entregar a destinatario
                    </Button>
                  )}
                {canManage &&
                  canTransitionGateLog(entry.status, "dispatched") &&
                  !dispatchMode && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        setDispatchDest(entry.destination ?? "");
                        setDispatchMode(true);
                      }}
                    >
                      <ArrowUpRight className="mr-1.5 size-3.5" />
                      Registrar salida / reenvío
                    </Button>
                  )}
                {canManage &&
                  canTransitionGateLog(entry.status, "returned") && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void handleTransition("returned")}
                    >
                      <RotateCcw className="mr-1.5 size-3.5" />
                      Devuelto
                    </Button>
                  )}
              </div>

              {canManage && (!entry.sourceTable || isAdmin) && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  disabled={busy}
                  onClick={() => void handleDelete()}
                >
                  <Trash2 className="mr-1.5 size-3.5" />
                  Eliminar
                </Button>
              )}
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
