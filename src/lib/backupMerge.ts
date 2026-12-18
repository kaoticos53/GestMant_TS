/**
 * Dominio puro para fusión selectiva (merge) de copias de seguridad
 * (sin dependencias de React ni Convex).
 */

import {
  BACKUP_TABLES,
  type BackupTableName,
  type WorkshopBackupPayload,
} from "./backup";

export type MergeDecisionKind = "unify" | "create_new" | "skip";

export type MergePresetId =
  | "catalogs_and_models"
  | "equipment_with_catalogs"
  | "inventory"
  | "all_except_incidents"
  | "custom";

export interface MergePreset {
  id: MergePresetId;
  label: string;
  description: string;
  tables: readonly BackupTableName[];
  unlinkedOptional?: readonly BackupTableName[];
}

export interface TableDependencies {
  required: readonly BackupTableName[];
  optional: readonly BackupTableName[];
}

export const BACKUP_TABLE_DEPENDENCIES: Record<
  BackupTableName,
  TableDependencies
> = {
  roles: { required: [], optional: [] },
  catalogs: { required: [], optional: [] },
  equipmentModels: { required: [], optional: ["catalogs"] },
  equipment: { required: [], optional: ["equipmentModels", "catalogs"] },
  spareParts: {
    required: [],
    optional: ["catalogs", "equipment", "equipmentModels"],
  },
  incidents: {
    required: [],
    optional: ["equipment", "catalogs", "maintenanceRecords"],
  },
  incidentDocuments: { required: ["incidents"], optional: [] },
  incidentDocumentLog: {
    required: ["incidents", "incidentDocuments"],
    optional: [],
  },
  partRequests: {
    required: [],
    optional: ["equipment", "incidents", "spareParts"],
  },
  requestDecisions: { required: ["partRequests"], optional: [] },
  purchaseRequests: {
    required: ["spareParts"],
    optional: ["partRequests", "catalogs", "purchaseOrders"],
  },
  purchaseOrders: {
    required: ["spareParts", "purchaseRequests"],
    optional: ["catalogs", "partRequests"],
  },
  receptions: {
    required: ["purchaseOrders", "spareParts"],
    optional: ["catalogs", "purchaseRequests", "partRequests"],
  },
  maintenanceRecords: {
    required: ["equipment"],
    optional: ["partRequests"],
  },
  manuals: { required: [], optional: ["equipmentModels", "equipment"] },
  mailShares: { required: [], optional: [] },
  stockMovements: { required: ["spareParts"], optional: [] },
  equipmentMovements: { required: ["equipment"], optional: [] },
  notifications: { required: [], optional: ["incidents"] },
  messages: { required: [], optional: [] },
  referenceCounters: { required: [], optional: [] },
  appSettings: { required: [], optional: [] },
  publicStats: { required: [], optional: [] },
  storageSettings: { required: [], optional: [] },
  alertSettings: { required: [], optional: [] },
  auditAlertSettings: { required: [], optional: [] },
  reportSettings: { required: [], optional: [] },
  archiveSettings: { required: [], optional: [] },
  weeklyReports: { required: [], optional: [] },
};

export const MERGE_TABLE_LABELS: Record<BackupTableName, string> = {
  roles: "Roles y permisos",
  catalogs: "Catálogos (ubicaciones, proveedores, áreas)",
  equipmentModels: "Modelos de equipo",
  equipment: "Equipos",
  spareParts: "Repuestos",
  incidents: "Incidencias",
  incidentDocuments: "Documentos de incidencias",
  incidentDocumentLog: "Historial de documentos de incidencias",
  partRequests: "Peticiones de repuesto",
  requestDecisions: "Decisiones de peticiones",
  purchaseRequests: "Solicitudes de compra",
  purchaseOrders: "Órdenes de compra",
  receptions: "Recepciones de compra",
  maintenanceRecords: "Registros de mantenimiento",
  manuals: "Manuales",
  mailShares: "Copias de correo compartidas",
  stockMovements: "Movimientos de stock",
  equipmentMovements: "Movimientos de equipos",
  notifications: "Notificaciones",
  messages: "Mensajes internos",
  referenceCounters: "Contadores de referencia",
  appSettings: "Ajustes generales",
  publicStats: "Estadísticas públicas",
  storageSettings: "Ajustes de almacenamiento",
  alertSettings: "Ajustes de alertas",
  auditAlertSettings: "Ajustes de alertas de auditoría",
  reportSettings: "Ajustes de informes",
  archiveSettings: "Ajustes de archivo",
  weeklyReports: "Informes semanales",
};

const INCIDENT_RELATED_TABLES = new Set<BackupTableName>([
  "incidents",
  "incidentDocuments",
  "incidentDocumentLog",
  "notifications",
]);

export const MERGE_PRESETS: readonly MergePreset[] = [
  {
    id: "catalogs_and_models",
    label: "Solo catálogos y modelos",
    description: "Ubicaciones, proveedores, áreas y catálogo de modelos.",
    tables: ["catalogs", "equipmentModels"],
  },
  {
    id: "equipment_with_catalogs",
    label: "Equipos y sus catálogos",
    description: "Equipos, modelos, catálogos asociados y manuales.",
    tables: ["catalogs", "equipmentModels", "equipment", "manuals"],
  },
  {
    id: "inventory",
    label: "Inventario completo",
    description: "Catálogos, modelos, equipos, manuales y repuestos.",
    tables: [
      "catalogs",
      "equipmentModels",
      "equipment",
      "manuals",
      "spareParts",
    ],
  },
  {
    id: "all_except_incidents",
    label: "Todo excepto incidencias",
    description:
      "Maestros, peticiones, compras y mantenimientos, desvinculados de incidencias.",
    tables: BACKUP_TABLES.filter((t) => !INCIDENT_RELATED_TABLES.has(t)),
    unlinkedOptional: ["incidents"],
  },
  {
    id: "custom",
    label: "Personalizado",
    description: "Elige exactamente qué tablas fusionar.",
    tables: [],
  },
];

export interface ResolvedMergeSelection {
  effectiveTables: BackupTableName[];
  lockedRequired: Set<BackupTableName>;
  autoIncludedOptional: Set<BackupTableName>;
}

/**
 * Calcula el cierre transitivo de dependencias obligatorias y opcionales.
 * Las tablas en `unlinkedOptional` no se arrastran por dependencias opcionales
 * (sus referencias se desvincularán durante la fusión).
 */
export function resolveMergeSelection(
  selectedTables: ReadonlySet<BackupTableName>,
  unlinkedOptional: ReadonlySet<BackupTableName> = new Set(),
): ResolvedMergeSelection {
  const effective = new Set<BackupTableName>(selectedTables);
  const lockedRequired = new Set<BackupTableName>();
  const autoIncludedOptional = new Set<BackupTableName>();

  let changed = true;
  while (changed) {
    changed = false;
    for (const table of effective) {
      const deps = BACKUP_TABLE_DEPENDENCIES[table];
      for (const req of deps.required) {
        lockedRequired.add(req);
        if (!effective.has(req)) {
          effective.add(req);
          changed = true;
        }
      }
      for (const opt of deps.optional) {
        if (unlinkedOptional.has(opt)) continue;
        if (!effective.has(opt)) {
          effective.add(opt);
          autoIncludedOptional.add(opt);
          changed = true;
        }
      }
    }
  }

  return {
    effectiveTables: BACKUP_TABLES.filter((t) => effective.has(t)),
    lockedRequired,
    autoIncludedOptional,
  };
}

export function normalizeIdentityText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export interface ParsedSequentialCode {
  prefix: string;
  num: number;
  width: number;
}

const SEQUENTIAL_CODE_RE = /^([A-Za-z-]+?)(\d+)$/;

export function parseSequentialCode(code: string): ParsedSequentialCode | null {
  const trimmed = code.trim();
  const match = SEQUENTIAL_CODE_RE.exec(trimmed);
  if (!match) return null;
  const prefix = match[1]!;
  const digits = match[2]!;
  const num = Number.parseInt(digits, 10);
  if (!Number.isFinite(num)) return null;
  return { prefix, num, width: digits.length };
}

export function formatSequentialCode(
  prefix: string,
  num: number,
  width = 4,
): string {
  return `${prefix}${String(num).padStart(width, "0")}`;
}

export function allocateNextCode(
  templateCode: string,
  usedCodes: Set<string>,
  fallbackPrefix = "IMP-",
): string {
  const parsed = parseSequentialCode(templateCode);
  const prefix = parsed?.prefix ?? fallbackPrefix;
  const width = parsed?.width ?? 4;
  let candidate = (parsed?.num ?? 0) + 1;
  while (usedCodes.has(formatSequentialCode(prefix, candidate, width).toLowerCase())) {
    candidate += 1;
  }
  const formatted = formatSequentialCode(prefix, candidate, width);
  usedCodes.add(formatted.toLowerCase());
  return formatted;
}

const ALWAYS_PROTECTED_FIELDS = new Set<string>([
  "_id",
  "_creationTime",
  "createdAt",
]);

/**
 * Devuelve únicamente los campos de `sourceDoc` que están vacíos en `targetDoc`
 * y no están en `protectedFields` (como `code`, `stock` o `reservedStock`).
 */
export function mergeFieldsFillEmpty(
  targetDoc: Record<string, unknown>,
  sourceDoc: Record<string, unknown>,
  protectedFields: ReadonlySet<string> = new Set(),
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(sourceDoc)) {
    if (ALWAYS_PROTECTED_FIELDS.has(key) || protectedFields.has(key)) continue;
    if (value === undefined || value === null || value === "") continue;
    const current = targetDoc[key];
    const isEmpty =
      current === undefined ||
      current === null ||
      (typeof current === "string" && current.trim() === "");
    if (isEmpty) {
      patch[key] = value;
    }
  }
  return patch;
}

export interface MergeConflictItem {
  table: BackupTableName;
  oldId: string;
  targetId: string;
  kind: "matched" | "code_collision" | "idempotent";
  defaultDecision: MergeDecisionKind;
  sourceLabel: string;
  targetLabel: string;
  collidingCode?: string;
  proposedCode?: string;
  reason: string;
}

export interface MergeTableSummary {
  table: BackupTableName;
  label: string;
  totalInBackup: number;
  newCount: number;
  matchedCount: number;
  collisionCount: number;
  renumberedCount: number;
  skippedCount: number;
}

export interface MergePlan {
  effectiveTables: BackupTableName[];
  items: MergeConflictItem[];
  summaries: MergeTableSummary[];
}

function rowLabel(table: BackupTableName, row: Record<string, unknown>): string {
  const code = typeof row.code === "string" ? row.code : "";
  const ref = typeof row.reference === "string" ? row.reference : "";
  const name = typeof row.name === "string" ? row.name : "";
  const title = typeof row.title === "string" ? row.title : "";
  const model = typeof row.model === "string" ? row.model : "";
  const serial = typeof row.serialNumber === "string" ? row.serialNumber : "";
  if (table === "equipment") {
    const parts = [code || "Sin código", model || name, serial ? `S/N ${serial}` : ""]
      .filter(Boolean);
    return parts.join(" · ");
  }
  if (table === "equipmentModels") {
    const brand = typeof row.brand === "string" ? row.brand : "";
    return [brand, model, name].filter(Boolean).join(" · ") || "Modelo";
  }
  return [ref || code, title || name].filter(Boolean).join(" · ") || String(row._id ?? table);
}

/**
 * Analiza las tablas seleccionadas de la copia frente a las filas actuales
 * del taller destino y construye el plan de emparejamientos, colisiones y
 * renumeraciones para revisión previa.
 */
export function detectMergePlan(
  effectiveTables: readonly BackupTableName[],
  backupTables: WorkshopBackupPayload["tables"],
  targetTables: Partial<Record<BackupTableName, Array<Record<string, unknown>>>>,
): MergePlan {
  const items: MergeConflictItem[] = [];
  const summaries: MergeTableSummary[] = [];

  for (const table of effectiveTables) {
    const sourceRows = backupTables[table] ?? [];
    const targetRows = targetTables[table] ?? [];
    if (sourceRows.length === 0) continue;

    let newCount = 0;
    let matchedCount = 0;
    let collisionCount = 0;
    let renumberedCount = 0;
    let skippedCount = 0;

    if (table === "roles") {
      const byKey = new Map<string, Record<string, unknown>>();
      for (const t of targetRows) {
        const k = normalizeIdentityText(t.key);
        if (k) byKey.set(k, t);
      }
      for (const s of sourceRows) {
        const oldId = String(s._id ?? "");
        const k = normalizeIdentityText(s.key);
        const match = k ? byKey.get(k) : undefined;
        if (match) {
          matchedCount += 1;
          items.push({
            table,
            oldId,
            targetId: String(match._id),
            kind: "matched",
            defaultDecision: "unify",
            sourceLabel: rowLabel(table, s),
            targetLabel: rowLabel(table, match),
            reason: `Misma clave de rol (${String(s.key)})`,
          });
        } else {
          newCount += 1;
        }
      }
    } else if (table === "catalogs") {
      const byKey = new Map<string, Record<string, unknown>>();
      for (const t of targetRows) {
        const kind = normalizeIdentityText(t.kind ?? t.type);
        const normName = normalizeIdentityText(t.normalized || t.name);
        if (kind && normName) byKey.set(`${kind}::${normName}`, t);
      }
      for (const s of sourceRows) {
        const oldId = String(s._id ?? "");
        const kind = normalizeIdentityText(s.kind ?? s.type);
        const normName = normalizeIdentityText(s.normalized || s.name);
        const key = `${kind}::${normName}`;
        const match = kind && normName ? byKey.get(key) : undefined;
        if (match) {
          matchedCount += 1;
          items.push({
            table,
            oldId,
            targetId: String(match._id),
            kind: "matched",
            defaultDecision: "unify",
            sourceLabel: rowLabel(table, s),
            targetLabel: rowLabel(table, match),
            reason: `Mismo catálogo (${String(s.kind ?? s.type ?? "")})`,
          });
        } else {
          newCount += 1;
        }
      }
    } else if (table === "equipmentModels") {
      const byBrandModel = new Map<string, Record<string, unknown>>();
      const byModelName = new Map<string, Record<string, unknown>>();
      for (const t of targetRows) {
        const brand = normalizeIdentityText(t.brand);
        const model = normalizeIdentityText(t.model);
        const name = normalizeIdentityText(t.name);
        if (brand && model) byBrandModel.set(`${brand}::${model}`, t);
        if (model && name) byModelName.set(`${model}::${name}`, t);
      }
      for (const s of sourceRows) {
        const oldId = String(s._id ?? "");
        const brand = normalizeIdentityText(s.brand);
        const model = normalizeIdentityText(s.model);
        const name = normalizeIdentityText(s.name);
        const match =
          (brand && model ? byBrandModel.get(`${brand}::${model}`) : undefined) ??
          (model && name ? byModelName.get(`${model}::${name}`) : undefined);
        if (match) {
          matchedCount += 1;
          items.push({
            table,
            oldId,
            targetId: String(match._id),
            kind: "matched",
            defaultDecision: "unify",
            sourceLabel: rowLabel(table, s),
            targetLabel: rowLabel(table, match),
            reason: brand ? "Misma marca y modelo" : "Mismo modelo y nombre",
          });
        } else {
          newCount += 1;
        }
      }
    } else if (table === "equipment") {
      const byModelSerial = new Map<string, Record<string, unknown>>();
      const byCode = new Map<string, Record<string, unknown>>();
      const usedCodes = new Set<string>();
      for (const t of targetRows) {
        const model = normalizeIdentityText(t.model);
        const serial = normalizeIdentityText(t.serialNumber);
        const code = normalizeIdentityText(t.code);
        if (model && serial) byModelSerial.set(`${model}::${serial}`, t);
        if (code) {
          byCode.set(code, t);
          usedCodes.add(code);
        }
      }
      for (const s of sourceRows) {
        const oldId = String(s._id ?? "");
        const model = normalizeIdentityText(s.model);
        const serial = normalizeIdentityText(s.serialNumber);
        const code = normalizeIdentityText(s.code);
        const serialMatch =
          model && serial ? byModelSerial.get(`${model}::${serial}`) : undefined;
        if (serialMatch) {
          matchedCount += 1;
          items.push({
            table,
            oldId,
            targetId: String(serialMatch._id),
            kind: "matched",
            defaultDecision: "unify",
            sourceLabel: rowLabel(table, s),
            targetLabel: rowLabel(table, serialMatch),
            reason: "Mismo modelo y número de serie",
          });
          continue;
        }
        const codeMatch = code ? byCode.get(code) : undefined;
        if (codeMatch) {
          collisionCount += 1;
          const proposedCode = allocateNextCode(String(s.code), usedCodes, "EQ-");
          items.push({
            table,
            oldId,
            targetId: String(codeMatch._id),
            kind: "code_collision",
            defaultDecision: "create_new",
            sourceLabel: rowLabel(table, s),
            targetLabel: rowLabel(table, codeMatch),
            collidingCode: String(s.code),
            proposedCode,
            reason: "Mismo código interno pero distinto equipo/serie",
          });
        } else {
          if (code) usedCodes.add(code);
          newCount += 1;
        }
      }
    } else if (table === "spareParts") {
      const byPartNumber = new Map<string, Record<string, unknown>>();
      const byCode = new Map<string, Record<string, unknown>>();
      const usedCodes = new Set<string>();
      for (const t of targetRows) {
        const partNumber = normalizeIdentityText(t.partNumber);
        const code = normalizeIdentityText(t.code);
        if (partNumber) byPartNumber.set(partNumber, t);
        if (code) {
          byCode.set(code, t);
          usedCodes.add(code);
        }
      }
      for (const s of sourceRows) {
        const oldId = String(s._id ?? "");
        const partNumber = normalizeIdentityText(s.partNumber);
        const code = normalizeIdentityText(s.code);
        const pnMatch = partNumber ? byPartNumber.get(partNumber) : undefined;
        if (pnMatch) {
          matchedCount += 1;
          items.push({
            table,
            oldId,
            targetId: String(pnMatch._id),
            kind: "matched",
            defaultDecision: "unify",
            sourceLabel: rowLabel(table, s),
            targetLabel: rowLabel(table, pnMatch),
            reason: `Misma referencia de fabricante (${String(s.partNumber)})`,
          });
          continue;
        }
        const codeMatch = code ? byCode.get(code) : undefined;
        if (codeMatch) {
          const sameName =
            normalizeIdentityText(s.name) ===
            normalizeIdentityText(codeMatch.name);
          if (sameName) {
            matchedCount += 1;
            items.push({
              table,
              oldId,
              targetId: String(codeMatch._id),
              kind: "matched",
              defaultDecision: "unify",
              sourceLabel: rowLabel(table, s),
              targetLabel: rowLabel(table, codeMatch),
              reason: "Mismo código y nombre",
            });
          } else {
            collisionCount += 1;
            const proposedCode = allocateNextCode(
              String(s.code),
              usedCodes,
              "REP-",
            );
            items.push({
              table,
              oldId,
              targetId: String(codeMatch._id),
              kind: "code_collision",
              defaultDecision: "create_new",
              sourceLabel: rowLabel(table, s),
              targetLabel: rowLabel(table, codeMatch),
              collidingCode: String(s.code),
              proposedCode,
              reason: "Mismo código pero distinto repuesto",
            });
          }
        } else {
          if (code) usedCodes.add(code);
          newCount += 1;
        }
      }
    } else if (
      table === "incidents" ||
      table === "partRequests" ||
      table === "purchaseRequests" ||
      table === "purchaseOrders" ||
      table === "receptions"
    ) {
      const byRef = new Map<string, Record<string, unknown>>();
      const usedRefs = new Set<string>();
      for (const t of targetRows) {
        const ref = normalizeIdentityText(t.reference);
        if (ref) {
          byRef.set(ref, t);
          usedRefs.add(ref);
        }
      }
      for (const s of sourceRows) {
        const oldId = String(s._id ?? "");
        const ref = normalizeIdentityText(s.reference);
        const match = ref ? byRef.get(ref) : undefined;
        if (match) {
          const sameCreatedAt =
            typeof s.createdAt === "number" &&
            s.createdAt === match.createdAt &&
            normalizeIdentityText(s.title ?? s.description ?? "") ===
              normalizeIdentityText(match.title ?? match.description ?? "");
          if (sameCreatedAt) {
            skippedCount += 1;
            items.push({
              table,
              oldId,
              targetId: String(match._id),
              kind: "idempotent",
              defaultDecision: "skip",
              sourceLabel: rowLabel(table, s),
              targetLabel: rowLabel(table, match),
              reason: "Registro idéntico ya presente en destino",
            });
          } else {
            renumberedCount += 1;
            allocateNextCode(String(s.reference), usedRefs);
          }
        } else {
          if (ref) usedRefs.add(ref);
          newCount += 1;
        }
      }
    } else {
      newCount = sourceRows.length;
    }

    summaries.push({
      table,
      label: MERGE_TABLE_LABELS[table],
      totalInBackup: sourceRows.length,
      newCount,
      matchedCount,
      collisionCount,
      renumberedCount,
      skippedCount,
    });
  }

  return {
    effectiveTables: [...effectiveTables],
    items,
    summaries,
  };
}
