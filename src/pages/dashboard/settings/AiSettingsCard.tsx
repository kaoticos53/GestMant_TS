import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { api } from "@/convex/_generated/api";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useQuery } from "convex/react";
import { CheckCircle2, Loader2, Sparkles, XCircle } from "lucide-react";
import { AiCredentialsSection } from "./ai/components/AiCredentialsSection";
import { AiEmbeddingsSection } from "./ai/components/AiEmbeddingsSection";
import { AiGovernanceSection } from "./ai/components/AiGovernanceSection";
import { useAiSettingsForm } from "./ai/hooks/useAiSettingsForm";

const ROLE_OPTIONS: Array<{ key: string; label: string }> = [
  { key: "admin", label: "Administrador" },
  { key: "manager", label: "Responsable" },
  { key: "technician", label: "Técnico" },
];

export function AiSettingsCard() {
  const settings = useQuery(api.aiSettings.settings);
  const liveRoles = useQuery(api.permissions.listRoles);
  const {
    formData,
    setFormData,
    dirty,
    saving,
    testing,
    testingEmbedding,
    handleSave,
    handleTest,
    handleTestEmbedding,
  } = useAiSettingsForm(settings);
  useUnsavedChangesGuard(dirty);

  if (settings === undefined) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-primary" />
            Inteligencia artificial (DeepSeek)
          </CardTitle>
          <CardDescription>Cargando configuración de IA...</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const roleOptions =
    Array.isArray(liveRoles) && liveRoles.length > 0
      ? liveRoles.map((r) => ({ key: r.key, label: r.label }))
      : ROLE_OPTIONS;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4 text-primary" />
              Inteligencia artificial (DeepSeek)
            </CardTitle>
            <CardDescription className="mt-1">
              Reconocimiento de etiquetas de equipos, asistente de incidencias y
              chat global del taller solo para miembros autenticados.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="ai-enabled"
              checked={formData.enabled}
              onCheckedChange={(checked) =>
                setFormData((prev) => ({ ...prev, enabled: checked }))
              }
            />
            <Label htmlFor="ai-enabled" className="text-sm font-medium">
              {formData.enabled ? "Activada" : "Desactivada"}
            </Label>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        <AiCredentialsSection
          keySource={settings.keySource}
          keyHint={settings.keyHint}
          hasKey={settings.hasKey}
          formData={formData}
          setFormData={setFormData}
        />

        <AiGovernanceSection
          formData={formData}
          roleOptions={roleOptions}
          setFormData={setFormData}
        />

        <AiEmbeddingsSection
          formData={formData}
          hasEmbeddingKey={Boolean(settings.hasEmbeddingKey)}
          embeddingKeyHint={settings.embeddingKeyHint}
          lastEmbeddingTestAt={settings.lastEmbeddingTestAt}
          lastEmbeddingTestOk={settings.lastEmbeddingTestOk}
          lastEmbeddingTestError={settings.lastEmbeddingTestError}
          testingEmbedding={testingEmbedding}
          disabled={testingEmbedding || saving || testing}
          setFormData={setFormData}
          onTestEmbedding={() => void handleTestEmbedding()}
        />

        {settings.lastTestAt !== null && (
          <div className="flex items-start gap-2 rounded-lg border p-3 text-xs">
            {settings.lastTestOk ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            ) : (
              <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            )}
            <div className="space-y-0.5">
              <p className="font-medium">
                {settings.lastTestOk
                  ? "Última prueba de conexión correcta"
                  : "Última prueba de conexión fallida"}
              </p>
              {settings.lastTestError && (
                <p className="text-destructive">{settings.lastTestError}</p>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          {dirty && (
            <span
              role="status"
              className="mr-auto text-xs font-medium text-amber-700 dark:text-amber-300"
            >
              Hay cambios sin guardar
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={testing || saving}
            onClick={() => void handleTest()}
          >
            {testing && <Loader2 className="mr-2 size-4 animate-spin" />}
            Probar conexión
          </Button>
          <Button
            type="button"
            disabled={saving || testing}
            onClick={() => void handleSave()}
          >
            {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
            Guardar configuración
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
