import {
  FORM_DESIGNER_MAX_JSON_BYTES,
  FORM_KEY_REGEX,
  FORM_PATTERN_MAX_LENGTH,
  type FormFieldDefinition,
  type FormRepeaterRow,
  type FormScalarFieldDefinition,
  type FormScalarValue,
  type FormTemplate,
  type FormValidationErrors,
  type FormValue,
  type FormValues,
  type FormVisibilityCondition,
  type RepeaterFormField,
} from "./types";

export const MAX_REPEATER_DEPTH = 3;
export const MIN_TEMPLATE_COLUMNS = 1;
export const MAX_TEMPLATE_COLUMNS = 10;

export function clampTemplateColumns(layout: number): number {
  if (!Number.isFinite(layout)) return 2;
  return Math.max(MIN_TEMPLATE_COLUMNS, Math.min(MAX_TEMPLATE_COLUMNS, Math.round(layout)));
}

export function resolveFieldColStart(
  field: { colStart?: number },
  layout: number,
): number | undefined {
  if (field.colStart === undefined || !Number.isFinite(field.colStart)) {
    return undefined;
  }
  const cols = clampTemplateColumns(layout);
  return Math.max(1, Math.min(cols, Math.round(field.colStart)));
}

export function resolveFieldColSpan(
  field: { colSpan?: number; colStart?: number; width?: "full" | "half"; type?: string },
  layout: number,
): number {
  const cols = clampTemplateColumns(layout);
  const start = resolveFieldColStart(field, cols) ?? 1;
  const maxAvailable = Math.max(1, cols - start + 1);

  if (field.colSpan !== undefined && Number.isFinite(field.colSpan)) {
    return Math.max(1, Math.min(maxAvailable, Math.round(field.colSpan)));
  }
  if (field.type === "section" || field.type === "repeater") {
    return maxAvailable;
  }
  if (field.width === "half") {
    return Math.max(1, Math.min(maxAvailable, Math.floor(cols / 2)));
  }
  return maxAvailable;
}

export interface PatternPreset {
  id: string;
  label: string;
  pattern: string;
  message: string;
}

export const PATTERN_PRESETS: readonly PatternPreset[] = [
  {
    id: "ipv4",
    label: "Dirección IPv4",
    pattern: "^(?:(?:25[0-5]|2[0-4]\\d|[01]?\\d\\d?)\\.){3}(?:25[0-5]|2[0-4]\\d|[01]?\\d\\d?)$",
    message: "Introduce una dirección IPv4 válida (ej. 192.168.1.10).",
  },
  {
    id: "mac",
    label: "Dirección MAC",
    pattern: "^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$",
    message: "Introduce una dirección MAC válida (ej. AA:BB:CC:DD:EE:FF).",
  },
  {
    id: "alphanum_code",
    label: "Código alfanumérico",
    pattern: "^[A-Za-z0-9_-]+$",
    message: "Solo se permiten letras, números, guiones y guiones bajos.",
  },
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAC_REGEX = /^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/;
const IPV4_REGEX =
  /^(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)$/;
const IPV6_REGEX =
  /^(?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}$|^::(?:[0-9A-Fa-f]{1,4}:){0,6}[0-9A-Fa-f]{1,4}$|^(?:[0-9A-Fa-f]{1,4}:){1,6}:[0-9A-Fa-f]{1,4}$|^(?:[0-9A-Fa-f]{1,4}:){1,7}:$/;

export function normalizeMacAddress(raw: string, separator: ":" | "-" = ":"): string {
  const hex = raw.replace(/[^0-9A-Fa-f]/g, "").toUpperCase();
  if (hex.length !== 12) return raw.trim().toUpperCase();
  return hex.match(/.{2}/g)!.join(separator);
}

function isValidIpValue(
  raw: string,
  ipVersion: "ipv4" | "ipv6" | "both" = "ipv4",
  allowCidr = false,
): boolean {
  const trimmed = raw.trim();
  const slashIdx = trimmed.indexOf("/");
  let addr = trimmed;
  let prefix: number | null = null;

  if (slashIdx !== -1) {
    if (!allowCidr) return false;
    addr = trimmed.slice(0, slashIdx);
    const prefixStr = trimmed.slice(slashIdx + 1);
    if (!/^\d{1,3}$/.test(prefixStr)) return false;
    prefix = Number(prefixStr);
  }

  const isV4 = IPV4_REGEX.test(addr);
  const isV6 = !isV4 && addr.includes(":") && IPV6_REGEX.test(addr);

  if (ipVersion === "ipv4") {
    if (!isV4) return false;
    return prefix === null || (prefix >= 0 && prefix <= 32);
  }
  if (ipVersion === "ipv6") {
    if (!isV6) return false;
    return prefix === null || (prefix >= 0 && prefix <= 128);
  }
  if (isV4) return prefix === null || (prefix >= 0 && prefix <= 32);
  if (isV6) return prefix === null || (prefix >= 0 && prefix <= 128);
  return false;
}

export function slugifyFieldKey(label: string, fallback = "campo"): string {
  const normalized = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!normalized) return fallback;
  const prefixed = /^[a-z]/.test(normalized) ? normalized : `c_${normalized}`;
  return prefixed.slice(0, 64);
}

export function utf8ByteLength(value: unknown): number {
  const json = JSON.stringify(value) ?? "";
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(json).length;
  }
  return json.length * 2;
}

function compileSafeRegex(pattern: string): RegExp | null {
  if (!pattern || pattern.length > FORM_PATTERN_MAX_LENGTH) return null;
  try {
    return new RegExp(pattern);
  } catch {
    return null;
  }
}

export function validateFormTemplate(
  template: FormTemplate,
): { ok: true } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (utf8ByteLength(template) > FORM_DESIGNER_MAX_JSON_BYTES) {
    errors.push("La plantilla supera el tamaño máximo permitido (64 KB).");
  }
  if (
    !Number.isInteger(template.layout) ||
    template.layout < MIN_TEMPLATE_COLUMNS ||
    template.layout > MAX_TEMPLATE_COLUMNS
  ) {
    errors.push(
      `La disposición de la plantilla debe tener entre ${MIN_TEMPLATE_COLUMNS} y ${MAX_TEMPLATE_COLUMNS} columnas.`,
    );
  }

  const seenKeys = new Set<string>();
  for (const field of template.fields) {
    if (!field.label.trim()) {
      errors.push(`El campo "${field.key || field.id}" debe tener etiqueta.`);
    }
    if (!FORM_KEY_REGEX.test(field.key)) {
      errors.push(
        `La clave "${field.key}" no es válida (usa minúsculas, números o _, empezando por letra).`,
      );
    }
    if (seenKeys.has(field.key)) {
      errors.push(`Clave duplicada en la plantilla: "${field.key}".`);
    }
    seenKeys.add(field.key);

    validateFieldDefinition(field, errors);
  }

  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

function validateFieldDefinition(
  field: FormFieldDefinition,
  errors: string[],
  depth = 0,
): void {
  if (field.type === "section") return;

  if (field.type === "text" && field.pattern) {
    if (field.pattern.length > FORM_PATTERN_MAX_LENGTH) {
      errors.push(`El patrón de "${field.label}" supera los ${FORM_PATTERN_MAX_LENGTH} caracteres.`);
    } else if (!compileSafeRegex(field.pattern)) {
      errors.push(`La expresión regular de "${field.label}" no es válida.`);
    }
  }

  if (field.type === "select" || field.type === "multiselect") {
    if (field.options.length === 0) {
      errors.push(`El campo "${field.label}" debe tener al menos una opción.`);
    }
    const optValues = new Set<string>();
    for (const opt of field.options) {
      if (!opt.value.trim() || !opt.label.trim()) {
        errors.push(`Todas las opciones de "${field.label}" deben tener valor y etiqueta.`);
      }
      if (optValues.has(opt.value)) {
        errors.push(`Opción duplicada "${opt.value}" en "${field.label}".`);
      }
      optValues.add(opt.value);
    }
  }

  if (field.type === "repeater") {
    if (depth >= MAX_REPEATER_DEPTH) {
      errors.push(
        `La sub-tabla "${field.label}" supera el máximo de ${MAX_REPEATER_DEPTH} niveles anidados.`,
      );
      return;
    }
    const subKeys = new Set<string>();
    if (field.fields.length === 0) {
      errors.push(`La sub-tabla "${field.label}" debe contener al menos un sub-campo.`);
    }
    for (const sub of field.fields) {
      if (!FORM_KEY_REGEX.test(sub.key)) {
        errors.push(`La clave "${sub.key}" en "${field.label}" no es válida.`);
      }
      if (subKeys.has(sub.key)) {
        errors.push(`Clave duplicada "${sub.key}" dentro de "${field.label}".`);
      }
      subKeys.add(sub.key);
      validateFieldDefinition(sub, errors, depth + 1);
    }
  }
}

export function isFieldVisible(
  field: { visibleWhen?: FormVisibilityCondition },
  values: FormValues | FormRepeaterRow,
): boolean {
  const cond = field.visibleWhen;
  if (!cond) return true;
  const raw = values[cond.fieldKey];
  if (cond.operator === "isTruthy") {
    if (Array.isArray(raw)) return raw.length > 0;
    return Boolean(raw);
  }
  if (cond.operator === "equals") {
    return raw === cond.value;
  }
  return raw !== cond.value;
}

function isEmptyScalar(value: FormValue | undefined): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "number") return !Number.isFinite(value);
  return false;
}

function validateScalarField(
  field: FormScalarFieldDefinition,
  value: FormScalarValue | undefined,
): string | null {
  if (field.required) {
    if (field.type === "boolean") {
      if (value !== true) return `"${field.label}" es obligatorio.`;
    } else if (isEmptyScalar(value)) {
      return `"${field.label}" es obligatorio.`;
    }
  }

  if (isEmptyScalar(value)) return null;

  switch (field.type) {
    case "text":
    case "textarea": {
      if (typeof value !== "string") return `"${field.label}" debe ser texto.`;
      const trimmed = value.trim();
      if (field.minLength !== undefined && trimmed.length < field.minLength) {
        return `"${field.label}" requiere al menos ${field.minLength} caracteres.`;
      }
      if (field.maxLength !== undefined && trimmed.length > field.maxLength) {
        return `"${field.label}" admite como máximo ${field.maxLength} caracteres.`;
      }
      if (field.type === "text" && field.pattern) {
        const regex = compileSafeRegex(field.pattern);
        if (regex && !regex.test(trimmed)) {
          return field.patternMessage?.trim() || `"${field.label}" no cumple el formato esperado.`;
        }
      }
      return null;
    }
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return `"${field.label}" debe ser un número válido.`;
      }
      if (field.min !== undefined && value < field.min) {
        return `"${field.label}" debe ser mayor o igual a ${field.min}.`;
      }
      if (field.max !== undefined && value > field.max) {
        return `"${field.label}" debe ser menor o igual a ${field.max}.`;
      }
      if (field.decimals !== undefined && field.decimals >= 0) {
        const factor = Math.pow(10, field.decimals);
        if (Math.abs(value * factor - Math.round(value * factor)) > 1e-6) {
          return field.decimals === 0
            ? `"${field.label}" debe ser un número entero.`
            : `"${field.label}" admite como máximo ${field.decimals} decimales.`;
        }
      }
      return null;
    }
    case "select": {
      if (typeof value !== "string") return `"${field.label}" tiene una selección inválida.`;
      const allowed = new Set(field.options.map((o) => o.value));
      if (!allowed.has(value)) return `La opción seleccionada en "${field.label}" no es válida.`;
      return null;
    }
    case "multiselect": {
      if (!Array.isArray(value)) return `"${field.label}" debe ser una lista de opciones.`;
      const allowed = new Set(field.options.map((o) => o.value));
      if (value.some((v) => !allowed.has(v))) {
        return `"${field.label}" contiene opciones no válidas.`;
      }
      if (field.minItems !== undefined && value.length < field.minItems) {
        return `"${field.label}" requiere al menos ${field.minItems} opciones.`;
      }
      if (field.maxItems !== undefined && value.length > field.maxItems) {
        return `"${field.label}" admite como máximo ${field.maxItems} opciones.`;
      }
      return null;
    }
    case "boolean": {
      if (typeof value !== "boolean") return `"${field.label}" debe ser verdadero o falso.`;
      return null;
    }
    case "date": {
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return `"${field.label}" debe tener formato YYYY-MM-DD.`;
      }
      if (field.minDate && value < field.minDate) {
        return `"${field.label}" no puede ser anterior a ${field.minDate}.`;
      }
      if (field.maxDate && value > field.maxDate) {
        return `"${field.label}" no puede ser posterior a ${field.maxDate}.`;
      }
      return null;
    }
    case "url": {
      if (typeof value !== "string") return `"${field.label}" debe ser una URL válida.`;
      try {
        const parsed = new URL(value.trim());
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          return `"${field.label}" debe comenzar por http:// o https://.`;
        }
      } catch {
        return `"${field.label}" no es una URL válida.`;
      }
      return null;
    }
    case "email": {
      if (typeof value !== "string" || !EMAIL_REGEX.test(value.trim())) {
        return `"${field.label}" no es un correo electrónico válido.`;
      }
      return null;
    }
    case "ip": {
      if (typeof value !== "string") {
        return `"${field.label}" debe ser una dirección IP válida.`;
      }
      const version = field.ipVersion ?? "ipv4";
      if (!isValidIpValue(value, version, Boolean(field.allowCidr))) {
        return version === "ipv6"
          ? `"${field.label}" no es una dirección IPv6 válida.`
          : version === "both"
            ? `"${field.label}" no es una dirección IPv4/IPv6 válida.`
            : `"${field.label}" no es una dirección IPv4 válida (ej. 192.168.1.10).`;
      }
      return null;
    }
    case "mac": {
      if (typeof value !== "string" || !MAC_REGEX.test(value.trim())) {
        return `"${field.label}" no es una dirección MAC válida (ej. AA:BB:CC:DD:EE:FF).`;
      }
      return null;
    }
  }
}

function validateRepeaterField(
  field: RepeaterFormField,
  rawRows: FormValue | undefined,
  pathPrefix: string,
  errors: FormValidationErrors,
  depth = 0,
): FormRepeaterRow[] {
  const rows = Array.isArray(rawRows) ? (rawRows as FormRepeaterRow[]) : [];

  if (field.required && rows.length === 0) {
    errors[pathPrefix] = `"${field.label}" requiere al menos un elemento.`;
    return rows;
  }
  if (field.minItems !== undefined && rows.length < field.minItems) {
    errors[pathPrefix] = `"${field.label}" requiere al menos ${field.minItems} filas.`;
  }
  if (field.maxItems !== undefined && rows.length > field.maxItems) {
    errors[pathPrefix] = `"${field.label}" admite como máximo ${field.maxItems} filas.`;
  }

  if (depth >= MAX_REPEATER_DEPTH) return rows;

  return rows.map((row, rowIndex) => {
    const nextRow: FormRepeaterRow = { ...row };
    for (const sub of field.fields) {
      if (!isFieldVisible(sub, nextRow)) continue;
      const subPath = `${pathPrefix}.${rowIndex}.${sub.key}`;
      if (sub.type === "repeater") {
        nextRow[sub.key] = validateRepeaterField(
          sub,
          nextRow[sub.key],
          subPath,
          errors,
          depth + 1,
        );
        continue;
      }
      const rawSub = nextRow[sub.key] as FormScalarValue | undefined;
      const err = validateScalarField(sub, rawSub);
      if (err) {
        errors[subPath] = err;
      } else if (sub.type === "mac" && typeof rawSub === "string" && rawSub.trim()) {
        nextRow[sub.key] = normalizeMacAddress(rawSub, sub.separator ?? ":");
      }
    }
    return nextRow;
  });
}

export function validateDynamicForm(
  template: FormTemplate,
  values: FormValues,
): { ok: true; cleanValues: FormValues } | { ok: false; errors: FormValidationErrors } {
  const errors: FormValidationErrors = {};
  const cleanValues: FormValues = { ...values };

  if (utf8ByteLength(values) > FORM_DESIGNER_MAX_JSON_BYTES) {
    return {
      ok: false,
      errors: { _form: "Los datos de la ficha técnica superan el límite de 64 KB." },
    };
  }

  for (const field of template.fields) {
    if (field.type === "section") continue;
    if (!isFieldVisible(field, values)) continue;

    if (field.type === "repeater") {
      cleanValues[field.key] = validateRepeaterField(
        field,
        values[field.key],
        field.key,
        errors,
        0,
      );
      continue;
    }

    const raw = values[field.key] as FormScalarValue | undefined;
    const err = validateScalarField(field, raw);
    if (err) {
      errors[field.key] = err;
    } else if (field.type === "mac" && typeof raw === "string" && raw.trim()) {
      cleanValues[field.key] = normalizeMacAddress(raw, field.separator ?? ":");
    }
  }

  return Object.keys(errors).length === 0
    ? { ok: true, cleanValues }
    : { ok: false, errors };
}
