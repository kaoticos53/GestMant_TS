import { getErrorMessage } from "@/lib/workshop";
import { useCallback, useState } from "react";

export type FormSubmitState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "error"; message: string };

/**
 * Gestiona el estado de envío de un formulario mediante una unión discriminada
 * (`idle` | `submitting` | `error`), evitando estados booleanos inconsistentes.
 */
export function useFormSubmit() {
  const [state, setState] = useState<FormSubmitState>({ status: "idle" });

  const setError = useCallback((message: string) => {
    setState({ status: "error", message });
  }, []);

  const clearError = useCallback(() => {
    setState((current) =>
      current.status === "error" ? { status: "idle" } : current,
    );
  }, []);

  const submit = useCallback(
    async <TResult = void>(
      action: () => Promise<TResult>,
    ): Promise<TResult | undefined> => {
      setState({ status: "submitting" });
      try {
        const result = await action();
        setState({ status: "idle" });
        return result;
      } catch (error) {
        setState({ status: "error", message: getErrorMessage(error) });
        return undefined;
      }
    },
    [],
  );

  return {
    state,
    busy: state.status === "submitting",
    error: state.status === "error" ? state.message : null,
    setError,
    clearError,
    submit,
  };
}
