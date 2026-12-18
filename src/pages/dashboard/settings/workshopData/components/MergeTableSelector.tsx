import { Button } from "@/components/ui/button";
import { BACKUP_TABLES, type BackupTableName } from "@/lib/backup";
import {
  MERGE_PRESETS,
  MERGE_TABLE_LABELS,
  resolveMergeSelection,
  type MergePresetId,
} from "@/lib/backupMerge";
import { Loader2, SearchCheck } from "lucide-react";

interface MergeTableSelectorProps {
  preset: MergePresetId;
  selectedTables: ReadonlySet<BackupTableName>;
  unlinkedOptional: ReadonlySet<BackupTableName>;
  tableCounts: Partial<Record<BackupTableName, number>>;
  analyzing: boolean;
  disabled: boolean;
  onSelectPreset: (presetId: MergePresetId) => void;
  onToggleTable: (table: BackupTableName) => void;
  onAnalyze: () => void;
}

export function MergeTableSelector({
  preset,
  selectedTables,
  unlinkedOptional,
  tableCounts,
  analyzing,
  disabled,
  onSelectPreset,
  onToggleTable,
  onAnalyze,
}: MergeTableSelectorProps) {
  const resolved = resolveMergeSelection(selectedTables, unlinkedOptional);
  const effectiveSet = new Set(resolved.effectiveTables);
  const visibleTables = BACKUP_TABLES.filter(
    (table) => (tableCounts[table] ?? 0) > 0 || effectiveSet.has(table),
  );

  return (
    <div className="space-y-3 text-xs">
      <div className="space-y-1.5">
        <p className="font-medium">Perfil de fusión</p>
        <div className="flex flex-wrap gap-1.5">
          {MERGE_PRESETS.map((item) => {
            const active = preset === item.id;
            return (
              <Button
                key={item.id}
                type="button"
                size="sm"
                variant={active ? "default" : "outline"}
                className="h-7 px-2.5 text-[11px]"
                disabled={disabled || analyzing}
                onClick={() => onSelectPreset(item.id)}
              >
                {item.label}
              </Button>
            );
          })}
        </div>
        <p className="text-muted-foreground">
          {MERGE_PRESETS.find((p) => p.id === preset)?.description}
        </p>
      </div>

      <div className="space-y-1.5">
        <p className="font-medium">
          Tablas incluidas ({resolved.effectiveTables.length})
        </p>
        <div className="max-h-44 overflow-y-auto rounded-md border p-2 space-y-1">
          {visibleTables.map((table) => {
            const count = tableCounts[table] ?? 0;
            const isLocked = resolved.lockedRequired.has(table);
            const isAutoOptional = resolved.autoIncludedOptional.has(table);
            const isChecked = effectiveSet.has(table);

            return (
              <label
                key={table}
                className="flex items-center justify-between gap-2 rounded px-1.5 py-1 hover:bg-muted/50 cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    disabled={disabled || analyzing || isLocked}
                    onChange={() => onToggleTable(table)}
                    className="size-3.5 accent-primary"
                  />
                  <span className="truncate">{MERGE_TABLE_LABELS[table]}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0 text-[10px] text-muted-foreground">
                  {isLocked && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-700 dark:text-amber-300">
                      Obligatoria
                    </span>
                  )}
                  {!isLocked && isAutoOptional && (
                    <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-blue-700 dark:text-blue-300">
                      Opcional
                    </span>
                  )}
                  <span>{count}</span>
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="w-full"
        disabled={
          disabled || analyzing || resolved.effectiveTables.length === 0
        }
        onClick={onAnalyze}
      >
        {analyzing ? (
          <Loader2 className="mr-2 size-3.5 animate-spin" />
        ) : (
          <SearchCheck className="mr-2 size-3.5" />
        )}
        Analizar conflictos y dependencias
      </Button>
    </div>
  );
}
