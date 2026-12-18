import { Button } from "@/components/ui/button";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { compressImageFile } from "@/lib/imageCompress";
import {
  GATE_CATEGORY_META,
  type GateCategory,
  type GateDirection,
} from "@/lib/gateLog";
import { uploadToStorage } from "@/lib/upload";
import { getErrorMessage } from "@/lib/workshop";
import { useAction, useMutation } from "convex/react";
import { Loader2, Sparkles, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import type { GateLogUserOption } from "./types";

interface GateEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialDirection?: GateDirection;
  users: GateLogUserOption[];
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  });
}

export function GateEntryDialog({
  open,
  onOpenChange,
  initialDirection = "in",
  users,
}: GateEntryDialogProps) {
  const createEntry = useMutation(api.gateLog.createEntry);
  const generateUploadUrl = useMutation(api.gateLog.generateUploadUrl);
  const extractParcelLabel = useAction(api.ai.extractParcelLabel);

  const [direction, setDirection] = useState<GateDirection>(initialDirection);
  const [category, setCategory] = useState<GateCategory>("parcel");
  const [provisional, setProvisional] = useState(false);
  const [expected, setExpected] = useState(false);
  const [title, setTitle] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("");
  const [carrier, setCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [packagesCount, setPackagesCount] = useState("1");
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [storageLocation, setStorageLocation] = useState("");
  const [recipientUserId, setRecipientUserId] = useState<string>("none");
  const [recipientName, setRecipientName] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [notes, setNotes] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const reset = () => {
    setDirection(initialDirection);
    setCategory("parcel");
    setProvisional(false);
    setExpected(false);
    setTitle("");
    setQuantity("");
    setUnit("");
    setCarrier("");
    setTrackingNumber("");
    setPackagesCount("1");
    setOrigin("");
    setDestination("");
    setStorageLocation("");
    setRecipientUserId("none");
    setRecipientName("");
    setExpectedDate("");
    setNotes("");
    setPhotoFile(null);
  };

  const handleFileSelected = async (
    file: File | null,
    runAiScan: boolean,
  ) => {
    if (!file) return;
    setPhotoFile(file);
    if (!runAiScan) return;

    setScanning(true);
    try {
      const compressed = await compressImageFile(file);
      const dataUrl = await fileToDataUrl(compressed);
      const extracted = await extractParcelLabel({ imageDataUrl: dataUrl });
      if (extracted.carrier) setCarrier(extracted.carrier);
      if (extracted.trackingNumber) setTrackingNumber(extracted.trackingNumber);
      if (extracted.sender) setOrigin(extracted.sender);
      if (extracted.recipient) setRecipientName(extracted.recipient);
      if (extracted.packagesCount) {
        setPackagesCount(String(extracted.packagesCount));
      }
      if (!title.trim() && (extracted.carrier || extracted.sender)) {
        setTitle(
          `Paquete ${extracted.carrier ?? ""} ${extracted.sender ? `de ${extracted.sender}` : ""}`.trim(),
        );
      }
      if (extracted.notes && !notes.trim()) setNotes(extracted.notes);
      toast.success("Etiqueta leída con IA. Revisa los datos antes de guardar.");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setScanning(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Indica una descripción del paquete, equipo o material.");
      return;
    }

    setSubmitting(true);
    try {
      let photoStorageId: Id<"_storage"> | undefined;
      if (photoFile) {
        const compressed = await compressImageFile(photoFile);
        const uploadUrl = await generateUploadUrl({});
        photoStorageId = await uploadToStorage(uploadUrl, compressed);
      }

      const parsedQty = Number(quantity);
      const parsedPackages = Number(packagesCount);
      const parsedExpectedAt = expectedDate
        ? new Date(`${expectedDate}T18:00:00`).getTime()
        : undefined;

      await createEntry({
        direction,
        category,
        provisional: direction === "in" ? provisional : false,
        expected: direction === "in" ? expected : false,
        title: title.trim(),
        quantity:
          quantity.trim() !== "" && Number.isFinite(parsedQty)
            ? parsedQty
            : undefined,
        unit: unit.trim() || undefined,
        carrier: carrier.trim() || undefined,
        trackingNumber: trackingNumber.trim() || undefined,
        packagesCount:
          packagesCount.trim() !== "" &&
          Number.isFinite(parsedPackages) &&
          parsedPackages > 0
            ? Math.round(parsedPackages)
            : undefined,
        origin: origin.trim() || undefined,
        destination: destination.trim() || undefined,
        storageLocation: storageLocation.trim() || undefined,
        recipientUserId:
          recipientUserId !== "none"
            ? (recipientUserId as Id<"users">)
            : undefined,
        recipientName: recipientName.trim() || undefined,
        expectedAt: parsedExpectedAt,
        photoStorageId,
        notes: notes.trim() || undefined,
      });

      toast.success("Movimiento registrado en Entradas y Salidas.");
      reset();
      onOpenChange(false);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Registrar entrada o salida</DialogTitle>
          <DialogDescription>
            Anota paquetería, material general o entradas provisionales a la
            espera de envío a otro destino.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/25 p-3">
            <div className="text-xs text-muted-foreground">
              <p className="font-medium text-foreground">
                Foto de etiqueta / albarán (opcional)
              </p>
              <p>
                {photoFile
                  ? `Adjunta: ${photoFile.name}`
                  : "Adjunta una foto o escanéala con la IA para autocompletar."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  const scanMode =
                    fileInputRef.current?.dataset.scan === "true";
                  void handleFileSelected(file, scanMode);
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                disabled={scanning || submitting}
                onClick={() => {
                  if (fileInputRef.current) {
                    fileInputRef.current.dataset.scan = "false";
                    fileInputRef.current.click();
                  }
                }}
              >
                <Upload className="size-3.5" />
                Adjuntar foto
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="gap-1.5"
                disabled={scanning || submitting}
                onClick={() => {
                  if (fileInputRef.current) {
                    fileInputRef.current.dataset.scan = "true";
                    fileInputRef.current.click();
                  }
                }}
              >
                {scanning ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Sparkles className="size-3.5" />
                )}
                {scanning ? "Leyendo..." : "Escanear etiqueta IA"}
              </Button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Tipo de movimiento</Label>
              <Select
                value={direction}
                onValueChange={(v) => setDirection(v as GateDirection)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="in">Entrada al taller</SelectItem>
                  <SelectItem value="out">Salida del taller</SelectItem>
                  <SelectItem value="internal">Traslado interno</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Categoría</Label>
              <Select
                value={category}
                onValueChange={(v) => setCategory(v as GateCategory)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(
                    ["parcel", "material", "equipment", "part", "other"] as const
                  ).map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {GATE_CATEGORY_META[cat].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {direction === "in" && (
            <div className="flex flex-wrap gap-4 rounded-lg border border-dashed p-3 text-xs">
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={provisional}
                  onCheckedChange={(checked) => {
                    const next = checked === true;
                    setProvisional(next);
                    if (next) setExpected(false);
                  }}
                />
                <span>
                  Entrada provisional (en tránsito, a la espera de envío a otra
                  parte)
                </span>
              </label>
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={expected}
                  onCheckedChange={(checked) => {
                    const next = checked === true;
                    setExpected(next);
                    if (next) setProvisional(false);
                  }}
                />
                <span>Preaviso (aún no ha llegado, se espera recibir)</span>
              </label>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="gate-title">Descripción *</Label>
            <Input
              id="gate-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Paquete SEUR filtros hidráulicos / Trípode para enviar a Plató 2"
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="gate-carrier">Transportista</Label>
              <Input
                id="gate-carrier"
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
                placeholder="SEUR, DHL, MRW…"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gate-tracking">Tracking / Albarán</Label>
              <Input
                id="gate-tracking"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="Nº seguimiento"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="gate-bultos">Bultos</Label>
                <Input
                  id="gate-bultos"
                  type="number"
                  min={1}
                  value={packagesCount}
                  onChange={(e) => setPackagesCount(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="gate-qty">Uds.</Label>
                <Input
                  id="gate-qty"
                  type="number"
                  min={0}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="Opcional"
                />
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="gate-origin">Origen / Remitente</Label>
              <Input
                id="gate-origin"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="Proveedor, persona o empresa"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gate-destination">
                {provisional ? "Destino previsto de envío" : "Destino"}
              </Label>
              <Input
                id="gate-destination"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder={
                  provisional
                    ? "Ej. Delegación Madrid, Plató 2…"
                    : "Taller, almacén, cliente…"
                }
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Destinatario interno (notificar)</Label>
              <Select
                value={recipientUserId}
                onValueChange={setRecipientUserId}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar usuario" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin usuario específico</SelectItem>
                  {users.map((u) => (
                    <SelectItem key={u._id} value={u._id}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gate-recipient-name">
                Nombre destinatario / recoge
              </Label>
              <Input
                id="gate-recipient-name"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Si es externo o libre"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gate-storage">Ubicación en taller</Label>
              <Input
                id="gate-storage"
                value={storageLocation}
                onChange={(e) => setStorageLocation(e.target.value)}
                placeholder="Recepción, zona tránsito…"
              />
            </div>
          </div>

          {(provisional || expected) && (
            <div className="space-y-1.5 sm:max-w-xs">
              <Label htmlFor="gate-expected-date">
                {provisional
                  ? "Fecha prevista de envío / salida"
                  : "Fecha prevista de llegada"}
              </Label>
              <Input
                id="gate-expected-date"
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="gate-notes">Observaciones</Label>
            <Textarea
              id="gate-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Estado del embalaje, instrucciones de entrega…"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={submitting || scanning}>
              {submitting && <Loader2 className="mr-2 size-4 animate-spin" />}
              Guardar registro
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
