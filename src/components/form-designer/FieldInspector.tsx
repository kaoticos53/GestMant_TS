import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Lock,
  Maximize2,
  Plus,
  Trash2,
  Unlock,
} from "lucide-react";
import {
  MAX_REPEATER_DEPTH,
  PATTERN_PRESETS,
  clampTemplateColumns,
  resolveFieldColSpan,
  resolveFieldColStart,
  slugifyFieldKey,
  type FormDataFieldDefinition,
  type FormFieldDefinition,
  type FormScalarFieldType,
  type FormSelectOption,
  type FormVisibilityOperator,
  type IpVersionOption,
  type MacSeparator,
} from "@/lib/formDesigner";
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
import { createFormField, createScalarField, SCALAR_FIELD_TYPES } from "./helpers";

export interface FieldInspectorProps {
  field: FormDataFieldDefinition | FormFieldDefinition | null;
  allFields: FormFieldDefinition[];
  layout?: number;
  onChange: (updated: FormFieldDefinition) => void;
  publishedKeys?: Set<string>;
  onEnterSubTable?: (repeaterId: string) => void;
  depth?: number;
}

function OptionsEditor({
  options,
  onChange,
}: {
  options: FormSelectOption[];
  onChange: (next: FormSelectOption[]) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="text-xs">Opciones</Label>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-6 text-[11px]"
          onClick={() => {
            const idx = options.length + 1;
            onChange([...options, { value: `opcion_${idx}`, label: `Opción ${idx}` }]);
          }}
        >
          <Plus className="h-3 w-3 mr-1" />
          Añadir
        </Button>
      </div>
      <div className="space-y-1.5">
        {options.map((opt, idx) => (
          <div key={idx} className="flex items-center gap-1.5">
            <Input
              className="h-7 text-xs"
              placeholder="Etiqueta"
              value={opt.label}
              onChange={(e) => {
                const label = e.target.value;
                const next = options.map((o, i) =>
                  i === idx ? { ...o, label, value: slugifyFieldKey(label, `op_${idx + 1}`) } : o,
                );
                onChange(next);
              }}
            />
            <Input
              className="h-7 text-xs font-mono w-28 shrink-0"
              placeholder="valor"
              value={opt.value}
              onChange={(e) => {
                const next = options.map((o, i) => (i === idx ? { ...o, value: e.target.value } : o));
                onChange(next);
              }}
            />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-destructive shrink-0"
              disabled={options.length <= 1}
              onClick={() => onChange(options.filter((_, i) => i !== idx))}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

function RepeaterSubFieldsEditor({
  subFields,
  onChange,
  depth = 1,
}: {
  subFields: FormDataFieldDefinition[];
  onChange: (next: FormDataFieldDefinition[]) => void;
  depth?: number;
}) {
  const canNestRepeater = depth < MAX_REPEATER_DEPTH;

  const moveSub = (from: number, to: number) => {
    if (to < 0 || to >= subFields.length || from === to) return;
    const next = [...subFields];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    onChange(next);
  };

  return (
    <div className="space-y-2 pt-2 border-t">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <Label className="text-xs font-semibold">
          {depth > 1 ? `Sub-campos (nivel ${depth})` : "Campos de cada fila"}
        </Label>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-6 text-[11px]"
            onClick={() => {
              const keys = new Set(subFields.map((s) => s.key));
              onChange([...subFields, createScalarField("text", keys, "Campo")]);
            }}
          >
            <Plus className="h-3 w-3 mr-1" />
            Campo
          </Button>
          {canNestRepeater ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-6 text-[11px]"
              onClick={() => {
                const keys = new Set(subFields.map((s) => s.key));
                const nested = createFormField("repeater", keys);
                if (nested.type === "repeater") {
                  onChange([...subFields, nested]);
                }
              }}
            >
              <Plus className="h-3 w-3 mr-1" />
              Sub-tabla
            </Button>
          ) : null}
        </div>
      </div>
      <div className="space-y-2">
        {subFields.map((sub, idx) => (
          <div key={sub.id} className="rounded border p-2 space-y-2 bg-muted/20">
            <div className="flex items-center gap-1">
              <Input
                className="h-7 text-xs flex-1 min-w-0"
                value={sub.label}
                placeholder="Etiqueta"
                onChange={(e) => {
                  const label = e.target.value;
                  onChange(
                    subFields.map((s, i) => (i === idx ? { ...s, label } : s)),
                  );
                }}
              />
              <Select
                value={sub.type}
                onValueChange={(nextType: FormScalarFieldType | "repeater") => {
                  const keys = new Set(subFields.filter((_, i) => i !== idx).map((s) => s.key));
                  const rebuilt: FormDataFieldDefinition =
                    nextType === "repeater"
                      ? (createFormField("repeater", keys) as FormDataFieldDefinition)
                      : createScalarField(nextType, keys, sub.label);
                  rebuilt.id = sub.id;
                  rebuilt.key = sub.key;
                  rebuilt.label = sub.label;
                  rebuilt.required = sub.required;
                  onChange(subFields.map((s, i) => (i === idx ? rebuilt : s)));
                }}
              >
                <SelectTrigger className="h-7 text-xs w-28 shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SCALAR_FIELD_TYPES.map((t) => (
                    <SelectItem key={t.type} value={t.type}>
                      {t.label}
                    </SelectItem>
                  ))}
                  {canNestRepeater ? (
                    <SelectItem value="repeater">Sub-tabla</SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-6 shrink-0"
                disabled={idx === 0}
                onClick={() => moveSub(idx, idx - 1)}
              >
                <ArrowUp className="h-3 w-3" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-6 shrink-0"
                disabled={idx === subFields.length - 1}
                onClick={() => moveSub(idx, idx + 1)}
              >
                <ArrowDown className="h-3 w-3" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-6 text-destructive shrink-0"
                disabled={subFields.length <= 1}
                onClick={() => onChange(subFields.filter((_, i) => i !== idx))}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <Input
                className="h-6 text-[11px] font-mono"
                value={sub.key}
                placeholder="clave_json"
                onChange={(e) =>
                  onChange(
                    subFields.map((s, i) =>
                      i === idx ? { ...s, key: e.target.value } : s,
                    ),
                  )
                }
              />
              <label className="flex items-center gap-1 shrink-0 cursor-pointer">
                <Switch
                  checked={Boolean(sub.required)}
                  onCheckedChange={(req) =>
                    onChange(
                      subFields.map((s, i) => (i === idx ? { ...s, required: req } : s)),
                    )
                  }
                />
                <span>Oblig.</span>
              </label>
            </div>
            {sub.type === "number" ? (
              <div className="grid grid-cols-3 gap-1.5">
                <Input
                  type="number"
                  className="h-6 text-[11px]"
                  placeholder="Mín"
                  value={sub.min ?? ""}
                  onChange={(e) =>
                    onChange(
                      subFields.map((s, i) =>
                        i === idx && s.type === "number"
                          ? { ...s, min: e.target.value === "" ? undefined : Number(e.target.value) }
                          : s,
                      ),
                    )
                  }
                />
                <Input
                  type="number"
                  className="h-6 text-[11px]"
                  placeholder="Máx"
                  value={sub.max ?? ""}
                  onChange={(e) =>
                    onChange(
                      subFields.map((s, i) =>
                        i === idx && s.type === "number"
                          ? { ...s, max: e.target.value === "" ? undefined : Number(e.target.value) }
                          : s,
                      ),
                    )
                  }
                />
                <Input
                  className="h-6 text-[11px]"
                  placeholder="Unidad"
                  value={sub.unit ?? ""}
                  onChange={(e) =>
                    onChange(
                      subFields.map((s, i) =>
                        i === idx && s.type === "number"
                          ? { ...s, unit: e.target.value || undefined }
                          : s,
                      ),
                    )
                  }
                />
              </div>
            ) : null}
            {sub.type === "select" || sub.type === "multiselect" ? (
              <OptionsEditor
                options={sub.options}
                onChange={(opts) =>
                  onChange(
                    subFields.map((s, i) =>
                      i === idx && (s.type === "select" || s.type === "multiselect")
                        ? { ...s, options: opts }
                        : s,
                    ),
                  )
                }
              />
            ) : null}
            {sub.type === "repeater" ? (
              <RepeaterSubFieldsEditor
                subFields={sub.fields}
                depth={depth + 1}
                onChange={(nestedFields) =>
                  onChange(
                    subFields.map((s, i) =>
                      i === idx && s.type === "repeater"
                        ? { ...s, fields: nestedFields }
                        : s,
                    ),
                  )
                }
              />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

export function FieldInspector({
  field,
  allFields,
  layout = 2,
  onChange,
  publishedKeys,
  onEnterSubTable,
  depth = 0,
}: FieldInspectorProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [keyUnlocked, setKeyUnlocked] = useState(false);

  if (!field) {
    return (
      <div className="h-full flex items-center justify-center text-center p-4 text-xs text-muted-foreground">
        Selecciona un campo del lienzo para editar su etiqueta, validaciones y reglas.
      </div>
    );
  }

  if (field.type === "section") {
    return (
      <div className="space-y-3">
        <div className="space-y-1">
          <Label className="text-xs">Título de la sección</Label>
          <Input
            value={field.label}
            onChange={(e) => onChange({ ...field, label: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Descripción (opcional)</Label>
          <Textarea
            rows={2}
            value={field.description ?? ""}
            onChange={(e) => onChange({ ...field, description: e.target.value || undefined })}
          />
        </div>
      </div>
    );
  }

  const otherDataFields = allFields.filter((f) => f.type !== "section" && f.id !== field.id);
  const isPublishedKey = Boolean(publishedKeys?.has(field.key));
  const isKeyLocked = isPublishedKey && !keyUnlocked;
  const visibleParent = field.visibleWhen
    ? otherDataFields.find((f) => f.key === field.visibleWhen?.fieldKey)
    : undefined;

  return (
    <div className="space-y-3 text-xs">
      <div className="space-y-1">
        <Label className="text-xs">Etiqueta visible</Label>
        <Input
          value={field.label}
          onChange={(e) => onChange({ ...field, label: e.target.value })}
        />
      </div>

      <div className="grid grid-cols-2 gap-2 pt-1">
        <div className="space-y-1">
          <Label className="text-[11px]">Inicio de columna</Label>
          <Select
            value={
              resolveFieldColStart(field, layout) === undefined
                ? "auto"
                : String(resolveFieldColStart(field, layout))
            }
            onValueChange={(val) =>
              onChange({
                ...field,
                colStart: val === "auto" ? undefined : Number(val),
              })
            }
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Auto (seguido)</SelectItem>
              {Array.from({ length: clampTemplateColumns(layout) }, (_, i) => i + 1).map((col) => (
                <SelectItem key={col} value={String(col)}>
                  Columna {col}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-[11px]">Ancho (columnas)</Label>
          <Select
            value={String(resolveFieldColSpan(field, layout))}
            onValueChange={(val) =>
              onChange({
                ...field,
                colSpan: Number(val),
                width: Number(val) >= clampTemplateColumns(layout) ? "full" : "half",
              })
            }
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from(
                {
                  length: Math.max(
                    1,
                    clampTemplateColumns(layout) -
                      (resolveFieldColStart(field, layout) ?? 1) +
                      1,
                  ),
                },
                (_, i) => i + 1,
              ).map((span) => (
                <SelectItem key={span} value={String(span)}>
                  {span} {span === 1 ? "col." : "cols."}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <label className="flex items-center justify-between rounded border px-2.5 py-1.5 cursor-pointer">
        <span>Campo obligatorio</span>
        <Switch
          checked={Boolean(field.required)}
          onCheckedChange={(required) => onChange({ ...field, required })}
        />
      </label>

      <div className="space-y-1">
        <Label className="text-xs">Texto de ayuda</Label>
        <Input
          value={field.helpText ?? ""}
          placeholder="Instrucción breve para el técnico"
          onChange={(e) => onChange({ ...field, helpText: e.target.value || undefined })}
        />
      </div>

      {field.type === "number" ? (
        <div className="space-y-2 pt-2 border-t">
          <Label className="text-xs font-semibold">Reglas numéricas</Label>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-[11px]">Mínimo</Label>
              <Input
                type="number"
                className="h-7 text-xs"
                value={field.min ?? ""}
                onChange={(e) =>
                  onChange({
                    ...field,
                    min: e.target.value === "" ? undefined : Number(e.target.value),
                  })
                }
              />
            </div>
            <div>
              <Label className="text-[11px]">Máximo</Label>
              <Input
                type="number"
                className="h-7 text-xs"
                value={field.max ?? ""}
                onChange={(e) =>
                  onChange({
                    ...field,
                    max: e.target.value === "" ? undefined : Number(e.target.value),
                  })
                }
              />
            </div>
            <div>
              <Label className="text-[11px]">Decimales máx.</Label>
              <Input
                type="number"
                min={0}
                max={6}
                className="h-7 text-xs"
                value={field.decimals ?? ""}
                onChange={(e) =>
                  onChange({
                    ...field,
                    decimals: e.target.value === "" ? undefined : Number(e.target.value),
                  })
                }
              />
            </div>
            <div>
              <Label className="text-[11px]">Unidad</Label>
              <Input
                className="h-7 text-xs"
                placeholder="W, V, Hz..."
                value={field.unit ?? ""}
                onChange={(e) => onChange({ ...field, unit: e.target.value || undefined })}
              />
            </div>
          </div>
        </div>
      ) : null}

      {field.type === "text" || field.type === "textarea" ? (
        <div className="space-y-2 pt-2 border-t">
          <Label className="text-xs font-semibold">Validación de texto</Label>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-[11px]">Long. mínima</Label>
              <Input
                type="number"
                min={0}
                className="h-7 text-xs"
                value={field.minLength ?? ""}
                onChange={(e) =>
                  onChange({
                    ...field,
                    minLength: e.target.value === "" ? undefined : Number(e.target.value),
                  })
                }
              />
            </div>
            <div>
              <Label className="text-[11px]">Long. máxima</Label>
              <Input
                type="number"
                min={1}
                className="h-7 text-xs"
                value={field.maxLength ?? ""}
                onChange={(e) =>
                  onChange({
                    ...field,
                    maxLength: e.target.value === "" ? undefined : Number(e.target.value),
                  })
                }
              />
            </div>
          </div>
          {field.type === "text" ? (
            <div className="space-y-1.5">
              <Label className="text-[11px]">Formato / Patrón (Regex)</Label>
              <Select
                value="__custom__"
                onValueChange={(presetId) => {
                  const preset = PATTERN_PRESETS.find((p) => p.id === presetId);
                  if (preset) {
                    onChange({
                      ...field,
                      pattern: preset.pattern,
                      patternMessage: preset.message,
                    });
                  }
                }}
              >
                <SelectTrigger className="h-7 text-xs">
                  <SelectValue placeholder="Aplicar patrón común..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__custom__">Patrón personalizado...</SelectItem>
                  {PATTERN_PRESETS.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                className="h-7 font-mono text-[11px]"
                placeholder="Expresión regular opcional"
                value={field.pattern ?? ""}
                onChange={(e) => onChange({ ...field, pattern: e.target.value || undefined })}
              />
              {field.pattern ? (
                <Input
                  className="h-7 text-[11px]"
                  placeholder="Mensaje si falla el patrón"
                  value={field.patternMessage ?? ""}
                  onChange={(e) =>
                    onChange({ ...field, patternMessage: e.target.value || undefined })
                  }
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {field.type === "ip" ? (
        <div className="space-y-2 pt-2 border-t">
          <Label className="text-xs font-semibold">Validación de dirección IP</Label>
          <div className="space-y-1">
            <Label className="text-[11px]">Versión admitida</Label>
            <Select
              value={field.ipVersion ?? "ipv4"}
              onValueChange={(ipVersion: IpVersionOption) =>
                onChange({ ...field, ipVersion })
              }
            >
              <SelectTrigger className="h-7 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ipv4">Solo IPv4</SelectItem>
                <SelectItem value="ipv6">Solo IPv6</SelectItem>
                <SelectItem value="both">IPv4 e IPv6</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center justify-between rounded border px-2.5 py-1.5 cursor-pointer">
            <span>Permitir máscara CIDR (/24)</span>
            <Switch
              checked={Boolean(field.allowCidr)}
              onCheckedChange={(allowCidr) => onChange({ ...field, allowCidr })}
            />
          </label>
        </div>
      ) : null}

      {field.type === "mac" ? (
        <div className="space-y-2 pt-2 border-t">
          <Label className="text-xs font-semibold">Formato de dirección MAC</Label>
          <div className="space-y-1">
            <Label className="text-[11px]">Separador al normalizar</Label>
            <Select
              value={field.separator ?? ":"}
              onValueChange={(separator: MacSeparator) =>
                onChange({ ...field, separator })
              }
            >
              <SelectTrigger className="h-7 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value=":">Dos puntos (AA:BB:CC:DD:EE:FF)</SelectItem>
                <SelectItem value="-">Guiones (AA-BB-CC-DD-EE-FF)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : null}

      {field.type === "select" || field.type === "multiselect" ? (
        <div className="pt-2 border-t">
          <OptionsEditor
            options={field.options}
            onChange={(options) => onChange({ ...field, options })}
          />
        </div>
      ) : null}

      {field.type === "repeater" ? (
        <div className="space-y-2 pt-2 border-t">
          {onEnterSubTable && depth + 1 < MAX_REPEATER_DEPTH ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="w-full h-8 text-xs"
              onClick={() => onEnterSubTable(field.id)}
            >
              <Maximize2 className="h-3.5 w-3.5 mr-1.5" />
              Editar sub-tabla en el lienzo
            </Button>
          ) : null}
          <RepeaterSubFieldsEditor
            subFields={field.fields}
            depth={depth + 1}
            onChange={(fields) => onChange({ ...field, fields })}
          />
        </div>
      ) : null}

      <div className="pt-2 border-t space-y-2">
        <button
          type="button"
          onClick={() => setAdvancedOpen((o) => !o)}
          className="flex w-full items-center justify-between text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          <span className="flex items-center gap-1">
            {advancedOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            Opciones avanzadas
          </span>
          {field.visibleWhen ? (
            <span className="text-[10px] font-normal text-primary">Condición activa</span>
          ) : null}
        </button>

        {advancedOpen ? (
          <div className="space-y-3 pt-1">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">Clave JSON</Label>
                <div className="flex items-center gap-2">
                  {!isKeyLocked ? (
                    <button
                      type="button"
                      className="text-[11px] text-primary hover:underline"
                      onClick={() =>
                        onChange({ ...field, key: slugifyFieldKey(field.label, field.key) })
                      }
                    >
                      Desde etiqueta
                    </button>
                  ) : null}
                  {isPublishedKey ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300 hover:underline"
                      onClick={() => setKeyUnlocked((u) => !u)}
                    >
                      {isKeyLocked ? (
                        <>
                          <Lock className="h-3 w-3" /> Desbloquear
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3 w-3" /> Bloquear
                        </>
                      )}
                    </button>
                  ) : null}
                </div>
              </div>
              <Input
                className="font-mono text-xs"
                value={field.key}
                disabled={isKeyLocked}
                onChange={(e) => onChange({ ...field, key: e.target.value })}
              />
              {isPublishedKey ? (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  Cambiar la clave de un campo ya publicado moverá los datos existentes de equipos a «históricos».
                </p>
              ) : null}
            </div>

            {otherDataFields.length > 0 ? (
              <div className="space-y-2 pt-2 border-t">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">Visibilidad condicional</Label>
                  <Switch
                    checked={Boolean(field.visibleWhen)}
                    onCheckedChange={(enabled) => {
                      if (!enabled) {
                        onChange({ ...field, visibleWhen: undefined });
                      } else {
                        const first = otherDataFields[0]!;
                        onChange({
                          ...field,
                          visibleWhen: {
                            fieldKey: first.key,
                            operator: "isTruthy",
                          },
                        });
                      }
                    }}
                  />
                </div>
                {field.visibleWhen ? (
                  <div className="space-y-1.5 rounded border p-2 bg-muted/20">
                    <Select
                      value={field.visibleWhen.fieldKey}
                      onValueChange={(fieldKey) =>
                        onChange({
                          ...field,
                          visibleWhen: { ...field.visibleWhen!, fieldKey, value: undefined },
                        })
                      }
                    >
                      <SelectTrigger className="h-7 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {otherDataFields.map((f) => (
                          <SelectItem key={f.id} value={f.key}>
                            {f.label} ({f.key})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value={field.visibleWhen.operator}
                      onValueChange={(operator: FormVisibilityOperator) =>
                        onChange({
                          ...field,
                          visibleWhen: { ...field.visibleWhen!, operator },
                        })
                      }
                    >
                      <SelectTrigger className="h-7 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="isTruthy">Tiene valor / Activado</SelectItem>
                        <SelectItem value="equals">Es igual a</SelectItem>
                        <SelectItem value="notEquals">Es distinto de</SelectItem>
                      </SelectContent>
                    </Select>
                    {field.visibleWhen.operator !== "isTruthy" ? (
                      visibleParent?.type === "boolean" ? (
                        <div className="flex items-center justify-between rounded border bg-background px-2.5 py-1.5">
                          <span className="text-[11px]">Valor esperado</span>
                          <div className="flex items-center gap-1.5">
                            <Switch
                              checked={field.visibleWhen.value === true}
                              onCheckedChange={(checked) =>
                                onChange({
                                  ...field,
                                  visibleWhen: { ...field.visibleWhen!, value: checked },
                                })
                              }
                            />
                            <span className="text-[11px]">
                              {field.visibleWhen.value === true ? "Sí" : "No"}
                            </span>
                          </div>
                        </div>
                      ) : visibleParent?.type === "select" || visibleParent?.type === "multiselect" ? (
                        <Select
                          value={
                            typeof field.visibleWhen.value === "string"
                              ? field.visibleWhen.value
                              : ""
                          }
                          onValueChange={(val) =>
                            onChange({
                              ...field,
                              visibleWhen: { ...field.visibleWhen!, value: val },
                            })
                          }
                        >
                          <SelectTrigger className="h-7 text-xs">
                            <SelectValue placeholder="Selecciona una opción..." />
                          </SelectTrigger>
                          <SelectContent>
                            {visibleParent.options.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          type={visibleParent?.type === "number" ? "number" : "text"}
                          className="h-7 text-xs"
                          placeholder="Valor esperado..."
                          value={
                            field.visibleWhen.value === undefined
                              ? ""
                              : String(field.visibleWhen.value)
                          }
                          onChange={(e) => {
                            const raw = e.target.value;
                            const coerced =
                              visibleParent?.type === "number"
                                ? raw === ""
                                  ? undefined
                                  : Number(raw)
                                : raw;
                            onChange({
                              ...field,
                              visibleWhen: { ...field.visibleWhen!, value: coerced },
                            });
                          }}
                        />
                      )
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
