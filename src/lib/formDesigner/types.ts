export const FORM_DESIGNER_MAX_JSON_BYTES = 64 * 1024;
export const FORM_KEY_REGEX = /^[a-z][a-z0-9_]{0,63}$/;
export const FORM_PATTERN_MAX_LENGTH = 128;

export type FormScalarFieldType =
  | "text"
  | "textarea"
  | "number"
  | "select"
  | "multiselect"
  | "boolean"
  | "date"
  | "url"
  | "email"
  | "ip"
  | "mac";

export type FormFieldType = FormScalarFieldType | "section" | "repeater";

export type FormFieldWidth = "full" | "half";

export type FormVisibilityOperator = "equals" | "notEquals" | "isTruthy";

export interface FormVisibilityCondition {
  fieldKey: string;
  operator: FormVisibilityOperator;
  value?: string | number | boolean;
}

export interface FormSelectOption {
  value: string;
  label: string;
}

export interface FormFieldBase {
  id: string;
  key: string;
  label: string;
  helpText?: string;
  required?: boolean;
  width?: FormFieldWidth;
  colSpan?: number;
  colStart?: number;
  visibleWhen?: FormVisibilityCondition;
}

export interface TextFormField extends FormFieldBase {
  type: "text";
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  patternMessage?: string;
  placeholder?: string;
  defaultValue?: string;
}

export interface TextareaFormField extends FormFieldBase {
  type: "textarea";
  minLength?: number;
  maxLength?: number;
  rows?: number;
  placeholder?: string;
  defaultValue?: string;
}

export interface NumberFormField extends FormFieldBase {
  type: "number";
  min?: number;
  max?: number;
  step?: number;
  decimals?: number;
  unit?: string;
  placeholder?: string;
  defaultValue?: number;
}

export interface SelectFormField extends FormFieldBase {
  type: "select";
  options: FormSelectOption[];
  placeholder?: string;
  defaultValue?: string;
}

export interface MultiSelectFormField extends FormFieldBase {
  type: "multiselect";
  options: FormSelectOption[];
  minItems?: number;
  maxItems?: number;
  defaultValue?: string[];
}

export interface BooleanFormField extends FormFieldBase {
  type: "boolean";
  trueLabel?: string;
  falseLabel?: string;
  defaultValue?: boolean;
}

export interface DateFormField extends FormFieldBase {
  type: "date";
  minDate?: string;
  maxDate?: string;
  defaultValue?: string;
}

export interface UrlFormField extends FormFieldBase {
  type: "url";
  placeholder?: string;
  defaultValue?: string;
}

export interface EmailFormField extends FormFieldBase {
  type: "email";
  placeholder?: string;
  defaultValue?: string;
}

export type IpVersionOption = "ipv4" | "ipv6" | "both";

export interface IpFormField extends FormFieldBase {
  type: "ip";
  ipVersion?: IpVersionOption;
  allowCidr?: boolean;
  placeholder?: string;
  defaultValue?: string;
}

export type MacSeparator = ":" | "-";

export interface MacFormField extends FormFieldBase {
  type: "mac";
  separator?: MacSeparator;
  placeholder?: string;
  defaultValue?: string;
}

export type FormScalarFieldDefinition =
  | TextFormField
  | TextareaFormField
  | NumberFormField
  | SelectFormField
  | MultiSelectFormField
  | BooleanFormField
  | DateFormField
  | UrlFormField
  | EmailFormField
  | IpFormField
  | MacFormField;

export interface SectionFormField {
  id: string;
  key: string;
  type: "section";
  label: string;
  description?: string;
  colSpan?: number;
  colStart?: number;
}

export type FormDataFieldDefinition =
  | FormScalarFieldDefinition
  | RepeaterFormField;

export interface RepeaterFormField extends FormFieldBase {
  type: "repeater";
  itemLabel?: string;
  addButtonLabel?: string;
  minItems?: number;
  maxItems?: number;
  fields: FormDataFieldDefinition[];
}

export type FormFieldDefinition =
  | FormScalarFieldDefinition
  | SectionFormField
  | RepeaterFormField;

export interface FormTemplate {
  version: number;
  layout: number;
  fields: FormFieldDefinition[];
  updatedAt?: number;
  updatedBy?: string;
}

export type FormScalarValue = string | number | boolean | string[];
export type FormRepeaterRow = { [key: string]: FormValue };
export type FormValue = FormScalarValue | FormRepeaterRow[];
export type FormValues = Record<string, FormValue>;
export type FormValidationErrors = Record<string, string>;

export interface StoredCustomSpecs {
  templateVersion: number;
  values: FormValues;
  updatedAt?: number;
  updatedBy?: string;
}
