import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useBusyItemAction } from "@/hooks/use-busy-item-action";
import { unarchiveSuccessToast } from "@/lib/archiveToasts";
import { getErrorMessage } from "@/lib/workshop";
import { toast } from "sonner";
import type { ArchiveEntry, TrashRow } from "../types";

export function useTrashOperations() {
  const { busyId, run: runArchive } = useBusyItemAction();
  const { busyId: trashBusyId, run: runTrash } = useBusyItemAction();
  const [trashDeleting, setTrashDeleting] = useState<TrashRow | null>(null);
  const [trashOpen, setTrashOpen] = useState<TrashRow | null>(null);

  const unarchiveIncident = useMutation(api.incidents.unarchive);
  const unarchiveRequest = useMutation(api.partRequests.unarchive);
  const archiveIncident = useMutation(api.incidents.archive);
  const archiveRequest = useMutation(api.partRequests.archive);
  const restoreIncident = useMutation(api.incidents.restore);
  const deleteIncident = useMutation(api.incidents.deleteNow);
  const restoreRequest = useMutation(api.partRequests.restore);
  const deleteRequest = useMutation(api.partRequests.deleteNow);

  const handleRestore = async (entry: ArchiveEntry) => {
    await runArchive(
      entry.id,
      async () => {
        if (entry.kind === "incident") {
          await unarchiveIncident({ incidentId: entry.id });
        } else {
          await unarchiveRequest({ requestId: entry.id });
        }
      },
      {
        onSuccess: () => {
          unarchiveSuccessToast({
            reference: entry.reference,
            onUndo: async () => {
              try {
                if (entry.kind === "incident") {
                  await archiveIncident({ incidentId: entry.id });
                } else {
                  await archiveRequest({ requestId: entry.id });
                }
                toast.success(`${entry.reference} vuelve al archivo`);
              } catch (error) {
                toast.error(getErrorMessage(error));
              }
            },
          });
        },
      },
    );
  };

  const handleTrashRestore = async (row: TrashRow) => {
    await runTrash(
      row.item.id,
      async () => {
        if (row.kind === "incident") {
          await restoreIncident({ incidentId: row.item.id });
        } else {
          await restoreRequest({ requestId: row.item.id });
        }
      },
      {
        onSuccess: () => {
          const queueLabel =
            row.kind === "incident" ? "cola de incidencias" : "cola de peticiones";
          toast.success(
            row.item.archived
              ? `${row.item.reference} vuelve al archivo`
              : `${row.item.reference} vuelve a la ${queueLabel}`,
          );
        },
      },
    );
  };

  const handleTrashDelete = async () => {
    if (!trashDeleting) return;
    await runTrash(
      trashDeleting.item.id,
      async () => {
        if (trashDeleting.kind === "incident") {
          await deleteIncident({ incidentId: trashDeleting.item.id });
        } else {
          await deleteRequest({ requestId: trashDeleting.item.id });
        }
      },
      {
        onSuccess: () => {
          toast.success(`${trashDeleting.item.reference} borrada definitivamente`);
          setTrashDeleting(null);
        },
      },
    );
  };

  return {
    busyId,
    trashBusyId,
    trashDeleting,
    setTrashDeleting,
    trashOpen,
    setTrashOpen,
    handleRestore,
    handleTrashRestore,
    handleTrashDelete,
  };
}
