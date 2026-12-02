import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export interface EquipmentDatesFieldsProps {
  busy: boolean;
  purchaseDate: string;
  warrantyEndDate: string;
  decommissionDate: string;
  intervalDays: string;
  onPurchaseDateChange: (value: string) => void;
  onWarrantyEndDateChange: (value: string) => void;
  onDecommissionDateChange: (value: string) => void;
  onIntervalDaysChange: (value: string) => void;
}

export function EquipmentDatesFields({
  busy,
  purchaseDate,
  warrantyEndDate,
  decommissionDate,
  intervalDays,
  onPurchaseDateChange,
  onWarrantyEndDateChange,
  onDecommissionDateChange,
  onIntervalDaysChange,
}: EquipmentDatesFieldsProps) {
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="eq-purchase">Fecha de alta</Label>
        <Input
          id="eq-purchase"
          type="date"
          value={purchaseDate}
          onChange={(event) => onPurchaseDateChange(event.target.value)}
          disabled={busy}
        />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="eq-warranty">Fin de garantía</Label>
        <Input
          id="eq-warranty"
          type="date"
          value={warrantyEndDate}
          onChange={(event) => onWarrantyEndDateChange(event.target.value)}
          disabled={busy}
        />
      </div>

      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="eq-decommission">Fecha de baja</Label>
        <Input
          id="eq-decommission"
          type="date"
          value={decommissionDate}
          onChange={(event) => onDecommissionDateChange(event.target.value)}
          disabled={busy}
        />
        <p className="text-xs text-muted-foreground">
          Déjala vacía si el equipo sigue en activo.
        </p>
      </div>

      <div className="grid gap-2 sm:col-span-2 rounded-lg border border-border/70 p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <Label htmlFor="eq-preventive-toggle">Revisión preventiva</Label>
            <p className="text-xs text-muted-foreground">
              {intervalDays.trim().length > 0
                ? "Programada periódicamente en días."
                : "Sin revisión preventiva (por defecto)."}
            </p>
          </div>
          <Switch
            id="eq-preventive-toggle"
            checked={intervalDays.trim().length > 0}
            disabled={busy}
            onCheckedChange={(enabled) => {
              onIntervalDaysChange(enabled ? "180" : "");
            }}
          />
        </div>

        {intervalDays.trim().length > 0 ? (
          <div className="flex items-center gap-2 pt-1">
            <Label htmlFor="eq-interval" className="text-xs text-muted-foreground shrink-0">
              Cada
            </Label>
            <Input
              id="eq-interval"
              type="number"
              min={1}
              step={1}
              value={intervalDays}
              onChange={(event) => onIntervalDaysChange(event.target.value)}
              disabled={busy}
              className="w-28"
            />
            <span className="text-xs text-muted-foreground">días</span>
          </div>
        ) : null}
      </div>
    </>
  );
}
