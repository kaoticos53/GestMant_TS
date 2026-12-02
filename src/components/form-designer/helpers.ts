import {
  clampTemplateColumns,
  slugifyFieldKey,
  type FormFieldDefinition,
  type FormFieldType,
  type FormScalarFieldDefinition,
  type FormScalarFieldType,
  type FormTemplate,
  type FormValues,
} from "@/lib/formDesigner";

export const MD_GRID_COLS: Record<number, string> = {
  1: "md:grid-cols-1",
  2: "md:grid-cols-2",
  3: "md:grid-cols-3",
  4: "md:grid-cols-4",
  5: "md:grid-cols-5",
  6: "md:grid-cols-6",
  7: "md:grid-cols-7",
  8: "md:grid-cols-8",
  9: "md:grid-cols-9",
  10: "md:grid-cols-10",
};

export const MD_COL_SPAN: Record<number, string> = {
  1: "md:col-span-1",
  2: "md:col-span-2",
  3: "md:col-span-3",
  4: "md:col-span-4",
  5: "md:col-span-5",
  6: "md:col-span-6",
  7: "md:col-span-7",
  8: "md:col-span-8",
  9: "md:col-span-9",
  10: "md:col-span-10",
};

export const MD_COL_START: Record<number, string> = {
  1: "md:col-start-1",
  2: "md:col-start-2",
  3: "md:col-start-3",
  4: "md:col-start-4",
  5: "md:col-start-5",
  6: "md:col-start-6",
  7: "md:col-start-7",
  8: "md:col-start-8",
  9: "md:col-start-9",
  10: "md:col-start-10",
};

export interface PaletteItemMeta {
  type: FormFieldType;
  label: string;
  description: string;
}

export const FIELD_PALETTE: readonly PaletteItemMeta[] = [
  { type: "text", label: "Texto corto", description: "Nombre, IP, firmware o código" },
  { type: "number", label: "Número", description: "Magnitud con unidad y rango" },
  { type: "select", label: "Lista desplegable", description: "Elección única entre opciones" },
  { type: "multiselect", label: "Selección múltiple", description: "Varias etiquetas u opciones" },
  { type: "boolean", label: "Sí / No", description: "Interruptor booleano" },
  { type: "date", label: "Fecha", description: "Calendario ISO YYYY-MM-DD" },
  { type: "textarea", label: "Texto largo", description: "Notas o descripción técnica" },
  { type: "url", label: "Enlace URL", description: "Dirección web http/https" },
  { type: "email", label: "Correo electrónico", description: "Dirección de contacto" },
  { type: "ip", label: "Dirección IP", description: "IPv4 / IPv6 con validación" },
  { type: "mac", label: "Dirección MAC", description: "Formato AA:BB:CC:DD:EE:FF" },
  { type: "repeater", label: "Sub-tabla repetible", description: "Lista de filas (puertos, módulos...)" },
  { type: "section", label: "Separador / Sección", description: "Agrupa visualmente los campos" },
];

export const SCALAR_FIELD_TYPES: readonly { type: FormScalarFieldType; label: string }[] = [
  { type: "text", label: "Texto corto" },
  { type: "number", label: "Número" },
  { type: "select", label: "Lista" },
  { type: "multiselect", label: "Múltiple" },
  { type: "boolean", label: "Sí / No" },
  { type: "date", label: "Fecha" },
  { type: "textarea", label: "Texto largo" },
  { type: "url", label: "URL" },
  { type: "email", label: "Email" },
  { type: "ip", label: "Dirección IP" },
  { type: "mac", label: "Dirección MAC" },
];

export function makeUniqueFieldKey(baseLabel: string, existingKeys: Set<string>): string {
  const base = slugifyFieldKey(baseLabel, "campo");
  if (!existingKeys.has(base)) return base;
  let i = 2;
  while (existingKeys.has(`${base}_${i}`)) {
    i++;
  }
  return `${base}_${i}`;
}

export function createFieldId(): string {
  return `fld_${Math.random().toString(36).slice(2, 10)}`;
}

export function createScalarField(
  type: FormScalarFieldType,
  existingKeys: Set<string>,
  labelOverride?: string,
): FormScalarFieldDefinition {
  const meta = FIELD_PALETTE.find((p) => p.type === type);
  const label = labelOverride ?? meta?.label ?? "Campo";
  const key = makeUniqueFieldKey(label, existingKeys);
  const id = createFieldId();

  switch (type) {
    case "text":
      return { id, key, type, label, width: "half" };
    case "textarea":
      return { id, key, type, label, width: "full", rows: 3 };
    case "number":
      return { id, key, type, label, width: "half" };
    case "select":
      return {
        id,
        key,
        type,
        label,
        width: "half",
        options: [
          { value: "opcion_1", label: "Opción 1" },
          { value: "opcion_2", label: "Opción 2" },
        ],
      };
    case "multiselect":
      return {
        id,
        key,
        type,
        label,
        width: "full",
        options: [
          { value: "opcion_1", label: "Opción 1" },
          { value: "opcion_2", label: "Opción 2" },
        ],
      };
    case "boolean":
      return { id, key, type, label, width: "half", defaultValue: false };
    case "date":
      return { id, key, type, label, width: "half" };
    case "url":
      return { id, key, type, label, width: "half", placeholder: "https://" };
    case "email":
      return { id, key, type, label, width: "half", placeholder: "soporte@empresa.com" };
    case "ip":
      return {
        id,
        key,
        type,
        label,
        width: "half",
        ipVersion: "ipv4",
        allowCidr: false,
        placeholder: "192.168.1.10",
      };
    case "mac":
      return {
        id,
        key,
        type,
        label,
        width: "half",
        separator: ":",
        placeholder: "AA:BB:CC:DD:EE:FF",
      };
  }
}

export function createFormField(
  type: FormFieldType,
  existingKeys: Set<string>,
): FormFieldDefinition {
  if (type === "section") {
    const label = "Nueva sección";
    return {
      id: createFieldId(),
      key: makeUniqueFieldKey("sec_nueva", existingKeys),
      type: "section",
      label,
    };
  }
  if (type === "repeater") {
    const label = "Lista de elementos";
    return {
      id: createFieldId(),
      key: makeUniqueFieldKey(label, existingKeys),
      type: "repeater",
      label,
      itemLabel: "Elemento",
      addButtonLabel: "Añadir fila",
      width: "full",
      fields: [
        createScalarField("text", new Set<string>(), "Nombre"),
      ],
    };
  }
  return createScalarField(type, existingKeys);
}

export function parseTemplateFromModel(
  specsTemplate?: {
    version: number;
    layout: number;
    fieldsJson: string;
    updatedAt: number;
    updatedBy?: string;
  } | null,
): FormTemplate | null {
  if (!specsTemplate) return null;
  try {
    const parsed = JSON.parse(specsTemplate.fieldsJson) as unknown;
    if (!Array.isArray(parsed)) return null;
    return {
      version: specsTemplate.version,
      layout: clampTemplateColumns(specsTemplate.layout),
      fields: parsed as FormFieldDefinition[],
      updatedAt: specsTemplate.updatedAt,
      updatedBy: specsTemplate.updatedBy,
    };
  } catch {
    return null;
  }
}

export function parseValuesFromSpecs(
  customSpecs?: { valuesJson: string } | null,
): FormValues {
  if (!customSpecs?.valuesJson) return {};
  try {
    const parsed = JSON.parse(customSpecs.valuesJson) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as FormValues;
  } catch {
    return {};
  }
}
