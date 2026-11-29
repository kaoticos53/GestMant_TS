import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AI_TOOL_MODULE_LABELS,
  ALL_AI_TOOL_MODULES,
  type AiToolModule,
} from "@/lib/ai";
import { ShieldCheck } from "lucide-react";
import { useState, type Dispatch, type SetStateAction } from "react";
import type { useAiSettingsForm } from "../hooks/useAiSettingsForm";

type AiSettingsFormData = ReturnType<typeof useAiSettingsForm>["formData"];

export interface AiGovernanceSectionProps {
  formData: Pick<
    AiSettingsFormData,
    | "tasks"
    | "rateLimitPerHour"
    | "monthlyTokenBudget"
    | "allowedRoles"
    | "enabledModules"
  >;
  roleOptions: Array<{ key: string; label: string }>;
  setFormData: Dispatch<SetStateAction<AiSettingsFormData>>;
}

export function AiGovernanceSection({
  formData,
  roleOptions,
  setFormData,
}: AiGovernanceSectionProps) {
  const [rateLimitInput, setRateLimitInput] = useState<string | null>(null);

  const toggleRole = (roleKey: string, checked: boolean) => {
    setFormData((prev) => {
      const next = checked
        ? [...new Set([...prev.allowedRoles, roleKey])]
        : prev.allowedRoles.filter((r) => r !== roleKey);
      return { ...prev, allowedRoles: next };
    });
  };

  const toggleModule = (mod: AiToolModule, checked: boolean) => {
    setFormData((prev) => {
      const next = checked
        ? [...new Set([...prev.enabledModules, mod])]
        : prev.enabledModules.filter((m) => m !== mod);
      return { ...prev, enabledModules: next };
    });
  };

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div className="flex items-center gap-2 text-sm font-medium">
        <ShieldCheck className="size-4 text-primary" />
        <span>Capacidades, cuota y permisos de acceso</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex items-center gap-2 text-xs">
          <Checkbox
            checked={formData.tasks.labelScanner}
            onCheckedChange={(checked) =>
              setFormData((prev) => ({
                ...prev,
                tasks: { ...prev.tasks, labelScanner: checked === true },
              }))
            }
          />
          Escáner de etiquetas
        </label>
        <label className="flex items-center gap-2 text-xs">
          <Checkbox
            checked={formData.tasks.incidentQa}
            onCheckedChange={(checked) =>
              setFormData((prev) => ({
                ...prev,
                tasks: { ...prev.tasks, incidentQa: checked === true },
              }))
            }
          />
          Asistente de incidencias
        </label>
        <label className="flex items-center gap-2 text-xs">
          <Checkbox
            checked={formData.tasks.workshopChat}
            onCheckedChange={(checked) =>
              setFormData((prev) => ({
                ...prev,
                tasks: { ...prev.tasks, workshopChat: checked === true },
              }))
            }
          />
          Chat global del taller
        </label>
        <label className="flex items-center gap-2 text-xs">
          <Checkbox
            checked={formData.tasks.mailTriage !== false}
            onCheckedChange={(checked) =>
              setFormData((prev) => ({
                ...prev,
                tasks: { ...prev.tasks, mailTriage: checked === true },
              }))
            }
          />
          Autoetiquetado de correo
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ai-rate-limit">
            Límite de consultas por usuario / hora
          </Label>
          <Input
            id="ai-rate-limit"
            type="number"
            inputMode="numeric"
            min={1}
            max={500}
            value={rateLimitInput ?? String(formData.rateLimitPerHour)}
            onChange={(e) => {
              const raw = e.target.value;
              setRateLimitInput(raw);
              const parsed = Number.parseInt(raw, 10);
              if (
                raw.trim() !== "" &&
                Number.isFinite(parsed) &&
                parsed >= 1 &&
                parsed <= 500
              ) {
                setFormData((prev) => ({
                  ...prev,
                  rateLimitPerHour: parsed,
                }));
              }
            }}
            onBlur={() => {
              const raw = rateLimitInput ?? String(formData.rateLimitPerHour);
              const parsed = Number.parseInt(raw, 10);
              const clamped =
                raw.trim() !== "" && Number.isFinite(parsed)
                  ? Math.min(500, Math.max(1, parsed))
                  : 40;
              setFormData((prev) => ({
                ...prev,
                rateLimitPerHour: clamped,
              }));
              setRateLimitInput(null);
            }}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ai-monthly-budget">
            Presupuesto mensual de tokens (0 = sin límite)
          </Label>
          <Input
            id="ai-monthly-budget"
            type="number"
            inputMode="numeric"
            min={0}
            step={10000}
            value={String(formData.monthlyTokenBudget)}
            onChange={(e) => {
              const parsed = Number.parseInt(e.target.value, 10);
              setFormData((prev) => ({
                ...prev,
                monthlyTokenBudget:
                  Number.isFinite(parsed) && parsed >= 0 ? parsed : 0,
              }));
            }}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Roles con acceso a la IA (vacío = todos activos)</Label>
          <div className="flex flex-wrap gap-3 pt-1">
            {roleOptions.map((role) => (
              <label key={role.key} className="flex items-center gap-1.5 text-xs">
                <Checkbox
                  checked={formData.allowedRoles.includes(role.key)}
                  onCheckedChange={(checked) =>
                    toggleRole(role.key, checked === true)
                  }
                />
                {role.label}
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>
          Módulos consultables por las herramientas del asistente (siempre
          filtrados además por el permiso real del usuario)
        </Label>
        <div className="grid gap-2 pt-1 sm:grid-cols-2 lg:grid-cols-3">
          {ALL_AI_TOOL_MODULES.map((mod) => (
            <label
              key={mod}
              className="flex items-center gap-2 text-xs text-muted-foreground"
            >
              <Checkbox
                checked={formData.enabledModules.includes(mod)}
                onCheckedChange={(checked) =>
                  toggleModule(mod, checked === true)
                }
              />
              {AI_TOOL_MODULE_LABELS[mod]}
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
