import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Maximize2, Minimize2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import {
  validateFormTemplate,
  type FormTemplate,
} from "@/lib/formDesigner";
import {
  FormDesigner,
  parseTemplateFromModel,
  type CloneSourceOption,
} from "@/components/form-designer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface ModelSpecsTemplateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  model: Doc<"equipmentModels"> | null;
}

const EMPTY_TEMPLATE: FormTemplate = {
  version: 1,
  layout: 2,
  fields: [],
};

function ModelSpecsTemplateDialogBody({
  model,
  onOpenChange,
}: {
  model: Doc<"equipmentModels">;
  onOpenChange: (open: boolean) => void;
}) {
  const allModelsQuery = useQuery(api.equipmentModels.list);
  const saveSpecsTemplate = useMutation(api.equipmentModels.saveSpecsTemplate);

  const initialParsed = useMemo(
    () => parseTemplateFromModel(model.specsTemplate),
    [model.specsTemplate],
  );
  const initialTemplate = initialParsed ?? EMPTY_TEMPLATE;
  const initialSnapshot = useMemo(
    () =>
      JSON.stringify({
        layout: initialTemplate.layout,
        fields: initialTemplate.fields,
      }),
    [initialTemplate.layout, initialTemplate.fields],
  );
  const publishedKeys = useMemo(
    () =>
      initialParsed
        ? new Set(initialParsed.fields.filter((f) => f.type !== "section").map((f) => f.key))
        : new Set<string>(),
    [initialParsed],
  );

  const [draft, setDraft] = useState<FormTemplate>(initialTemplate);
  const [saving, setSaving] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const isDirty = useMemo(
    () => JSON.stringify({ layout: draft.layout, fields: draft.fields }) !== initialSnapshot,
    [draft.layout, draft.fields, initialSnapshot],
  );

  const cloneSources = useMemo<CloneSourceOption[]>(() => {
    const models = allModelsQuery ?? [];
    const out: CloneSourceOption[] = [];
    for (const m of models) {
      if (m._id === model._id) continue;
      const parsed = parseTemplateFromModel(m.specsTemplate);
      if (!parsed || parsed.fields.length === 0) continue;
      const prefix = m.brand ? `${m.brand} ` : "";
      out.push({
        id: m._id,
        label: `${prefix}${m.model} (${parsed.fields.length} campos)`,
        template: parsed,
      });
    }
    return out;
  }, [allModelsQuery, model._id]);

  const handleRequestClose = (nextOpen: boolean) => {
    if (nextOpen) {
      onOpenChange(true);
      return;
    }
    if (isDirty && !saving) {
      setConfirmDiscardOpen(true);
      return;
    }
    onOpenChange(false);
  };

  const handleSave = async () => {
    const check = validateFormTemplate(draft);
    if (!check.ok) {
      toast.error(check.errors[0] ?? "Revisa los errores de la plantilla antes de guardar.");
      return;
    }
    setSaving(true);
    try {
      const res = await saveSpecsTemplate({
        id: model._id,
        layout: draft.layout,
        fieldsJson: JSON.stringify(draft.fields),
      });
      toast.success(`Plantilla guardada (versión ${res.version}).`);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar la plantilla.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog open onOpenChange={handleRequestClose}>
        <DialogContent
          className={
            maximized
              ? "w-[99vw] max-w-[99vw] sm:max-w-[99vw] h-[97dvh] max-h-[97dvh] flex flex-col overflow-hidden p-5"
              : "w-[96vw] max-w-[96vw] sm:max-w-[96vw] 2xl:max-w-[1600px] h-[92dvh] max-h-[92dvh] flex flex-col resize overflow-hidden p-5"
          }
        >
          <DialogHeader className="pr-8 shrink-0">
            <div className="flex items-start justify-between gap-2">
              <div>
                <DialogTitle>
                  Diseñador de ficha técnica —{" "}
                  {`${model.brand ? `${model.brand} ` : ""}${model.model}`}
                </DialogTitle>
                <DialogDescription>
                  Define los campos, unidades, validaciones y sub-tablas que tendrán los equipos de este modelo. Arrastra los separadores para ajustar cada panel.
                </DialogDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs shrink-0"
                onClick={() => setMaximized((m) => !m)}
              >
                {maximized ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5 mr-1.5" />
                    Restaurar
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5 mr-1.5" />
                    Maximizar
                  </>
                )}
              </Button>
            </div>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-hidden py-1">
            <FormDesigner
              template={draft}
              onChange={setDraft}
              cloneSources={cloneSources}
              publishedKeys={publishedKeys}
            />
          </div>

          <DialogFooter className="border-t pt-3 shrink-0">
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => handleRequestClose(false)}
            >
              Cancelar
            </Button>
            <Button type="button" disabled={saving} onClick={handleSave}>
              {saving ? "Guardando..." : "Guardar plantilla"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDiscardOpen} onOpenChange={setConfirmDiscardOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cambios sin guardar</DialogTitle>
            <DialogDescription>
              Has realizado cambios en la plantilla que aún no se han guardado. ¿Seguro que quieres salir y descartarlos?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConfirmDiscardOpen(false)}>
              Seguir editando
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setConfirmDiscardOpen(false);
                onOpenChange(false);
              }}
            >
              Descartar cambios
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ModelSpecsTemplateDialog({
  open,
  onOpenChange,
  model,
}: ModelSpecsTemplateDialogProps) {
  if (!open || !model) return null;
  return (
    <ModelSpecsTemplateDialogBody
      key={`${model._id}:${model.specsTemplate?.version ?? 0}`}
      model={model}
      onOpenChange={onOpenChange}
    />
  );
}
