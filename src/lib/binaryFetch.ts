/**
 * Helpers puros para obtener respuestas binarias HTTP mediante transporte
 * inyectable (DIP), evitando duplicar comprobaciones de `response.ok` y
 * lectura de `Blob` / `ArrayBuffer`.
 */

export type BinaryFetchTransport = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export async function fetchBlobOrThrow(
  url: string,
  errorLabel: string,
  transport: BinaryFetchTransport = fetch,
): Promise<Blob> {
  const response = await transport(url);
  if (!response.ok) {
    throw new Error(`${errorLabel} (${response.status}).`);
  }
  return await response.blob();
}

export async function fetchBlobOrNull(
  url: string,
  transport: BinaryFetchTransport = fetch,
): Promise<Blob | null> {
  try {
    const response = await transport(url);
    if (!response.ok) return null;
    return await response.blob();
  } catch {
    return null;
  }
}

export async function fetchBytesOrNull(
  url: string,
  transport: BinaryFetchTransport = fetch,
): Promise<Uint8Array | null> {
  try {
    const response = await transport(url);
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.length > 0 ? bytes : null;
  } catch {
    return null;
  }
}
