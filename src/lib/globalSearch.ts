/**
 * Utilidades puras para la búsqueda global del taller (`Ctrl+K`).
 * Sin dependencias de React ni Convex.
 */

import { normalizeText } from "./text";

export const MAX_GLOBAL_SEARCH_PER_GROUP = 5;

/** Minúsculas sin acentos para comparar («estación» encuentra "Estacion"). */
export function normalizeSearchText(text: string): string {
  return normalizeText(text);
}

export function includesSearchQuery(
  haystack: string,
  normalizedQuery: string,
): boolean {
  return normalizeSearchText(haystack).includes(normalizedQuery);
}
