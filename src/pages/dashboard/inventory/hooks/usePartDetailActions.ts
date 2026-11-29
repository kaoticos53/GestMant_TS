import { useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { PartLifecycleStatus } from "@/lib/partLifecycle";
import { getErrorMessage } from "@/lib/workshop";
import type { PartDoc } from "../types";

/**
 * Acciones de ficha de repuesto: cambio de ciclo de vida, asignación de
 * equivalente y solicitud de reposición.
 */
export function usePartDetailActions() {
  const updatePart = useMutation(api.spareParts.update);
  const requestRestock = useMutation(api.purchasing.requestRestock);
  const [savingLifecycle, setSavingLifecycle] = useState(false);
  const [requestingRestock, setRequestingRestock] = useState(false);

  const handleLifecycleChange = async (
    partId: PartDoc["_id"],
    lifecycleStatus: PartLifecycleStatus,
  ) => {
    setSavingLifecycle(true);
    try {
      await updatePart({ id: partId, lifecycleStatus });
      toast.success("Estado del repuesto actualizado.");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSavingLifecycle(false);
    }
  };

  const handleReplacementChange = async (
    partId: PartDoc["_id"],
    replacementId: string,
  ) => {
    setSavingLifecycle(true);
    try {
      await updatePart({
        id: partId,
        ...(replacementId
          ? { replacementPartId: replacementId as PartDoc["_id"] }
          : { clearReplacementPart: true }),
      });
      toast.success("Repuesto equivalente actualizado.");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSavingLifecycle(false);
    }
  };

  return {
    requestRestock,
    savingLifecycle,
    requestingRestock,
    setRequestingRestock,
    handleLifecycleChange,
    handleReplacementChange,
  };
}
