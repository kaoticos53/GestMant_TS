import type {
  FormFieldDefinition,
  FormScalarFieldDefinition,
  FormTemplate,
  FormValue,
  FormValues,
} from "./types";

function makeLocalId(): string {
  return `fld_${Math.random().toString(36).slice(2, 10)}`;
}

export function createDefaultScalarValue(field: FormScalarFieldDefinition): FormValue | undefined {
  if (field.defaultValue !== undefined) return field.defaultValue;
  if (field.type === "boolean") return false;
  if (field.type === "multiselect") return [];
  return undefined;
}

export function buildInitialFormValues(
  template: FormTemplate,
  existing?: FormValues,
): FormValues {
  const result: FormValues = existing ? { ...existing } : {};

  for (const field of template.fields) {
    if (field.type === "section") continue;
    if (result[field.key] !== undefined) continue;

    if (field.type === "repeater") {
      result[field.key] = [];
      continue;
    }
    const def = createDefaultScalarValue(field);
    if (def !== undefined) {
      result[field.key] = def;
    }
  }

  return result;
}

export function partitionFormValues(
  template: FormTemplate,
  values: FormValues,
): {
  activeValues: FormValues;
  historicalValues: Record<string, FormValue>;
} {
  const templateKeys = new Set(
    template.fields.filter((f) => f.type !== "section").map((f) => f.key),
  );
  const activeValues: FormValues = {};
  const historicalValues: Record<string, FormValue> = {};

  for (const [key, value] of Object.entries(values)) {
    if (templateKeys.has(key)) {
      activeValues[key] = value;
    } else {
      historicalValues[key] = value;
    }
  }

  return { activeValues, historicalValues };
}

function cloneField(field: FormFieldDefinition): FormFieldDefinition {
  if (field.type === "repeater") {
    return {
      ...field,
      id: makeLocalId(),
      fields: field.fields.map(
        (sub) => cloneField(sub) as typeof field.fields[number],
      ),
    };
  }
  return { ...field, id: makeLocalId() };
}

export function cloneFormTemplate(template: FormTemplate): FormTemplate {
  return {
    version: 1,
    layout: template.layout,
    fields: template.fields.map(cloneField),
  };
}
