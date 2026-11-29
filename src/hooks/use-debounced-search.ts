import { useEffect, useState } from "react";

/**
 * Devuelve una versión recortada (`trim`) y con debounce de un texto de búsqueda.
 * Cuando el texto queda vacío se limpia de inmediato sin esperar al temporizador.
 */
export function useDebouncedSearch(value: string, delayMs = 200): string {
  const trimmed = value.trim();
  const [debounced, setDebounced] = useState(trimmed);

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        setDebounced(trimmed);
      },
      trimmed ? delayMs : 0,
    );
    return () => window.clearTimeout(timer);
  }, [trimmed, delayMs]);

  return trimmed ? debounced : "";
}
