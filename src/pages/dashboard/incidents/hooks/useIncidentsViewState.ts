import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useBulkArchiveSelection } from "@/hooks/use-bulk-archive-selection";
import { getErrorMessage } from "@/lib/workshop";
import { archiveWithUndoToast, unarchiveSuccessToast } from "@/lib/archiveToasts";
import { useIncidentFilters } from "./useIncidentFilters";
import type { IncidentDoc } from "../types";

export function useIncidentsViewState({
  currentUserId = null,
  initialDetailId = null,
  initialFilter = "all",
  initialSearch = "",
  initialMineOnly = false,
  initialPriority = "all",
}: {
  currentUserId?: Id<"users"> | null;
  initialDetailId?: Id<"incidents"> | null;
  initialFilter?: import("@/lib/workshop").IncidentStatus | "all";
  initialSearch?: string;
  initialMineOnly?: boolean;
  initialPriority?: import("@/lib/workshop").IncidentPriority | "all";
} = {}) {
  const rawIncidents = useQuery(api.incidents.list, {});
  const incidents = rawIncidents ?? [];
  const loading = rawIncidents === undefined;
  const equipment = useQuery(api.equipment.list, {}) ?? [];
  const requests =
    useQuery(api.partRequests.list, { includeArchived: true }) ?? [];

  const [reportsOpen, setReportsOpen] = useState(false);
  const archiveIncident = useMutation(api.incidents.archive);
  const unarchiveIncident = useMutation(api.incidents.unarchive);
  const selfAssignIncident = useMutation(api.incidents.selfAssign);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [selfAssigningId, setSelfAssigningId] = useState<string | null>(null);
  const {
    selectedIds,
    bulkArchiving,
    toggleSelect,
    removeSelectedId,
    clearSelection,
    handleBulkArchive,
  } = useBulkArchiveSelection<Id<"incidents">>({
    archiveOne: (incidentId) => archiveIncident({ incidentId }),
    singularLabel: "incidencia",
    pluralLabel: "incidencias",
  });

  const filterState = useIncidentFilters({
    incidents,
    currentUserId,
    initialDetailId,
    initialFilter,
    initialSearch,
    initialMineOnly,
    initialPriority,
  });

  const handleSelfAssign = async (incident: IncidentDoc) => {
    setSelfAssigningId(incident._id);
    try {
      await selfAssignIncident({
        incidentId: incident._id,
        expectedUpdatedAt: incident.updatedAt,
      });
      toast.success(`${incident.reference} asignada a ti`);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSelfAssigningId(null);
    }
  };

  const handleArchive = async (incident: IncidentDoc) => {
    setArchivingId(incident._id);
    try {
      await archiveIncident({ incidentId: incident._id });
      removeSelectedId(incident._id);
      archiveWithUndoToast({
        reference: incident.reference,
        noun: "incidencia",
        onUndo: async () => {
          try {
            await unarchiveIncident({ incidentId: incident._id });
            unarchiveSuccessToast({ reference: incident.reference });
          } catch (err) {
            toast.error(getErrorMessage(err));
          }
        },
      });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setArchivingId(null);
    }
  };

  return {
    incidents,
    loading,
    equipment,
    requests,
    reportsOpen,
    setReportsOpen,
    archivingId,
    selfAssigningId,
    selectedIds,
    bulkArchiving,
    toggleSelect,
    clearSelection,
    handleSelfAssign,
    handleArchive,
    handleBulkArchive,
    ...filterState,
  };
}
