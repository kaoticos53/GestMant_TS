import { useState, type DragEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Columns2,
  Copy,
  GripVertical,
  Plus,
  Square,
  Trash2,
} from "lucide-react";
import {
  MAX_REPEATER_DEPTH,
  type FormFieldDefinition,
  type FormFieldType,
} from "@/lib/formDesigner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface FormDesignerCanvasProps {
  fields: FormFieldDefinition[];
  layout: 1 | 2;
  selectedId: string | null;
  canvasPreset: "sidebar" | "full";
  depth: number;
  breadcrumbs: { id: string | null; label: string }[];
  onNavigateBreadcrumb: (id: string | null) => void;
  onSelect: (id: string) => void;
  onInsertAt: (type: FormFieldType, index: number) => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onDuplicate: (field: FormFieldDefinition) => void;
  onRemove: (id: string) => void;
  onUpdateField: (updated: FormFieldDefinition) => void;
  onEnterRepeater: (repeaterId: string) => void;
}

function FieldPreviewSnippet({ field }: { field: FormFieldDefinition }) {
  if (field.type === "section") {
    return field.description ? (
      <p className="text-[11px] text-muted-foreground">{field.description}</p>
    ) : (
      <div className="h-px bg-border/80 mt-1" />
    );
  }
  if (field.type === "repeater") {
    return (
      <div className="mt-1.5 rounded border bg-background/70 px-2 py-1.5 text-[11px] text-muted-foreground">
        <div className="flex flex-wrap gap-1.5">
          {field.fields.map((sub) => (
            <span
              key={sub.id}
              className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px]"
            >
              {sub.label}
              <span className="opacity-60">({sub.type})</span>
            </span>
          ))}
        </div>
      </div>
    );
  }
  if (field.type === "boolean") {
    return (
      <div className="mt-1.5 flex items-center gap-2 opacity-75 pointer-events-none">
        <div className="h-4 w-7 rounded-full bg-muted border" />
        <span className="text-[11px] text-muted-foreground">
          {field.trueLabel || "Sí"} / {field.falseLabel || "No"}
        </span>
      </div>
    );
  }
  if (field.type === "textarea") {
    return (
      <div className="mt-1.5 h-10 rounded border bg-background/70 px-2 py-1 text-[11px] text-muted-foreground opacity-75 pointer-events-none">
        {field.placeholder || "Texto largo..."}
      </div>
    );
  }
  if (field.type === "select" || field.type === "multiselect") {
    return (
      <div className="mt-1.5 flex items-center justify-between rounded border bg-background/70 px-2 py-1 text-[11px] text-muted-foreground opacity-75 pointer-events-none">
        <span className="truncate">
          {field.options.map((o) => o.label).slice(0, 3).join(" · ")}
        </span>
        <span className="text-[10px]">▾</span>
      </div>
    );
  }
  return (
    <div className="mt-1.5 flex items-center gap-1.5 opacity-75 pointer-events-none">
      <div className="flex-1 h-7 rounded border bg-background/70 px-2 flex items-center text-[11px] text-muted-foreground font-mono truncate">
        {("placeholder" in field && field.placeholder) ||
          (field.type === "number"
            ? "0"
            : field.type === "date"
              ? "YYYY-MM-DD"
              : field.type === "ip"
                ? "192.168.1.10"
                : field.type === "mac"
                  ? "AA:BB:CC:DD:EE:FF"
                  : "Texto...")}
      </div>
      {field.type === "number" && field.unit ? (
        <span className="text-[10px] px-1.5 py-1 rounded bg-muted text-muted-foreground">
          {field.unit}
        </span>
      ) : null}
    </div>
  );
}

export function FormDesignerCanvas({
  fields,
  layout,
  selectedId,
  canvasPreset,
  depth,
  breadcrumbs,
  onNavigateBreadcrumb,
  onSelect,
  onInsertAt,
  onMove,
  onDuplicate,
  onRemove,
  onUpdateField,
  onEnterRepeater,
}: FormDesignerCanvasProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
  const [labelDraft, setLabelDraft] = useState("");

  const canvasBoxClass =
    canvasPreset === "sidebar"
      ? "w-[672px] min-w-[672px] mx-auto"
      : "w-full min-w-[672px]";

  const handleDropAt = (e: DragEvent<HTMLElement>, targetIndex: number) => {
    e.preventDefault();
    e.stopPropagation();
    const paletteType = e.dataTransfer.getData("application/x-pulso-field-type") as FormFieldType | "";
    if (paletteType) {
      onInsertAt(paletteType, targetIndex);
    } else if (dragIndex !== null) {
      onMove(dragIndex, targetIndex);
    }
    setDragIndex(null);
    setDropTargetIndex(null);
  };

  const commitInlineLabel = (field: FormFieldDefinition) => {
    const trimmed = labelDraft.trim();
    if (trimmed && trimmed !== field.label) {
      onUpdateField({ ...field, label: trimmed });
    }
    setEditingLabelId(null);
  };

  return (
    <div className="h-full overflow-auto p-4 bg-muted/15">
      <div className={`${canvasBoxClass} rounded-lg border bg-card p-4 shadow-xs`}>
        {breadcrumbs.length > 1 ? (
          <nav className="flex items-center gap-1 text-xs pb-2 mb-2 border-b flex-wrap">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <span key={crumb.id ?? "root"} className="flex items-center gap-1">
                  {idx > 0 ? <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" /> : null}
                  {isLast ? (
                    <span className="font-semibold text-foreground">{crumb.label}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigateBreadcrumb(crumb.id)}
                      className="text-primary hover:underline"
                    >
                      {crumb.label}
                    </button>
                  )}
                </span>
              );
            })}
          </nav>
        ) : null}

        <div className="flex items-center justify-between pb-2.5 mb-3 border-b">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold">
              Lienzo ({fields.length} campos)
            </span>
            <Badge variant="outline" className="text-[10px] font-mono">
              {canvasPreset === "sidebar" ? "Panel lateral · 672px" : "Ancho completo"}
            </Badge>
          </div>
          <span className="text-[11px] text-muted-foreground">
            Doble clic en etiqueta para renombrar · Arrastra para reordenar
          </span>
        </div>

        {fields.length === 0 ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => handleDropAt(e, 0)}
            className="h-72 flex flex-col items-center justify-center text-center text-xs text-muted-foreground border border-dashed rounded-md p-6"
          >
            <p className="font-medium">Este nivel está vacío</p>
            <p className="mt-1">
              Haz clic o arrastra campos desde la paleta de la izquierda aquí.
            </p>
          </div>
        ) : (
          <div
            className={
              layout === 2 && depth === 0
                ? "grid grid-cols-1 md:grid-cols-2 gap-2.5"
                : "grid grid-cols-1 gap-2.5"
            }
          >
            {fields.map((field, index) => {
              const isSelected = field.id === selectedId;
              const isDropTarget = dropTargetIndex === index;
              const spanClass =
                layout === 2 &&
                depth === 0 &&
                (field.type === "section" ||
                  field.type === "repeater" ||
                  field.width !== "half")
                  ? "md:col-span-2"
                  : "";

              return (
                <div
                  key={field.id}
                  draggable={editingLabelId !== field.id}
                  onDragStart={(e) => {
                    setDragIndex(index);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropTargetIndex(index);
                  }}
                  onDragLeave={() => {
                    if (dropTargetIndex === index) setDropTargetIndex(null);
                  }}
                  onDrop={(e) => handleDropAt(e, index)}
                  onClick={() => onSelect(field.id)}
                  className={`${spanClass} group relative rounded-md border p-2.5 cursor-pointer transition-all ${
                    isDropTarget ? "ring-2 ring-primary/60 border-primary" : ""
                  } ${
                    isSelected
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "hover:bg-accent/35"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <GripVertical className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      {editingLabelId === field.id ? (
                        <Input
                          autoFocus
                          className="h-6 text-xs px-1.5"
                          value={labelDraft}
                          onChange={(e) => setLabelDraft(e.target.value)}
                          onBlur={() => commitInlineLabel(field)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitInlineLabel(field);
                            if (e.key === "Escape") setEditingLabelId(null);
                          }}
                          onClick={(e) => e.stopPropagation()}
                        />
                      ) : (
                        <span
                          className="text-xs font-medium truncate"
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setEditingLabelId(field.id);
                            setLabelDraft(field.label);
                          }}
                          title="Doble clic para editar etiqueta"
                        >
                          {field.label}
                        </span>
                      )}
                      {"required" in field && field.required ? (
                        <span className="text-destructive text-xs font-bold">*</span>
                      ) : null}
                      <Badge variant="secondary" className="text-[10px] h-4 px-1.5 shrink-0">
                        {field.type}
                      </Badge>
                    </div>

                    <div
                      className={`flex items-center gap-0.5 shrink-0 transition-opacity ${
                        isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                      }`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {field.type === "repeater" && depth + 1 < MAX_REPEATER_DEPTH ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-6 text-[10px] px-1.5 mr-0.5"
                          onClick={() => onEnterRepeater(field.id)}
                        >
                          Entrar
                        </Button>
                      ) : null}
                      {layout === 2 &&
                      depth === 0 &&
                      field.type !== "section" &&
                      field.type !== "repeater" ? (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6"
                          title={
                            field.width === "half"
                              ? "Cambiar a ancho completo"
                              : "Cambiar a media columna"
                          }
                          onClick={() =>
                            onUpdateField({
                              ...field,
                              width: field.width === "half" ? "full" : "half",
                            })
                          }
                        >
                          {field.width === "half" ? (
                            <Square className="h-3 w-3" />
                          ) : (
                            <Columns2 className="h-3 w-3" />
                          )}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        disabled={index === 0}
                        onClick={() => onMove(index, index - 1)}
                      >
                        <ArrowUp className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        disabled={index === fields.length - 1}
                        onClick={() => onMove(index, index + 1)}
                      >
                        <ArrowDown className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        onClick={() => onDuplicate(field)}
                      >
                        <Copy className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-destructive"
                        onClick={() => onRemove(field.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>

                  <FieldPreviewSnippet field={field} />
                </div>
              );
            })}

            <button
              type="button"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => handleDropAt(e, fields.length)}
              onClick={() => onInsertAt("text", fields.length)}
              className={`${layout === 2 && depth === 0 ? "md:col-span-2" : ""} flex items-center justify-center gap-1.5 rounded-md border border-dashed py-2 text-[11px] text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors`}
            >
              <Plus className="h-3.5 w-3.5" />
              Añadir campo aquí (o arrastra desde la paleta)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
