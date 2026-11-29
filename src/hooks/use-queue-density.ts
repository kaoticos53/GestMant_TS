import { useState } from "react";
import { initialQueueDensity, writeDensity, type Density } from "@/lib/density";
import { safeLocalStorage } from "@/lib/sidebar";

/**
 * Preferencia compartida de densidad (compacta o cómoda) para las colas de
 * incidencias y peticiones, persistida en localStorage.
 */
export function useQueueDensity() {
  const [density, setDensity] = useState<Density>(() =>
    initialQueueDensity(safeLocalStorage()),
  );
  const compact = density === "compact";
  const setCompact = (value: boolean) => {
    const next: Density = value ? "compact" : "comfortable";
    setDensity(next);
    writeDensity(safeLocalStorage(), next);
  };

  return { density, compact, setCompact };
}
