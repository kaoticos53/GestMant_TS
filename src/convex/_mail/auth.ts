import { parseAuthResponse } from "../../lib/mailClient/auth";
import { buildAuthRequest } from "../../lib/mailClient/soap";
import { decryptSecret } from "../_auth/secretCrypto";
import { postSoap } from "./soap";

export const TOKEN_MARGIN_MS = 6 * 60 * 60 * 1000;

export interface MailAuthSession {
  email: string;
  password: string;
  authToken: string;
  tokenExpiresAt: number;
}

/**
 * Reutiliza el token SOAP si le quedan más de seis horas de vigencia; en caso
 * contrario, autentica con la contraseña de aplicación descifrada.
 */
export async function resolveMailAuth(
  session: MailAuthSession,
  onMissingPassword: () => Error,
): Promise<{ authToken: string; expiresAt: number; refreshed: boolean }> {
  if (
    session.authToken.trim() !== "" &&
    session.tokenExpiresAt > Date.now() + TOKEN_MARGIN_MS
  ) {
    return {
      authToken: await decryptSecret(session.authToken),
      expiresAt: session.tokenExpiresAt,
      refreshed: false,
    };
  }
  if (session.password.trim() === "") {
    throw onMissingPassword();
  }
  const password = await decryptSecret(session.password);
  if (password.trim() === "") {
    throw onMissingPassword();
  }
  const auth = parseAuthResponse(
    await postSoap(buildAuthRequest({ account: session.email, password })),
  );
  return {
    authToken: auth.authToken,
    expiresAt: Date.now() + auth.lifetimeMs,
    refreshed: true,
  };
}
