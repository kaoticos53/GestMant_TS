import { useCallback, useState } from "react";
import type { FormTemplate } from "@/lib/formDesigner";

const MAX_HISTORY_STEPS = 30;

interface HistoryState {
  past: FormTemplate[];
  future: FormTemplate[];
}

export function useTemplateHistory(
  template: FormTemplate,
  onChange: (next: FormTemplate) => void,
) {
  const [history, setHistory] = useState<HistoryState>({
    past: [],
    future: [],
  });

  const commitChange = useCallback(
    (next: FormTemplate) => {
      setHistory((prev) => ({
        past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), template],
        future: [],
      }));
      onChange(next);
    },
    [template, onChange],
  );

  const undo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1]!;
      const nextPast = prev.past.slice(0, -1);
      onChange(previous);
      return {
        past: nextPast,
        future: [template, ...prev.future.slice(0, MAX_HISTORY_STEPS - 1)],
      };
    });
  }, [template, onChange]);

  const redo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0]!;
      const nextFuture = prev.future.slice(1);
      onChange(next);
      return {
        past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), template],
        future: nextFuture,
      };
    });
  }, [template, onChange]);

  const resetHistory = useCallback(() => {
    setHistory({ past: [], future: [] });
  }, []);

  return {
    commitChange,
    undo,
    redo,
    resetHistory,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  };
}
