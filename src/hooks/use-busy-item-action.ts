import { getErrorMessage } from "@/lib/workshop";
import { useCallback, useState } from "react";
import { toast } from "sonner";

/**
 * Gestiona el estado de ocupación (`busyId`) para acciones asíncronas sobre
 * ítems identificados por ID, con manejo uniforme de errores vía `toast.error`.
 */
export function useBusyItemAction<TId extends string = string>() {
  const [busyId, setBusyId] = useState<TId | null>(null);

  const run = useCallback(
    async <TResult = void>(
      id: TId,
      action: () => Promise<TResult>,
      options?: {
        onSuccess?: (result: TResult) => void;
      },
    ): Promise<TResult | undefined> => {
      setBusyId(id);
      try {
        const result = await action();
        options?.onSuccess?.(result);
        return result;
      } catch (error) {
        toast.error(getErrorMessage(error));
        return undefined;
      } finally {
        setBusyId(null);
      }
    },
    [],
  );

  return { busyId, run };
}
