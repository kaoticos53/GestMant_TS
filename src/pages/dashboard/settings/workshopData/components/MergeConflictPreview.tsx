import { InlineNotice } from "@/components/InlineNotice";
import type {
  MergeConflictItem,
  MergeDecisionKind,
  MergePlan,
} from "@/lib/backupMerge";

interface MergeConflictPreviewProps {
  plan: MergePlan;
  decisions: Record<string, MergeDecisionKind>;
  disabled: boolean;
  onChangeDecision: (
    table: MergeConflictItem["table"],
    oldId: string,
    decision: MergeDecisionKind,
  ) => void;
}

function decisionKey(table: string, oldId: string): string {
  return `${table}::${oldId}`;
}

export function MergeConflictPreview({
  plan,
  decisions,
  disabled,
  onChangeDecision,
}: MergeConflictPreviewProps) {
  const matched = plan.items.filter((i) => i.kind === "matched");
  const collisions = plan.items.filter((i) => i.kind === "code_collision");
  const idempotent = plan.items.filter((i) => i.kind === "idempotent");

  return (
    <div className="space-y-3 text-xs">
      <div className="rounded-md border bg-muted/20 p-2.5 space-y-1">
        <p className="font-medium">Resumen del análisis</p>
        <div className="max-h-28 overflow-y-auto space-y-0.5 text-[11px] text-muted-foreground">
          {plan.summaries.map((s) => (
            <div key={s.table} className="flex justify-between gap-2">
              <span className="truncate">{s.label}</span>
              <span className="shrink-0">
                {s.newCount > 0 ? `+${s.newCount} nuevos` : ""}
                {s.matchedCount > 0 ? ` · ${s.matchedCount} unif.` : ""}
                {s.collisionCount > 0 ? ` · ${s.collisionCount} colisiones` : ""}
                {s.renumberedCount > 0
                  ? ` · ${s.renumberedCount} renum.`
                  : ""}
                {s.skippedCount > 0 ? ` · ${s.skippedCount} omit.` : ""}
              </span>
            </div>
          ))}
        </div>
      </div>

      {collisions.length > 0 && (
        <div className="space-y-1.5">
          <p className="font-medium text-amber-700 dark:text-amber-300">
            Colisiones de código ({collisions.length})
          </p>
          <div className="max-h-36 overflow-y-auto rounded-md border p-2 space-y-2">
            {collisions.map((item) => {
              const key = decisionKey(item.table, item.oldId);
              const value = decisions[key] ?? item.defaultDecision;
              return (
                <div
                  key={key}
                  className="flex flex-col gap-1 border-b pb-1.5 last:border-b-0 last:pb-0"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium truncate">
                        Copia: {item.sourceLabel}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        Taller: {item.targetLabel} ({item.reason})
                      </p>
                    </div>
                    <select
                      aria-label={`Resolución para ${item.sourceLabel}`}
                      value={value}
                      disabled={disabled}
                      onChange={(e) =>
                        onChangeDecision(
                          item.table,
                          item.oldId,
                          e.target.value as MergeDecisionKind,
                        )
                      }
                      className="h-7 rounded border bg-background px-1.5 text-[11px]"
                    >
                      <option value="create_new">
                        Renumerar ({item.proposedCode ?? "nuevo"})
                      </option>
                      <option value="unify">Unificar con taller</option>
                      <option value="skip">Omitir</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {matched.length > 0 && (
        <div className="space-y-1.5">
          <p className="font-medium">
            Equivalentes detectados ({matched.length})
          </p>
          <div className="max-h-36 overflow-y-auto rounded-md border p-2 space-y-2">
            {matched.map((item) => {
              const key = decisionKey(item.table, item.oldId);
              const value = decisions[key] ?? item.defaultDecision;
              return (
                <div
                  key={key}
                  className="flex items-start justify-between gap-2 border-b pb-1.5 last:border-b-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">
                      {item.sourceLabel} ↔ {item.targetLabel}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {item.reason}
                    </p>
                  </div>
                  <select
                    aria-label={`Resolución para ${item.sourceLabel}`}
                    value={value}
                    disabled={disabled}
                    onChange={(e) =>
                      onChangeDecision(
                        item.table,
                        item.oldId,
                        e.target.value as MergeDecisionKind,
                      )
                    }
                    className="h-7 rounded border bg-background px-1.5 text-[11px] shrink-0"
                  >
                    <option value="unify">Unificar</option>
                    <option value="create_new">Importar aparte</option>
                    <option value="skip">Omitir</option>
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {idempotent.length > 0 && (
        <InlineNotice tone="info">
          <span>
            {idempotent.length} registros idénticos ya existen en el taller y se
            omitirán automáticamente.
          </span>
        </InlineNotice>
      )}
    </div>
  );
}
