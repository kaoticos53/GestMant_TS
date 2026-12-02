import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Plus,
  Trash2,
} from "lucide-react";
import {
  clampTemplateColumns,
  isFieldVisible,
  partitionFormValues,
  resolveFieldColSpan,
  resolveFieldColStart,
  type FormFieldDefinition,
  type FormRepeaterRow,
  type FormScalarFieldDefinition,
  type FormScalarValue,
  type FormTemplate,
  type FormValidationErrors,
  type FormValue,
  type FormValues,
  type RepeaterFormField,
} from "@/lib/formDesigner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MD_COL_SPAN, MD_COL_START, MD_GRID_COLS } from "./helpers";

export interface DynamicFormRendererProps {
  template: FormTemplate;
  values: FormValues;
  readOnly?: boolean;
  onChange?: (next: FormValues) => void;
  errors?: FormValidationErrors;
  onClearHistorical?: (keys: string[]) => void;
}

function formatReadOnlyScalar(field: FormScalarFieldDefinition, raw: FormScalarValue | undefined) {
  if (raw === undefined || raw === null || raw === "") {
    return <span className="text-muted-foreground italic">Sin especificar</span>;
  }
  if (field.type === "boolean") {
    const yes = field.trueLabel?.trim() || "Sí";
    const no = field.falseLabel?.trim() || "No";
    return (
      <Badge variant={raw ? "default" : "secondary"}>
        {raw ? yes : no}
      </Badge>
    );
  }
  if (field.type === "number") {
    const suffix = field.unit ? ` ${field.unit}` : "";
    return <span className="font-mono">{String(raw)}{suffix}</span>;
  }
  if (field.type === "select") {
    const opt = field.options.find((o) => o.value === raw);
    return <span>{opt?.label ?? String(raw)}</span>;
  }
  if (field.type === "multiselect" && Array.isArray(raw)) {
    if (raw.length === 0) {
      return <span className="text-muted-foreground italic">Ninguno</span>;
    }
    return (
      <div className="flex flex-wrap gap-1">
        {raw.map((val) => {
          const opt = field.options.find((o) => o.value === val);
          return (
            <Badge key={val} variant="outline">
              {opt?.label ?? val}
            </Badge>
          );
        })}
      </div>
    );
  }
  if (field.type === "url" && typeof raw === "string") {
    return (
      <a
        href={raw}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-primary underline underline-offset-2 break-all"
      >
        {raw}
        <ExternalLink className="h-3 w-3 shrink-0" />
      </a>
    );
  }
  if (field.type === "ip" || field.type === "mac") {
    return <span className="font-mono">{String(raw)}</span>;
  }
  return <span className="whitespace-pre-wrap break-words">{String(raw)}</span>;
}

function ScalarInput({
  inputId,
  field,
  value,
  onChange,
  error,
}: {
  inputId: string;
  field: FormScalarFieldDefinition;
  value: FormScalarValue | undefined;
  onChange: (next: FormScalarValue | undefined) => void;
  error?: string;
}) {
  switch (field.type) {
    case "text":
    case "url":
    case "email":
    case "ip":
    case "mac":
      return (
        <Input
          id={inputId}
          type={field.type === "url" ? "url" : field.type === "email" ? "email" : "text"}
          className={
            field.type === "ip"
              ? "font-mono"
              : field.type === "mac"
                ? "font-mono uppercase"
                : undefined
          }
          value={typeof value === "string" ? value : ""}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
        />
      );
    case "textarea":
      return (
        <Textarea
          id={inputId}
          rows={field.rows ?? 3}
          value={typeof value === "string" ? value : ""}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
        />
      );
    case "number":
      return (
        <div className="flex items-center gap-2">
          <Input
            id={inputId}
            type="number"
            step={field.step ?? (field.decimals === 0 ? 1 : "any")}
            min={field.min}
            max={field.max}
            value={typeof value === "number" && Number.isFinite(value) ? String(value) : ""}
            placeholder={field.placeholder}
            onChange={(e) => {
              const raw = e.target.value;
              onChange(raw === "" ? undefined : Number(raw));
            }}
            aria-invalid={Boolean(error)}
          />
          {field.unit ? (
            <span className="text-xs font-medium text-muted-foreground shrink-0 px-2 py-1.5 rounded-md bg-muted">
              {field.unit}
            </span>
          ) : null}
        </div>
      );
    case "date":
      return (
        <Input
          id={inputId}
          type="date"
          min={field.minDate}
          max={field.maxDate}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
        />
      );
    case "boolean":
      return (
        <div className="flex items-center gap-2.5 pt-1">
          <Switch
            id={inputId}
            checked={Boolean(value)}
            onCheckedChange={(checked) => onChange(checked)}
          />
          <span className="text-sm text-muted-foreground">
            {value ? field.trueLabel?.trim() || "Sí" : field.falseLabel?.trim() || "No"}
          </span>
        </div>
      );
    case "select":
      return (
        <Select
          value={typeof value === "string" && value ? value : "__empty__"}
          onValueChange={(val) => onChange(val === "__empty__" ? undefined : val)}
        >
          <SelectTrigger id={inputId} aria-invalid={Boolean(error)}>
            <SelectValue placeholder={field.placeholder ?? "Seleccionar..."} />
          </SelectTrigger>
          <SelectContent>
            {!field.required ? <SelectItem value="__empty__">Sin especificar</SelectItem> : null}
            {field.options.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    case "multiselect": {
      const selected = Array.isArray(value) ? value : [];
      return (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {field.options.map((opt) => {
            const active = selected.includes(opt.value);
            return (
              <Button
                key={opt.value}
                type="button"
                size="sm"
                variant={active ? "default" : "outline"}
                className="h-7 text-xs"
                onClick={() => {
                  const next = active
                    ? selected.filter((v) => v !== opt.value)
                    : [...selected, opt.value];
                  onChange(next);
                }}
              >
                {opt.label}
              </Button>
            );
          })}
        </div>
      );
    }
  }
}

function RepeaterFieldBlock({
  field,
  rows,
  pathPrefix,
  readOnly,
  errors,
  onChangeRows,
}: {
  field: RepeaterFormField;
  rows: FormRepeaterRow[];
  pathPrefix: string;
  readOnly: boolean;
  errors: FormValidationErrors;
  onChangeRows: (nextRows: FormRepeaterRow[]) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <Label className="text-xs font-medium text-muted-foreground">
            {field.label}
            {field.required && !readOnly ? (
              <span className="text-destructive ml-0.5">*</span>
            ) : null}
          </Label>
          {field.helpText ? (
            <p className="text-xs text-muted-foreground">{field.helpText}</p>
          ) : null}
        </div>
        {!readOnly ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            disabled={field.maxItems !== undefined && rows.length >= field.maxItems}
            onClick={() => {
              const newRow: FormRepeaterRow = {};
              for (const sub of field.fields) {
                if (sub.type === "repeater") {
                  newRow[sub.key] = [];
                } else if (sub.defaultValue !== undefined) {
                  newRow[sub.key] = sub.defaultValue;
                }
              }
              onChangeRows([...rows, newRow]);
            }}
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            {field.addButtonLabel?.trim() || "Añadir fila"}
          </Button>
        ) : null}
      </div>

      {errors[pathPrefix] ? (
        <p className="text-xs text-destructive">{errors[pathPrefix]}</p>
      ) : null}

      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground italic border rounded-md px-3 py-2">
          Sin elementos registrados.
        </p>
      ) : readOnly ? (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 border-b">
              <tr>
                {field.fields.map((sub) => (
                  <th key={sub.id} className="text-left font-medium px-2.5 py-1.5">
                    {sub.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((row, idx) => (
                <tr key={idx}>
                  {field.fields.map((sub) => (
                    <td key={sub.id} className="px-2.5 py-1.5 align-top">
                      {sub.type === "repeater" ? (
                        <RepeaterFieldBlock
                          field={sub}
                          rows={
                            Array.isArray(row[sub.key])
                              ? (row[sub.key] as FormRepeaterRow[])
                              : []
                          }
                          pathPrefix={`${pathPrefix}.${idx}.${sub.key}`}
                          readOnly
                          errors={errors}
                          onChangeRows={() => {}}
                        />
                      ) : (
                        formatReadOnlyScalar(
                          sub,
                          row[sub.key] as FormScalarValue | undefined,
                        )
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((row, rowIndex) => (
            <div key={rowIndex} className="rounded-md border p-2.5 space-y-2 bg-muted/20">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  {(field.itemLabel?.trim() || "Elemento")} #{rowIndex + 1}
                </span>
                <div className="flex items-center gap-0.5">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6"
                    disabled={rowIndex === 0}
                    title="Subir fila"
                    onClick={() => {
                      const next = [...rows];
                      const [moved] = next.splice(rowIndex, 1);
                      if (moved) {
                        next.splice(rowIndex - 1, 0, moved);
                        onChangeRows(next);
                      }
                    }}
                  >
                    <ArrowUp className="h-3 w-3" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6"
                    disabled={rowIndex === rows.length - 1}
                    title="Bajar fila"
                    onClick={() => {
                      const next = [...rows];
                      const [moved] = next.splice(rowIndex, 1);
                      if (moved) {
                        next.splice(rowIndex + 1, 0, moved);
                        onChangeRows(next);
                      }
                    }}
                  >
                    <ArrowDown className="h-3 w-3" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6"
                    disabled={field.maxItems !== undefined && rows.length >= field.maxItems}
                    title="Duplicar fila"
                    onClick={() => {
                      const clone = JSON.parse(JSON.stringify(row)) as FormRepeaterRow;
                      const next = [...rows];
                      next.splice(rowIndex + 1, 0, clone);
                      onChangeRows(next);
                    }}
                  >
                    <Copy className="h-3 w-3" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 text-destructive"
                    title="Eliminar fila"
                    onClick={() => onChangeRows(rows.filter((_, i) => i !== rowIndex))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {field.fields.map((sub) => {
                  if (!isFieldVisible(sub, row)) return null;
                  const errKey = `${pathPrefix}.${rowIndex}.${sub.key}`;
                  const subInputId = `dyn_${pathPrefix}_${rowIndex}_${sub.id}`;
                  if (sub.type === "repeater") {
                    const nestedRows = Array.isArray(row[sub.key])
                      ? (row[sub.key] as FormRepeaterRow[])
                      : [];
                    return (
                      <div key={sub.id} className="sm:col-span-2 rounded border bg-background/60 p-2">
                        <RepeaterFieldBlock
                          field={sub}
                          rows={nestedRows}
                          pathPrefix={errKey}
                          readOnly={false}
                          errors={errors}
                          onChangeRows={(nextNested) => {
                            const nextRow: FormRepeaterRow = { ...row, [sub.key]: nextNested };
                            onChangeRows(rows.map((r, i) => (i === rowIndex ? nextRow : r)));
                          }}
                        />
                      </div>
                    );
                  }
                  return (
                    <div
                      key={sub.id}
                      data-field-error={errors[errKey] ? "true" : undefined}
                      className="space-y-1"
                    >
                      <Label htmlFor={subInputId} className="text-xs">
                        {sub.label}
                        {sub.required ? <span className="text-destructive ml-0.5">*</span> : null}
                      </Label>
                      <ScalarInput
                        inputId={subInputId}
                        field={sub}
                        value={row[sub.key] as FormScalarValue | undefined}
                        error={errors[errKey]}
                        onChange={(nextSubVal) => {
                          const nextRow: FormRepeaterRow = { ...row };
                          if (nextSubVal === undefined) {
                            delete nextRow[sub.key];
                          } else {
                            nextRow[sub.key] = nextSubVal;
                          }
                          onChangeRows(rows.map((r, i) => (i === rowIndex ? nextRow : r)));
                        }}
                      />
                      {errors[errKey] ? (
                        <p className="text-[11px] text-destructive">{errors[errKey]}</p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DynamicFormRenderer({
  template,
  values,
  readOnly = false,
  onChange,
  errors = {},
  onClearHistorical,
}: DynamicFormRendererProps) {
  const [showHistorical, setShowHistorical] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (readOnly || Object.keys(errors).length === 0) return;
    const firstErr = rootRef.current?.querySelector<HTMLElement>('[data-field-error="true"]');
    if (firstErr) {
      firstErr.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [errors, readOnly]);

  const { historicalValues } = useMemo(
    () => partitionFormValues(template, values),
    [template, values],
  );
  const historicalKeys = Object.keys(historicalValues);

  const updateFieldValue = (key: string, nextVal: FormValue | undefined) => {
    if (!onChange) return;
    const next: FormValues = { ...values };
    if (nextVal === undefined) {
      delete next[key];
    } else {
      next[key] = nextVal;
    }
    onChange(next);
  };

  const cols = clampTemplateColumns(template.layout);
  const gridClass = `grid grid-cols-1 gap-4 ${MD_GRID_COLS[cols] ?? "md:grid-cols-2"}`;

  return (
    <div ref={rootRef} className="space-y-4">
      {errors._form ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {errors._form}
        </div>
      ) : null}

      <div className={gridClass}>
        {template.fields.map((field: FormFieldDefinition) => {
          const start = resolveFieldColStart(field, cols);
          const startClass = start !== undefined ? (MD_COL_START[start] ?? "") : "";
          const spanClass = `${startClass} ${MD_COL_SPAN[resolveFieldColSpan(field, cols)] ?? ""}`.trim();

          if (field.type === "section") {
            return (
              <div key={field.id} className={`${spanClass} pt-2 border-b pb-1.5`}>
                <h4 className="text-sm font-semibold text-foreground">{field.label}</h4>
                {field.description ? (
                  <p className="text-xs text-muted-foreground mt-0.5">{field.description}</p>
                ) : null}
              </div>
            );
          }

          if (!isFieldVisible(field, values)) return null;

          if (field.type === "repeater") {
            const rows: FormRepeaterRow[] = Array.isArray(values[field.key])
              ? (values[field.key] as FormRepeaterRow[])
              : [];

            return (
              <div key={field.id} className={spanClass}>
                <RepeaterFieldBlock
                  field={field}
                  rows={rows}
                  pathPrefix={field.key}
                  readOnly={readOnly}
                  errors={errors}
                  onChangeRows={(nextRows) => updateFieldValue(field.key, nextRows)}
                />
              </div>
            );
          }

          const scalarField = field as FormScalarFieldDefinition;
          const scalarVal = values[scalarField.key] as FormScalarValue | undefined;
          const err = errors[scalarField.key];
          const inputId = `dyn_${scalarField.id}`;

          return (
            <div
              key={scalarField.id}
              data-field-error={err ? "true" : undefined}
              className={`${spanClass} space-y-1`}
            >
              <Label htmlFor={readOnly ? undefined : inputId} className="text-xs font-medium text-muted-foreground">
                {scalarField.label}
                {scalarField.required && !readOnly ? (
                  <span className="text-destructive ml-0.5">*</span>
                ) : null}
              </Label>

              {readOnly ? (
                <div className="text-sm pt-0.5">
                  {formatReadOnlyScalar(scalarField, scalarVal)}
                </div>
              ) : (
                <>
                  <ScalarInput
                    inputId={inputId}
                    field={scalarField}
                    value={scalarVal}
                    error={err}
                    onChange={(nextVal) => updateFieldValue(scalarField.key, nextVal)}
                  />
                  {scalarField.helpText ? (
                    <p className="text-[11px] text-muted-foreground">{scalarField.helpText}</p>
                  ) : null}
                  {err ? <p className="text-[11px] text-destructive">{err}</p> : null}
                </>
              )}
            </div>
          );
        })}
      </div>

      {historicalKeys.length > 0 ? (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowHistorical((s) => !s)}
              className="flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300"
            >
              {showHistorical ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              Datos históricos fuera de plantilla ({historicalKeys.length})
            </button>
            {!readOnly && onClearHistorical ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-6 text-[11px]"
                onClick={() => onClearHistorical(historicalKeys)}
              >
                Limpiar obsoletos
              </Button>
            ) : null}
          </div>
          {showHistorical ? (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
              {historicalKeys.map((key) => (
                <div key={key} className="rounded border bg-background/70 px-2.5 py-1.5">
                  <dt className="font-mono text-[11px] text-muted-foreground">{key}</dt>
                  <dd className="mt-0.5 break-words">
                    {typeof historicalValues[key] === "object"
                      ? JSON.stringify(historicalValues[key])
                      : String(historicalValues[key])}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
