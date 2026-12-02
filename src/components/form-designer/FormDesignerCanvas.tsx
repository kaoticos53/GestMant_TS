import { useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Copy,
  GripVertical,
  Plus,
  Trash2,
} from "lucide-react";
import {
  MAX_REPEATER_DEPTH,
  clampTemplateColumns,
  resolveFieldColSpan,
  resolveFieldColStart,
  type FormFieldDefinition,
  type FormFieldType,
} from "@/lib/formDesigner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MD_COL_SPAN, MD_COL_START, MD_GRID_COLS } from "./helpers";

export interface FormDesignerCanvasProps {
  fields: FormFieldDefinition[];
  layout: number;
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
  const [resizingState, setResizingState] = useState<{
    id: string;
    edge: "left" | "right";
    span: number;
    start?: number;
  } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const cols = clampTemplateColumns(layout);
  const activeCols = depth === 0 ? cols : 1;

  const canvasBoxClass =
    canvasPreset === "sidebar"
      ? "w-[672px] min-w-[672px] mx-auto"
      : "w-full min-w-[672px]";

  const startResize = (
    e: ReactPointerEvent<HTMLDivElement>,
    field: FormFieldDefinition,
    edge: "left" | "right",
  ) => {
    if (activeCols <= 1) return;
    e.preventDefault();
    e.stopPropagation();
    const gridEl = gridRef.current;
    if (!gridEl) return;

    const startX = e.clientX;
    const initialStart = resolveFieldColStart(field, activeCols);
    const initialSpan = resolveFieldColSpan(field, activeCols);
    const colWidth = Math.max(24, gridEl.getBoundingClientRect().width / activeCols);

    let latestStart = initialStart;
    let latestSpan = initialSpan;
    setResizingState({ id: field.id, edge, span: initialSpan, start: initialStart });

    const onMoveMove = (moveEvt: PointerEvent) => {
      const deltaCols = Math.round((moveEvt.clientX - startX) / colWidth);
      if (edge === "right") {
        const baseStart = initialStart ?? 1;
        latestSpan = Math.max(1, Math.min(activeCols - baseStart + 1, initialSpan + deltaCols));
        latestStart = initialStart;
      } else {
        const baseStart = initialStart ?? 1;
        latestStart = Math.max(1, Math.min(activeCols, baseStart + deltaCols));
        latestSpan = Math.max(1, Math.min(initialSpan, activeCols - latestStart + 1));
      }
      setResizingState({ id: field.id, edge, span: latestSpan, start: latestStart });
    };

    const onMoveUp = () => {
      window.removeEventListener("pointermove", onMoveMove);
      window.removeEventListener("pointerup", onMoveUp);
      setResizingState(null);
      if (latestSpan !== initialSpan || latestStart !== initialStart) {
        onUpdateField({
          ...field,
          colStart: latestStart,
          colSpan: latestSpan,
          ...(field.type !== "section"
            ? { width: latestSpan >= activeCols ? "full" : "half" }
            : {}),
        });
      }
    };

    window.addEventListener("pointermove", onMoveMove);
    window.addEventListener("pointerup", onMoveUp);
  };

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
            ref={gridRef}
            className={`grid grid-cols-1 gap-2.5 ${depth === 0 ? (MD_GRID_COLS[activeCols] ?? "md:grid-cols-2") : ""}`}
          >
            {fields.map((field, index) => {
              const isSelected = field.id === selectedId;
              const isDropTarget = dropTargetIndex === index;
              const effectiveStart =
                resizingState?.id === field.id
                  ? resizingState.start
                  : resolveFieldColStart(field, activeCols);
              const effectiveSpan =
                resizingState?.id === field.id
                  ? resizingState.span
                  : resolveFieldColSpan(field, activeCols);
              const startClass =
                depth === 0 && effectiveStart !== undefined
                  ? (MD_COL_START[effectiveStart] ?? "")
                  : "";
              const spanClass =
                depth === 0 ? (MD_COL_SPAN[effectiveSpan] ?? "md:col-span-2") : "";

              return (
                <div
                  key={field.id}
                  draggable={editingLabelId !== field.id && resizingState?.id !== field.id}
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
                  className={`${startClass} ${spanClass} group relative rounded-md border p-2.5 cursor-pointer transition-all ${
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
                      {activeCols > 1 ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] h-4 px-1 font-mono shrink-0"
                          title={`Inicio: ${effectiveStart ?? "auto"} · Ancho: ${effectiveSpan} de ${activeCols} columnas`}
                        >
                          {effectiveStart !== undefined ? `@${effectiveStart} · ` : ""}
                          {effectiveSpan}/{activeCols}
                        </Badge>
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

                  {activeCols > 1 ? (
                    <>
                      <div
                        onPointerDown={(e) => startResize(e, field, "left")}
                        onClick={(e) => e.stopPropagation()}
                        title="Arrastra para mover la columna de inicio de este campo"
                        className={`hidden md:flex absolute top-1.5 bottom-1.5 left-0 w-2 items-center justify-center cursor-ew-resize rounded-l transition-opacity ${
                          resizingState?.id === field.id && resizingState.edge === "left"
                            ? "opacity-100 bg-primary/25"
                            : "opacity-0 group-hover:opacity-100 hover:bg-primary/15"
                        }`}
                      >
                        <div className="h-5 w-0.5 rounded-full bg-primary/70" />
                      </div>
                      <div
                        onPointerDown={(e) => startResize(e, field, "right")}
                        onClick={(e) => e.stopPropagation()}
                        title="Arrastra horizontalmente para cambiar las columnas que ocupa este campo"
                        className={`hidden md:flex absolute top-1.5 bottom-1.5 right-0 w-2.5 items-center justify-center cursor-ew-resize rounded-r transition-opacity ${
                          resizingState?.id === field.id && resizingState.edge === "right"
                            ? "opacity-100 bg-primary/25"
                            : "opacity-0 group-hover:opacity-100 hover:bg-primary/15"
                        }`}
                      >
                        <div className="h-5 w-0.5 rounded-full bg-primary/70" />
                      </div>
                    </>
                  ) : null}
                </div>
              );
            })}

            <button
              type="button"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => handleDropAt(e, fields.length)}
              onClick={() => onInsertAt("text", fields.length)}
              className={`${depth === 0 ? (MD_COL_SPAN[activeCols] ?? "md:col-span-2") : ""} flex items-center justify-center gap-1.5 rounded-md border border-dashed py-2 text-[11px] text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors`}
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
