import { getErrorMessage } from "@/lib/workshop";
import { useCallback, useState } from "react";
import { toast } from "sonner";

/**
 * Envuelve una operación asíncrona con estado booleano `running` y
 * notificación automática de errores vía `toast.error`.
 */
export function useAsyncToastAction<
  TArgs extends unknown[] = [],
  TResult = void,
>(action: (...args: TArgs) => Promise<TResult>) {
  const [running, setRunning] = useState(false);

  const execute = useCallback(
    async (...args: TArgs): Promise<TResult | undefined> => {
      setRunning(true);
      try {
        return await action(...args);
      } catch (error) {
        toast.error(getErrorMessage(error));
        return undefined;
      } finally {
        setRunning(false);
      }
    },
    [action],
  );

  return { running, execute };
}
