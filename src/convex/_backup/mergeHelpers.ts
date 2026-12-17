import type { BackupTableName, WorkshopBackupPayload } from "../../lib/backup";
import {
  allocateNextCode,
  mergeFieldsFillEmpty,
  normalizeIdentityText,
  parseSequentialCode,
  type MergeDecisionKind,
} from "../../lib/backupMerge";

export interface MergeDecisionInput {
  table: string;
  oldId: string;
  decision: MergeDecisionKind;
  targetId?: string;
}

const TABLE_PROTECTED_FIELDS: Partial<Record<BackupTableName, ReadonlySet<string>>> = {
  roles: new Set(["key", "kind"]),
  equipment: new Set(["code"]),
  spareParts: new Set(["code", "stock", "reservedStock"]),
};

export function protectedFieldsForTable(
  table: BackupTableName,
): ReadonlySet<string> {
  return TABLE_PROTECTED_FIELDS[table] ?? new Set();
}

export function buildDecisionMap(
  decisions: readonly MergeDecisionInput[],
): Map<string, MergeDecisionInput> {
  const map = new Map<string, MergeDecisionInput>();
  for (const item of decisions) {
    map.set(`${item.table}::${item.oldId}`, item);
  }
  return map;
}

export interface PreparedMergeData {
  tables: WorkshopBackupPayload["tables"];
  maxNumberByPrefix: Record<string, number>;
}

/**
 * Prepara las filas de las tablas seleccionadas para el merge:
 * - Omite filas marcadas como `skip`
 * - Renumera `code` / `reference` que colisionen con destino cuando se crean como nuevas
 * - Registra el máximo número usado por prefijo para actualizar `referenceCounters`
 */
export function prepareMergeTables(
  effectiveTables: readonly BackupTableName[],
  backupTables: WorkshopBackupPayload["tables"],
  targetTables: Partial<Record<BackupTableName, Array<Record<string, unknown>>>>,
  decisionMap: ReadonlyMap<string, MergeDecisionInput>,
): PreparedMergeData {
  const tables: WorkshopBackupPayload["tables"] = {};
  const maxNumberByPrefix: Record<string, number> = {};

  const recordMax = (codeOrRef: string) => {
    const parsed = parseSequentialCode(codeOrRef);
    if (!parsed) return;
    const key = parsed.prefix.replace(/-$/, "").toUpperCase();
    const prev = maxNumberByPrefix[key] ?? 0;
    if (parsed.num > prev) maxNumberByPrefix[key] = parsed.num;
  };

  for (const table of effectiveTables) {
    const sourceRows = backupTables[table] ?? [];
    if (sourceRows.length === 0) continue;

    const targetRows = targetTables[table] ?? [];
    const usedCodes = new Set<string>();
    const usedRefs = new Set<string>();
    for (const t of targetRows) {
      if (typeof t.code === "string" && t.code.trim()) {
        usedCodes.add(normalizeIdentityText(t.code));
      }
      if (typeof t.reference === "string" && t.reference.trim()) {
        usedRefs.add(normalizeIdentityText(t.reference));
      }
    }

    const nextRows: Array<Record<string, unknown>> = [];
    for (const row of sourceRows) {
      const oldId = typeof row._id === "string" ? row._id : "";
      const decision = decisionMap.get(`${table}::${oldId}`);
      if (decision?.decision === "skip") continue;

      if (decision?.decision === "unify" && decision.targetId) {
        nextRows.push(row);
        continue;
      }

      const clone = { ...row };
      if (
        (table === "equipment" || table === "spareParts") &&
        typeof clone.code === "string" &&
        clone.code.trim()
      ) {
        const norm = normalizeIdentityText(clone.code);
        if (usedCodes.has(norm)) {
          const nextCode = allocateNextCode(
            clone.code,
            usedCodes,
            table === "equipment" ? "EQ-" : "REP-",
          );
          clone.code = nextCode;
          recordMax(nextCode);
        } else {
          usedCodes.add(norm);
        }
      }

      if (
        (table === "incidents" ||
          table === "partRequests" ||
          table === "purchaseRequests" ||
          table === "purchaseOrders" ||
          table === "receptions") &&
        typeof clone.reference === "string" &&
        clone.reference.trim()
      ) {
        const norm = normalizeIdentityText(clone.reference);
        if (usedRefs.has(norm)) {
          const nextRef = allocateNextCode(clone.reference, usedRefs);
          clone.reference = nextRef;
          recordMax(nextRef);
        } else {
          usedRefs.add(norm);
        }
      }

      nextRows.push(clone);
    }

    if (nextRows.length > 0) {
      tables[table] = nextRows;
    }
  }

  return { tables, maxNumberByPrefix };
}

export { mergeFieldsFillEmpty };
