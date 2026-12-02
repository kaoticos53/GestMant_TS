import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  GripVertical,
  LayoutGrid,
  Monitor,
  PanelLeft,
  PanelLeftClose,
  PanelRight,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  FORM_TEMPLATE_PRESETS,
  buildInitialFormValues,
  cloneFormTemplate,
  validateDynamicForm,
  validateFormTemplate,
  type FormFieldDefinition,
  type FormFieldType,
  type FormTemplate,
  type FormValidationErrors,
  type FormValues,
} from "@/lib/formDesigner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { FIELD_PALETTE, createFieldId, createFormField } from "./helpers";

export interface CloneSourceOption {
  id: string;
  label: string;
  template: FormTemplate;
}

export interface FormDesignerProps {
  template: FormTemplate;
  onChange: (next: FormTemplate) => void;
  cloneSources?: CloneSourceOption[];
}

type CanvasWidthPreset = "sidebar" | "full";

export function FormDesigner({
  template,
  onChange,
  cloneSources = [],
}: FormDesignerProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    template.fields[0]?.id ?? null,
  );
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [canvasPreset, setCanvasPreset] = useState<CanvasWidthPreset>("sidebar");
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [previewValues, setPreviewValues] = useState<FormValues>({});
  const [previewErrors, setPreviewErrors] = useState<FormValidationErrors>({});
  const [previewSuccess, setPreviewSuccess] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const validation = useMemo(() => validateFormTemplate(template), [template]);
  const selectedField = useMemo(
    () => template.fields.find((f) => f.id === selectedId) ?? null,
    [template.fields, selectedId],
  );

  const addField = (type: FormFieldType) => {
    const existingKeys = new Set(template.fields.map((f) => f.key));
    const created = createFormField(type, existingKeys);
    const next: FormTemplate = {
      ...template,
      fields: [...template.fields, created],
    };
    onChange(next);
    setSelectedId(created.id);
    setMode("edit");
  };

  const moveField = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= template.fields.length || fromIndex === toIndex) return;
    const nextFields = [...template.fields];
    const [moved] = nextFields.splice(fromIndex, 1);
    if (!moved) return;
    nextFields.splice(toIndex, 0, moved);
    onChange({ ...template, fields: nextFields });
  };

  const duplicateField = (field: FormFieldDefinition) => {
    const existingKeys = new Set(template.fields.map((f) => f.key));
    let copyKey = `${field.key}_copia`;
    let i = 2;
    while (existingKeys.has(copyKey)) {
      copyKey = `${field.key}_copia_${i++}`;
    }
    const duplicated: FormFieldDefinition = {
      ...field,
      id: createFieldId(),
      key: copyKey,
      label: `${field.label} (copia)`,
    };
    const idx = template.fields.findIndex((f) => f.id === field.id);
    const nextFields = [...template.fields];
    nextFields.splice(idx + 1, 0, duplicated);
    onChange({ ...template, fields: nextFields });
    setSelectedId(duplicated.id);
  };

  const removeField = (id: string) => {
    const nextFields = template.fields.filter((f) => f.id !== id);
    onChange({ ...template, fields: nextFields });
    if (selectedId === id) {
      setSelectedId(nextFields[0]?.id ?? null);
    }
  };

  const updateField = (updated: FormFieldDefinition) => {
    onChange({
      ...template,
      fields: template.fields.map((f) => (f.id === updated.id ? updated : f)),
    });
  };

  const applyPreset = (presetId: string) => {
    const preset = FORM_TEMPLATE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const cloned = cloneFormTemplate(preset.template);
    onChange(cloned);
    setSelectedId(cloned.fields[0]?.id ?? null);
    setMode("edit");
  };

  const applyCloneSource = (sourceId: string) => {
    const source = cloneSources.find((s) => s.id === sourceId);
    if (!source) return;
    const cloned = cloneFormTemplate(source.template);
    onChange(cloned);
    setSelectedId(cloned.fields[0]?.id ?? null);
    setMode("edit");
  };

  const enterPreview = () => {
    setPreviewValues(buildInitialFormValues(template));
    setPreviewErrors({});
    setPreviewSuccess(false);
    setMode("preview");
  };

  // Preset "sidebar" simula exactamente el ancho de EquipmentDetailSheet (lg:max-w-2xl = 672px)
  const canvasBoxClass =
    canvasPreset === "sidebar"
      ? "w-[672px] min-w-[672px] mx-auto"
      : "w-full min-w-[672px]";

  const paletteContent = (
    <div className="h-full overflow-y-auto p-3 space-y-2">
      <p className="text-xs font-semibold pb-1.5 border-b">Paleta de campos</p>
      <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
        {FIELD_PALETTE.map((item) => (
          <button
            key={item.type}
            type="button"
            onClick={() => addField(item.type)}
            className="flex items-start gap-2 rounded-md border px-2.5 py-2 text-left hover:bg-accent/60 transition-colors"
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

  const canvasContent = (
    <div className="h-full overflow-auto p-4 bg-muted/15">
      <div className={`${canvasBoxClass} rounded-lg border bg-card p-4 shadow-xs`}>
        <div className="flex items-center justify-between pb-2.5 mb-3 border-b">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold">
              Lienzo del formulario ({template.fields.length} campos)
            </span>
            <Badge variant="outline" className="text-[10px] font-mono">
              {canvasPreset === "sidebar" ? "Panel lateral · 672px" : "Ancho completo"}
            </Badge>
          </div>
          <span className="text-[11px] text-muted-foreground">
            Arrastra o usa ↑↓ para reordenar
          </span>
        </div>

        {template.fields.length === 0 ? (
          <div className="h-72 flex flex-col items-center justify-center text-center text-xs text-muted-foreground border border-dashed rounded-md p-6">
            <p className="font-medium">La plantilla está vacía</p>
            <p className="mt-1">
              Añade campos desde la paleta de la izquierda o carga un preset desde la barra superior.
            </p>
          </div>
        ) : (
          <div
            className={
              template.layout === 2
                ? "grid grid-cols-1 md:grid-cols-2 gap-2.5"
                : "grid grid-cols-1 gap-2.5"
            }
          >
            {template.fields.map((field, index) => {
              const isSelected = field.id === selectedId;
              const spanClass =
                template.layout === 2 &&
                (field.type === "section" ||
                  field.type === "repeater" ||
                  field.width !== "half")
                  ? "md:col-span-2"
                  : "";

              return (
                <div
                  key={field.id}
                  draggable
                  onDragStart={() => setDragIndex(index)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIndex !== null) moveField(dragIndex, index);
                    setDragIndex(null);
                  }}
                  onClick={() => setSelectedId(field.id)}
                  className={`${spanClass} group rounded-md border p-2.5 cursor-pointer transition-colors ${
                    isSelected
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "hover:bg-accent/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <GripVertical className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-medium truncate">
                            {field.label}
                          </span>
                          <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                            {field.type}
                          </Badge>
                          {"required" in field && field.required ? (
                            <Badge variant="outline" className="text-[10px] h-4 px-1">
                              obligatorio
                            </Badge>
                          ) : null}
                        </div>
                        <div className="text-[11px] font-mono text-muted-foreground truncate">
                          {field.key}
                          {"unit" in field && field.unit ? ` · ${field.unit}` : ""}
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        disabled={index === 0}
                        onClick={() => moveField(index, index - 1)}
                      >
                        <ArrowUp className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        disabled={index === template.fields.length - 1}
                        onClick={() => moveField(index, index + 1)}
                      >
                        <ArrowDown className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        onClick={() => duplicateField(field)}
                      >
                        <Copy className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-destructive"
                        onClick={() => removeField(field.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  const inspectorContent = (
    <div className="h-full overflow-y-auto p-3 space-y-2">
      <p className="text-xs font-semibold pb-1.5 border-b">Propiedades del campo</p>
      <FieldInspector
        field={selectedField}
        allFields={template.fields}
        onChange={updateField}
      />
    </div>
  );

  return (
    <div className="flex flex-col h-full min-h-0 space-y-3">
      {/* Barra superior del diseñador */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          {mode === "edit" ? (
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
          ) : null}

          <Select
            value={String(template.layout)}
            onValueChange={(val) =>
              onChange({ ...template, layout: val === "1" ? 1 : 2 })
            }
          >
            <SelectTrigger className="h-8 w-34 text-xs">
              <LayoutGrid className="h-3.5 w-3.5 mr-1.5" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="2">2 columnas</SelectItem>
              <SelectItem value="1">1 columna</SelectItem>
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

          <Select value="__none__" onValueChange={applyPreset}>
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
            <Select value="__none__" onValueChange={applyCloneSource}>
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
          {/* Escritorio: 3 paneles redimensionables */}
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
                {canvasContent}
              </ResizablePanel>

              <ResizableHandle withHandle />

              <ResizablePanel defaultSize={28} minSize={20} maxSize={45}>
                {inspectorContent}
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>

          {/* Móvil / Tablet: apilado */}
          <div className="lg:hidden space-y-3 overflow-y-auto">
            <div className="rounded-lg border bg-card">{paletteContent}</div>
            <div className="rounded-lg border bg-card overflow-x-auto">{canvasContent}</div>
            <div className="rounded-lg border bg-card">{inspectorContent}</div>
          </div>
        </>
      )}
    </div>
  );
}
