import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type AiKeySource } from "@/lib/ai";
import { KeyRound } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import type { useAiSettingsForm } from "../hooks/useAiSettingsForm";

type AiSettingsFormData = ReturnType<typeof useAiSettingsForm>["formData"];

const KEY_SOURCE_LABELS: Record<AiKeySource, { label: string; tone: string }> = {
  guardada: {
    label: "Guardada en base de datos (cifrada)",
    tone: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/60",
  },
  entorno: {
    label: "Variable de entorno DEEPSEEK_API_KEY",
    tone: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/30 dark:text-sky-300 dark:border-sky-800/60",
  },
  ninguna: {
    label: "Sin clave configurada",
    tone: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/60",
  },
};

export interface AiCredentialsSectionProps {
  keySource: AiKeySource;
  keyHint?: string | null;
  hasKey: boolean;
  formData: Pick<
    AiSettingsFormData,
    "apiKey" | "clearApiKey" | "baseUrl" | "visionModel" | "chatModel"
  >;
  setFormData: Dispatch<SetStateAction<AiSettingsFormData>>;
}

export function AiCredentialsSection({
  keySource,
  keyHint,
  hasKey,
  formData,
  setFormData,
}: AiCredentialsSectionProps) {
  const sourceMeta = KEY_SOURCE_LABELS[keySource];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3">
        <div className="flex items-center gap-2 text-sm">
          <KeyRound className="size-4 text-muted-foreground" />
          <span className="font-medium">Estado de la API Key:</span>
          {keyHint ? (
            <code className="rounded bg-background px-1.5 py-0.5 font-mono text-xs">
              {keyHint}
            </code>
          ) : (
            <span className="text-muted-foreground">No definida</span>
          )}
        </div>
        <Badge variant="outline" className={sourceMeta.tone}>
          {sourceMeta.label}
        </Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="ai-api-key">
            Nueva API Key de DeepSeek (opcional para mantener la actual)
          </Label>
          <Input
            id="ai-api-key"
            type="password"
            autoComplete="off"
            placeholder={
              hasKey ? "Dejar vacío para conservar la clave actual" : "sk-..."
            }
            value={formData.apiKey}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                apiKey: e.target.value,
                clearApiKey: false,
              }))
            }
          />
          {keySource === "guardada" && (
            <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
              <Checkbox
                checked={formData.clearApiKey}
                onCheckedChange={(checked) =>
                  setFormData((prev) => ({
                    ...prev,
                    clearApiKey: checked === true,
                    apiKey: checked === true ? "" : prev.apiKey,
                  }))
                }
              />
              Eliminar clave guardada en base de datos
            </label>
          )}
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="ai-base-url">URL base compatible OpenAI</Label>
          <Input
            id="ai-base-url"
            type="url"
            value={formData.baseUrl}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, baseUrl: e.target.value }))
            }
            placeholder="https://api.deepseek.com/v1"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ai-vision-model">Modelo de visión / etiquetas</Label>
          <Input
            id="ai-vision-model"
            value={formData.visionModel}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                visionModel: e.target.value,
              }))
            }
            placeholder="deepseek-flash"
          />
          <p className="text-[11px] text-muted-foreground">
            Para leer etiquetas con imagen en DeepSeek usa{" "}
            <code>deepseek-flash</code>.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ai-chat-model">Modelo de chat / historial</Label>
          <Input
            id="ai-chat-model"
            value={formData.chatModel}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, chatModel: e.target.value }))
            }
            placeholder="deepseek-chat"
          />
        </div>
      </div>
    </>
  );
}
