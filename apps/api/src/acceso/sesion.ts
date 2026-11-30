import {
  createRemoteJWKSet, decodeProtectedHeader, jwtVerify, type RemoteJWKSetOptions,
} from "jose";

export type Identidad = { emisor: string; sujeto: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const erroresDeSesion = new Set([
  "ERR_JWS_INVALID", "ERR_JWT_INVALID", "ERR_JOSE_ALG_NOT_ALLOWED",
  "ERR_JWS_SIGNATURE_VERIFICATION_FAILED", "ERR_JWT_CLAIM_VALIDATION_FAILED",
  "ERR_JWT_EXPIRED", "ERR_JWKS_NO_MATCHING_KEY", "ERR_JOSE_NOT_SUPPORTED",
]);

export function crearVerificador(emisor: string, opciones?: RemoteJWKSetOptions) {
  const url = new URL(emisor);
  if (url.protocol !== "https:" || url.pathname !== "/auth/v1" || url.search || url.hash
      || url.username || url.password || emisor !== url.href) {
    throw new Error("Emisor inválido");
  }
  const llaves = createRemoteJWKSet(new URL(emisor + "/.well-known/jwks.json"), opciones);

  return async (token: string): Promise<Identidad | null> => {
    try {
      const { kid } = decodeProtectedHeader(token);
      if (typeof kid !== "string" || !kid || kid.length > 128) return null;
      const { payload } = await jwtVerify(token, llaves, {
        algorithms: ["ES256"],
        issuer: emisor,
        audience: "authenticated",
        requiredClaims: ["exp", "sub"],
      });
      return payload.sub && UUID.test(payload.sub) ? { emisor, sujeto: payload.sub } : null;
    } catch (error) {
      if (error instanceof Error && "code" in error
          && typeof error.code === "string" && erroresDeSesion.has(error.code)) return null;
      throw error;
    }
  };
}
