/**
 * Reglas puras de la cuenta de correo: el servidor no lo elige el cliente, el
 * buzón es una dirección completa y la caché tiene un suelo y un techo. No
 * conoce Convex ni la red; el backend aplica estas mismas reglas antes de
 * escribir.
 */

import { looksLikeEmail } from "../mail";
import {
  DEFAULT_CACHE_LIMIT_BYTES,
  DEFAULT_CACHE_RETENTION_DAYS,
  MAX_CACHE_LIMIT_BYTES,
  MAX_CACHE_RETENTION_DAYS,
  MIN_CACHE_LIMIT_BYTES,
  MIN_CACHE_RETENTION_DAYS,
  clampCacheLimit,
  clampRetentionDays,
} from "./cache";

/** Servidor fijo del buzón. No se acepta un host del cliente (SSRF). */
export const MAIL_SERVER_URL = "https://hermes.rtva.es";

export const MAIL_CACHE_DEFAULT_LIMIT_BYTES = DEFAULT_CACHE_LIMIT_BYTES;
export const MAIL_CACHE_MIN_LIMIT_BYTES = MIN_CACHE_LIMIT_BYTES;
export const MAIL_CACHE_MAX_LIMIT_BYTES = MAX_CACHE_LIMIT_BYTES;

export const MAIL_CACHE_DEFAULT_RETENTION_DAYS = DEFAULT_CACHE_RETENTION_DAYS;
export const MAIL_CACHE_MIN_RETENTION_DAYS = MIN_CACHE_RETENTION_DAYS;
export const MAIL_CACHE_MAX_RETENTION_DAYS = MAX_CACHE_RETENTION_DAYS;

/**
 * Un buzón de Zimbra es una dirección completa; el servidor rechaza el usuario
 * suelto. Se normaliza a minúsculas porque el resto del taller ya lo hace así.
 */
export function normalizeMailAddress(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  if (value.length === 0 || value.length > 320) return null;
  if (!looksLikeEmail(value)) return null;
  return value;
}

export { clampCacheLimit };

/** Retención en días, entre 7 y 365. */
export function clampCacheRetention(value: number): number {
  return clampRetentionDays(value);
}
