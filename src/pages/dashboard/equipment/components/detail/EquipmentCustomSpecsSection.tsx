import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { FileSpreadsheet, Maximize2, Minimize2, Pencil, Save, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import {
  buildInitialFormValues,
  validateDynamicForm,
  type FormValidationErrors,
  type FormValues,
} from "@/lib/formDesigner";
import {
  DynamicFormRenderer,
  parseTemplateFromModel,
  parseValuesFromSpecs,
} from "@/components/form-designer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ModelSpecsTemplateDialog } from "@/pages/dashboard/settings/modelDialog/ModelSpecsTemplateDialog";

export interface EquipmentCustomSpecsSectionProps {
  item: Doc<"equipment">;
  canManage: boolean;
}

export function EquipmentCustomSpecsSection({
  item,
  canManage,
}: EquipmentCustomSpecsSectionProps) {
  const model = useQuery(
    api.equipmentModels.get,
    item.modelId ? { id: item.modelId } : "skip",
  );
  const myPermissions = useQuery(api.permissions.myPermissions);
  const saveCustomSpecs = useMutation(api.equipment.saveCustomSpecs);

  const [editing, setEditing] = useState(false);
  const [draftValues, setDraftValues] = useState<FormValues>({});
  const [errors, setErrors] = useState<FormValidationErrors>({});
  const [saving, setSaving] = useState(false);
  const [designerOpen, setDesignerOpen] = useState(false);
  const [expandedOpen, setExpandedOpen] = useState(false);
  const [expandedFullscreen, setExpandedFullscreen] = useState(false);

  const canDesignTemplate = Boolean(
    myPermissions?.grants?.manageIncidents || myPermissions?.grants?.decideRequests,
  );

  const template = useMemo(
    () => parseTemplateFromModel(model?.specsTemplate),
    [model?.specsTemplate],
  );
  const storedValues = useMemo(
    () => parseValuesFromSpecs(item.customSpecs),
    [item.customSpecs],
  );

  const startEdit = () => {
    if (!template) return;
    setDraftValues(buildInitialFormValues(template, storedValues));
    setErrors({});
    setEditing(true);
  };

  const handleSave = async () => {
    if (!template) return;
    const validation = validateDynamicForm(template, draftValues);
    if (!validation.ok) {
      setErrors(validation.errors);
      toast.error("Revisa los campos marcados antes de guardar.");
      return;
    }

    setSaving(true);
    try {
      await saveCustomSpecs({
        id: item._id,
        valuesJson: JSON.stringify(validation.cleanValues),
      });
      toast.success("Ficha técnica del equipo guardada.");
      setEditing(false);
      setErrors({});
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo guardar la ficha técnica.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleClearHistorical = (keysToRemove: string[]) => {
    const next = { ...draftValues };
    for (const k of keysToRemove) {
      delete next[k];
    }
    setDraftValues(next);
    toast.info("Campos históricos eliminados del borrador. Pulsa Guardar para confirmar.");
  };

  return (
    <section className="rounded-xl border border-border/70 bg-card p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="size-4 text-primary" />
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Ficha técnica
          </h3>
          {template ? (
            <Badge variant="secondary" className="text-[10px] font-mono">
              Plantilla v{template.version}
            </Badge>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          {template ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => {
                setExpandedFullscreen(false);
                setExpandedOpen(true);
              }}
              title="Abrir ficha técnica en ventana grande"
            >
              <Maximize2 className="size-3.5 mr-1" />
              Ampliar
            </Button>
          ) : null}

          {template && canDesignTemplate && !editing ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => setDesignerOpen(true)}
            >
              <Sparkles className="size-3.5 mr-1" />
              Plantilla
            </Button>
          ) : null}

          {template && canManage && !editing ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={startEdit}
            >
              <Pencil className="size-3.5 mr-1" />
              Editar ficha
            </Button>
          ) : null}

          {editing ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                disabled={saving}
                onClick={() => {
                  setEditing(false);
                  setErrors({});
                }}
              >
                <X className="size-3.5 mr-1" />
                Cancelar
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7 text-xs"
                disabled={saving}
                onClick={handleSave}
              >
                <Save className="size-3.5 mr-1" />
                {saving ? "Guardando..." : "Guardar"}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {!item.modelId ? (
        <p className="text-xs text-muted-foreground">
          Este equipo aún no tiene un modelo oficial vinculado. Asigna un modelo para usar plantillas de ficha técnica.
        </p>
      ) : !template ? (
        <div className="rounded-md border border-dashed p-3 text-xs text-muted-foreground flex flex-wrap items-center justify-between gap-2">
          <span>
            El modelo <strong className="text-foreground">{model?.model ?? item.model}</strong> aún no tiene una plantilla de ficha técnica definida.
          </span>
          {canDesignTemplate && model ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => setDesignerOpen(true)}
            >
              <Sparkles className="size-3.5 mr-1" />
              Diseñar plantilla del modelo
            </Button>
          ) : null}
        </div>
      ) : (
        <DynamicFormRenderer
          template={template}
          values={editing ? draftValues : storedValues}
          readOnly={!editing}
          onChange={setDraftValues}
          errors={errors}
          onClearHistorical={editing ? handleClearHistorical : undefined}
        />
      )}

      {template ? (
        <Dialog open={expandedOpen} onOpenChange={setExpandedOpen}>
          <DialogContent
            className={
              expandedFullscreen
                ? "w-[99vw] max-w-[99vw] sm:max-w-[99vw] h-[97dvh] max-h-[97dvh] flex flex-col overflow-hidden p-5"
                : "w-[96vw] max-w-[96vw] sm:max-w-[96vw] 2xl:max-w-[1600px] h-[92dvh] max-h-[92dvh] flex flex-col resize overflow-hidden p-5"
            }
          >
            <DialogHeader className="pr-8 shrink-0">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <DialogTitle className="flex items-center gap-2 flex-wrap">
                    <span>Ficha técnica — {item.name}</span>
                    {item.code ? (
                      <Badge variant="outline" className="font-mono text-xs">
                        {item.code}
                      </Badge>
                    ) : null}
                    <Badge variant="secondary" className="font-mono text-xs">
                      Plantilla v{template.version}
                    </Badge>
                  </DialogTitle>
                  <DialogDescription>
                    {model ? `${model.brand ? `${model.brand} ` : ""}${model.model}` : item.model}
                  </DialogDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs shrink-0"
                  onClick={() => setExpandedFullscreen((f) => !f)}
                >
                  {expandedFullscreen ? (
                    <>
                      <Minimize2 className="size-3.5 mr-1.5" />
                      Restaurar
                    </>
                  ) : (
                    <>
                      <Maximize2 className="size-3.5 mr-1.5" />
                      Maximizar
                    </>
                  )}
                </Button>
              </div>
            </DialogHeader>

            <div className="flex-1 min-h-0 overflow-y-auto py-2 pr-1">
              <DynamicFormRenderer
                template={template}
                values={editing ? draftValues : storedValues}
                readOnly={!editing}
                onChange={setDraftValues}
                errors={errors}
                onClearHistorical={editing ? handleClearHistorical : undefined}
              />
            </div>

            <DialogFooter className="border-t pt-3 shrink-0">
              {canManage && !editing ? (
                <Button type="button" variant="outline" onClick={startEdit}>
                  <Pencil className="size-4 mr-1.5" />
                  Editar ficha
                </Button>
              ) : null}
              {editing ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={saving}
                    onClick={() => {
                      setEditing(false);
                      setErrors({});
                    }}
                  >
                    Cancelar
                  </Button>
                  <Button type="button" disabled={saving} onClick={handleSave}>
                    <Save className="size-4 mr-1.5" />
                    {saving ? "Guardando..." : "Guardar ficha"}
                  </Button>
                </>
              ) : (
                <Button type="button" variant="ghost" onClick={() => setExpandedOpen(false)}>
                  Cerrar
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {model ? (
        <ModelSpecsTemplateDialog
          open={designerOpen}
          onOpenChange={setDesignerOpen}
          model={model}
        />
      ) : null}
    </section>
  );
}
