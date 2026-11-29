/**
 * Adaptador mínimo y seguro para almacenamiento clave-valor en navegador
 * (p. ej. `localStorage`) con tolerancia a modo privado o cuota llena.
 * Puro: sin dependencias de React ni Convex.
 */

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Devuelve `window.localStorage` o `null` si no existe o está bloqueado. */
export function safeBrowserStorage(): StorageAdapter | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readStorageString(
  storage: StorageAdapter | null,
  key: string,
): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorageString(
  storage: StorageAdapter | null,
  key: string,
  value: string,
): void {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    // Modo privado o almacenamiento lleno: no rompe el flujo.
  }
}
