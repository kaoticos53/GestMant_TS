import { useState } from "react";
import { toast } from "sonner";

/**
 * Estado y acciones reutilizables para selección múltiple y archivado en lote
 * de colas del taller (incidencias, peticiones, etc.).
 */
export function useBulkArchiveSelection<TId extends string>({
  archiveOne,
  singularLabel,
  pluralLabel,
}: {
  archiveOne: (id: TId) => Promise<unknown>;
  singularLabel: string;
  pluralLabel: string;
}) {
  const [selectedIds, setSelectedIds] = useState<Set<TId>>(() => new Set());
  const [bulkArchiving, setBulkArchiving] = useState(false);

  const toggleSelect = (id: TId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const removeSelectedId = (id: TId) => {
    setSelectedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleBulkArchive = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkArchiving(true);
    try {
      const results = await Promise.allSettled(ids.map((id) => archiveOne(id)));
      let ok = 0;
      const failedIds = new Set<TId>();
      results.forEach((res, idx) => {
        if (res.status === "fulfilled") {
          ok += 1;
        } else {
          failedIds.add(ids[idx]);
        }
      });
      setSelectedIds(failedIds);
      if (ok > 0) {
        toast.success(
          ok === 1
            ? `1 ${singularLabel} archivada`
            : `${ok} ${pluralLabel} archivadas`,
        );
      }
      if (failedIds.size > 0) {
        toast.error(
          `${failedIds.size} ${singularLabel}(s) no se pudieron archivar`,
        );
      }
    } finally {
      setBulkArchiving(false);
    }
  };

  return {
    selectedIds,
    bulkArchiving,
    toggleSelect,
    removeSelectedId,
    clearSelection,
    handleBulkArchive,
  };
}
