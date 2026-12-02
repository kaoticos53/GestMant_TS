import { useEffect, useMemo, useState } from "react";
import {
  Copy,
  Eye,
  LayoutGrid,
  Monitor,
  PanelLeft,
  PanelLeftClose,
  PanelRight,
  Pencil,
  Plus,
  Redo2,
  Sparkles,
  Undo2,
} from "lucide-react";
import {
  FORM_TEMPLATE_PRESETS,
  MAX_REPEATER_DEPTH,
  buildInitialFormValues,
  cloneFormTemplate,
  validateDynamicForm,
  validateFormTemplate,
  type FormDataFieldDefinition,
  type FormFieldDefinition,
  type FormFieldType,
  type FormTemplate,
  type FormValidationErrors,
  type FormValues,
  type RepeaterFormField,
} from "@/lib/formDesigner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DynamicFormRenderer } from "./DynamicFormRenderer";
import { FieldInspector } from "./FieldInspector";
import { FormDesignerCanvas } from "./FormDesignerCanvas";
import { FIELD_PALETTE, createFieldId, createFormField, makeUniqueFieldKey } from "./helpers";
import { useTemplateHistory } from "./hooks/useTemplateHistory";

export interface CloneSourceOption {
  id: string;
  label: string;
  template: FormTemplate;
}

export interface FormDesignerProps {
  template: FormTemplate;
  onChange: (next: FormTemplate) => void;
  cloneSources?: CloneSourceOption[];
  publishedKeys?: Set<string>;
}

type CanvasWidthPreset = "sidebar" | "full";

function findRepeaterChain(
  fields: FormFieldDefinition[],
  pathIds: string[],
): {
  activeFields: FormFieldDefinition[];
  breadcrumbs: { id: string | null; label: string }[];
} {
  const breadcrumbs: { id: string | null; label: string }[] = [
    { id: null, label: "Plantilla principal" },
  ];
  let current: FormFieldDefinition[] = fields;

  for (const id of pathIds) {
    const found = current.find((f) => f.id === id);
    if (!found || found.type !== "repeater") break;
    breadcrumbs.push({ id: found.id, label: found.label });
    current = found.fields;
  }

  return { activeFields: current, breadcrumbs };
}

function updateFieldsAtPath(
  rootFields: FormFieldDefinition[],
  pathIds: string[],
  updater: (fields: FormFieldDefinition[]) => FormFieldDefinition[],
): FormFieldDefinition[] {
  if (pathIds.length === 0) return updater(rootFields);
  const [headId, ...rest] = pathIds;
  return rootFields.map((f) => {
    if (f.id !== headId || f.type !== "repeater") return f;
    const updatedSub = updateFieldsAtPath(f.fields, rest, updater);
    return {
      ...f,
      fields: updatedSub.filter((x): x is FormDataFieldDefinition => x.type !== "section"),
    };
  });
}

export function FormDesigner({
  template,
  onChange,
  cloneSources = [],
  publishedKeys,
}: FormDesignerProps) {
  const [breadcrumbPath, setBreadcrumbPath] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(
    template.fields[0]?.id ?? null,
  );
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [canvasPreset, setCanvasPreset] = useState<CanvasWidthPreset>("sidebar");
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [previewValues, setPreviewValues] = useState<FormValues>({});
  const [previewErrors, setPreviewErrors] = useState<FormValidationErrors>({});
  const [previewSuccess, setPreviewSuccess] = useState(false);
  const [pendingApply, setPendingApply] = useState<{
    title: string;
    source: FormTemplate;
  } | null>(null);

  const { commitChange, undo, redo, canUndo, canRedo } = useTemplateHistory(
    template,
    onChange,
  );

  const { activeFields, breadcrumbs } = useMemo(
    () => findRepeaterChain(template.fields, breadcrumbPath),
    [template.fields, breadcrumbPath],
  );
  const depth = breadcrumbs.length - 1;

  const validation = useMemo(() => validateFormTemplate(template), [template]);
  const selectedField = useMemo(
    () => activeFields.find((f) => f.id === selectedId) ?? null,
    [activeFields, selectedId],
  );

  const commitActiveFields = (
    updater: (fields: FormFieldDefinition[]) => FormFieldDefinition[],
  ) => {
    commitChange({
      ...template,
      fields: updateFieldsAtPath(template.fields, breadcrumbPath, updater),
    });
  };

  const insertFieldAt = (type: FormFieldType, index: number) => {
    if (depth > 0 && type === "section") return;
    if (depth >= MAX_REPEATER_DEPTH && type === "repeater") return;
    const existingKeys = new Set(activeFields.map((f) => f.key));
    const created = createFormField(type, existingKeys);
    commitActiveFields((fields) => {
      const next = [...fields];
      next.splice(Math.max(0, Math.min(index, next.length)), 0, created);
      return next;
    });
    setSelectedId(created.id);
    setMode("edit");
  };

  const moveField = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= activeFields.length || fromIndex === toIndex) return;
    commitActiveFields((fields) => {
      const nextFields = [...fields];
      const [moved] = nextFields.splice(fromIndex, 1);
      if (!moved) return fields;
      nextFields.splice(toIndex, 0, moved);
      return nextFields;
    });
  };

  const duplicateField = (field: FormFieldDefinition) => {
    const existingKeys = new Set(activeFields.map((f) => f.key));
    const copyKey = makeUniqueFieldKey(`${field.key}_copia`, existingKeys);
    const duplicated: FormFieldDefinition = {
      ...field,
      id: createFieldId(),
      key: copyKey,
      label: `${field.label} (copia)`,
    };
    const idx = activeFields.findIndex((f) => f.id === field.id);
    commitActiveFields((fields) => {
      const next = [...fields];
      next.splice(idx + 1, 0, duplicated);
      return next;
    });
    setSelectedId(duplicated.id);
  };

  const removeField = (id: string) => {
    const nextFields = activeFields.filter((f) => f.id !== id);
    commitActiveFields(() => nextFields);
    if (selectedId === id) {
      setSelectedId(nextFields[0]?.id ?? null);
    }
  };

  const updateField = (updated: FormFieldDefinition) => {
    commitActiveFields((fields) =>
      fields.map((f) => (f.id === updated.id ? updated : f)),
    );
  };

  useEffect(() => {
    if (mode !== "edit") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selectedField) {
        e.preventDefault();
        duplicateField(selectedField);
        return;
      }
      if (e.altKey && e.key === "ArrowUp" && selectedId) {
        e.preventDefault();
        const idx = activeFields.findIndex((f) => f.id === selectedId);
        if (idx > 0) moveField(idx, idx - 1);
        return;
      }
      if (e.altKey && e.key === "ArrowDown" && selectedId) {
        e.preventDefault();
        const idx = activeFields.findIndex((f) => f.id === selectedId);
        if (idx >= 0 && idx < activeFields.length - 1) moveField(idx, idx + 1);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
        e.preventDefault();
        removeField(selectedId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const requestApplySource = (title: string, source: FormTemplate) => {
    if (template.fields.length === 0) {
      const cloned = cloneFormTemplate(source);
      commitChange(cloned);
      setBreadcrumbPath([]);
      setSelectedId(cloned.fields[0]?.id ?? null);
      setMode("edit");
      return;
    }
    setPendingApply({ title, source });
  };

  const confirmReplaceTemplate = () => {
    if (!pendingApply) return;
    const cloned = cloneFormTemplate(pendingApply.source);
    commitChange(cloned);
    setBreadcrumbPath([]);
    setSelectedId(cloned.fields[0]?.id ?? null);
    setPendingApply(null);
    setMode("edit");
  };

  const confirmAppendTemplate = () => {
    if (!pendingApply) return;
    const cloned = cloneFormTemplate(pendingApply.source);
    const existingKeys = new Set(template.fields.map((f) => f.key));
    const renamed = cloned.fields.map((f) => {
      const uniqueKey = makeUniqueFieldKey(f.key, existingKeys);
      existingKeys.add(uniqueKey);
      return { ...f, key: uniqueKey };
    });
    commitChange({
      ...template,
      fields: [...template.fields, ...renamed],
    });
    setPendingApply(null);
    setMode("edit");
  };

  const enterPreview = () => {
    setPreviewValues(buildInitialFormValues(template));
    setPreviewErrors({});
    setPreviewSuccess(false);
    setMode("preview");
  };

  const visiblePalette = FIELD_PALETTE.filter((item) => {
    if (depth > 0 && item.type === "section") return false;
    if (depth >= MAX_REPEATER_DEPTH && item.type === "repeater") return false;
    return true;
  });

  const canvasBoxClass =
    canvasPreset === "sidebar"
      ? "w-[672px] min-w-[672px] mx-auto"
      : "w-full min-w-[672px]";

  const paletteContent = (
    <div className="h-full overflow-y-auto p-3 space-y-2">
      <p className="text-xs font-semibold pb-1.5 border-b">Paleta de campos</p>
      <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
        {visiblePalette.map((item) => (
          <button
            key={item.type}
            type="button"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData("application/x-pulso-field-type", item.type);
              e.dataTransfer.effectAllowed = "copy";
            }}
            onClick={() => insertFieldAt(item.type, activeFields.length)}
            className="flex items-start gap-2 rounded-md border px-2.5 py-2 text-left hover:bg-accent/60 transition-colors cursor-grab active:cursor-grabbing"
          >
            <Plus className="h-3.5 w-3.5 mt-0.5 shrink-0 text-primary" />
            <div className="min-w-0">
              <div className="text-xs font-medium leading-tight">{item.label}</div>
              <div className="text-[11px] text-muted-foreground truncate">
                {item.description}
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );

  const inspectorContent = (
    <div className="h-full overflow-y-auto p-3 space-y-2">
      <p className="text-xs font-semibold pb-1.5 border-b">Propiedades del campo</p>
      <FieldInspector
        field={selectedField}
        allFields={activeFields}
        layout={template.layout}
        onChange={updateField}
        publishedKeys={depth === 0 ? publishedKeys : undefined}
        depth={depth}
        onEnterSubTable={(repeaterId) => {
          setBreadcrumbPath((prev) => [...prev, repeaterId]);
          const target = activeFields.find(
            (f): f is RepeaterFormField => f.id === repeaterId && f.type === "repeater",
          );
          setSelectedId(target?.fields[0]?.id ?? null);
        }}
      />
    </div>
  );

  return (
    <div className="flex flex-col h-full min-h-0 space-y-3">
      {/* Barra superior del diseñador */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          {mode === "edit" ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs hidden lg:inline-flex"
                onClick={() => setPaletteOpen((o) => !o)}
                title={paletteOpen ? "Ocultar paleta" : "Mostrar paleta"}
              >
                {paletteOpen ? (
                  <PanelLeftClose className="h-3.5 w-3.5 mr-1.5" />
                ) : (
                  <PanelLeft className="h-3.5 w-3.5 mr-1.5" />
                )}
                Paleta
              </Button>

              <div className="flex items-center gap-0.5 rounded-md border bg-background p-0.5">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  disabled={!canUndo}
                  onClick={undo}
                  title="Deshacer (Ctrl+Z)"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  disabled={!canRedo}
                  onClick={redo}
                  title="Rehacer (Ctrl+Y)"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </>
          ) : null}

          <Select
            value={String(template.layout)}
            onValueChange={(val) =>
              commitChange({ ...template, layout: Number(val) })
            }
          >
            <SelectTrigger className="h-8 w-36 text-xs">
              <LayoutGrid className="h-3.5 w-3.5 mr-1.5" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((cols) => (
                <SelectItem key={cols} value={String(cols)}>
                  {cols} {cols === 1 ? "columna" : "columnas"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={canvasPreset}
            onValueChange={(val: CanvasWidthPreset) => setCanvasPreset(val)}
          >
            <SelectTrigger className="h-8 w-48 text-xs">
              {canvasPreset === "sidebar" ? (
                <PanelRight className="h-3.5 w-3.5 mr-1.5" />
              ) : (
                <Monitor className="h-3.5 w-3.5 mr-1.5" />
              )}
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sidebar">Ancho panel lateral (672px)</SelectItem>
              <SelectItem value="full">Ancho completo</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value="__none__"
            onValueChange={(presetId) => {
              const preset = FORM_TEMPLATE_PRESETS.find((p) => p.id === presetId);
              if (preset) requestApplySource(`Preset «${preset.name}»`, preset.template);
            }}
          >
            <SelectTrigger className="h-8 w-44 text-xs">
              <Sparkles className="h-3.5 w-3.5 mr-1.5" />
              <SelectValue placeholder="Cargar preset..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__" disabled>
                Cargar preset...
              </SelectItem>
              {FORM_TEMPLATE_PRESETS.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {cloneSources.length > 0 ? (
            <Select
              value="__none__"
              onValueChange={(sourceId) => {
                const src = cloneSources.find((s) => s.id === sourceId);
                if (src) requestApplySource(`Modelo «${src.label}»`, src.template);
              }}
            >
              <SelectTrigger className="h-8 w-48 text-xs">
                <Copy className="h-3.5 w-3.5 mr-1.5" />
                <SelectValue placeholder="Clonar desde modelo..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__" disabled>
                  Clonar desde modelo...
                </SelectItem>
                {cloneSources.map((src) => (
                  <SelectItem key={src.id} value={src.id}>
                    {src.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>

        <div className="flex items-center gap-1 rounded-md border bg-background p-0.5">
          <Button
            type="button"
            size="sm"
            variant={mode === "edit" ? "secondary" : "ghost"}
            className="h-7 text-xs"
            onClick={() => setMode("edit")}
          >
            <Pencil className="h-3.5 w-3.5 mr-1" />
            Diseñar
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === "preview" ? "secondary" : "ghost"}
            className="h-7 text-xs"
            onClick={enterPreview}
          >
            <Eye className="h-3.5 w-3.5 mr-1" />
            Probar formulario
          </Button>
        </div>
      </div>

      {!validation.ok ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive space-y-0.5 shrink-0">
          {validation.errors.map((err, i) => (
            <div key={i}>{err}</div>
          ))}
        </div>
      ) : null}

      {mode === "preview" ? (
        <div className="flex-1 min-h-0 overflow-auto rounded-lg border bg-muted/15 p-4">
          <div className={`${canvasBoxClass} rounded-lg border p-4 space-y-4 bg-card shadow-xs`}>
            <div className="flex items-center justify-between border-b pb-2">
              <div>
                <h4 className="text-sm font-semibold">Prueba interactiva de la plantilla</h4>
                <p className="text-xs text-muted-foreground">
                  {canvasPreset === "sidebar"
                    ? "Vista previa al ancho exacto del panel lateral del equipo (672px)."
                    : "Vista previa a ancho completo."}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const res = validateDynamicForm(template, previewValues);
                  if (!res.ok) {
                    setPreviewErrors(res.errors);
                    setPreviewSuccess(false);
                  } else {
                    setPreviewErrors({});
                    setPreviewSuccess(true);
                  }
                }}
              >
                Validar datos de prueba
              </Button>
            </div>
            {previewSuccess ? (
              <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                Todos los campos cumplen las reglas de validación de la plantilla.
              </div>
            ) : null}
            <DynamicFormRenderer
              template={template}
              values={previewValues}
              onChange={(next) => {
                setPreviewValues(next);
                setPreviewSuccess(false);
              }}
              errors={previewErrors}
            />
          </div>
        </div>
      ) : (
        <>
          <div className="hidden lg:block flex-1 min-h-[460px] rounded-lg border bg-card overflow-hidden">
            <ResizablePanelGroup
              direction="horizontal"
              autoSaveId="pulso-form-designer-panels-v1"
            >
              {paletteOpen ? (
                <>
                  <ResizablePanel defaultSize={18} minSize={13} maxSize={28}>
                    {paletteContent}
                  </ResizablePanel>
                  <ResizableHandle withHandle />
                </>
              ) : null}

              <ResizablePanel defaultSize={paletteOpen ? 54 : 68} minSize={35}>
                <FormDesignerCanvas
                  fields={activeFields}
                  layout={template.layout}
                  selectedId={selectedId}
                  canvasPreset={canvasPreset}
                  depth={depth}
                  breadcrumbs={breadcrumbs}
                  onNavigateBreadcrumb={(id) => {
                    if (id === null) {
                      setBreadcrumbPath([]);
                      setSelectedId(template.fields[0]?.id ?? null);
                    } else {
                      const idx = breadcrumbPath.indexOf(id);
                      if (idx >= 0) {
                        setBreadcrumbPath(breadcrumbPath.slice(0, idx + 1));
                        setSelectedId(null);
                      }
                    }
                  }}
                  onSelect={setSelectedId}
                  onInsertAt={insertFieldAt}
                  onMove={moveField}
                  onDuplicate={duplicateField}
                  onRemove={removeField}
                  onUpdateField={updateField}
                  onEnterRepeater={(repeaterId) => {
                    setBreadcrumbPath((prev) => [...prev, repeaterId]);
                    const target = activeFields.find(
                      (f): f is RepeaterFormField =>
                        f.id === repeaterId && f.type === "repeater",
                    );
                    setSelectedId(target?.fields[0]?.id ?? null);
                  }}
                />
              </ResizablePanel>

              <ResizableHandle withHandle />

              <ResizablePanel defaultSize={28} minSize={20} maxSize={45}>
                {inspectorContent}
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>

          <div className="lg:hidden space-y-3 overflow-y-auto">
            <div className="rounded-lg border bg-card">{paletteContent}</div>
            <div className="rounded-lg border bg-card overflow-x-auto">
              <FormDesignerCanvas
                fields={activeFields}
                layout={template.layout}
                selectedId={selectedId}
                canvasPreset={canvasPreset}
                depth={depth}
                breadcrumbs={breadcrumbs}
                onNavigateBreadcrumb={(id) =>
                  setBreadcrumbPath(id === null ? [] : breadcrumbPath.slice(0, breadcrumbPath.indexOf(id) + 1))
                }
                onSelect={setSelectedId}
                onInsertAt={insertFieldAt}
                onMove={moveField}
                onDuplicate={duplicateField}
                onRemove={removeField}
                onUpdateField={updateField}
                onEnterRepeater={(id) => setBreadcrumbPath((prev) => [...prev, id])}
              />
            </div>
            <div className="rounded-lg border bg-card">{inspectorContent}</div>
          </div>
        </>
      )}

      <Dialog open={pendingApply !== null} onOpenChange={(o) => !o && setPendingApply(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Aplicar {pendingApply?.title}</DialogTitle>
            <DialogDescription>
              Ya tienes {template.fields.length} campos en el lienzo. ¿Quieres reemplazar la plantilla actual o añadir los nuevos campos al final?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="ghost" onClick={() => setPendingApply(null)}>
              Cancelar
            </Button>
            <Button type="button" variant="outline" onClick={confirmAppendTemplate}>
              Añadir al final
            </Button>
            <Button type="button" onClick={confirmReplaceTemplate}>
              Reemplazar actual
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
