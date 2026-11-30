const SEGMENTO = /^[a-zA-Z0-9_-]+$/;
const TEXTO = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function decodificar(segmento) {
  if (!SEGMENTO.test(segmento) || segmento.length % 4 === 1) throw new Error("JWT inválido");
  return Uint8Array.from(atob(segmento.replace(/-/g, "+").replace(/_/g, "/")),
    (caracter) => caracter.charCodeAt(0));
}

function json(segmento) {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(decodificar(segmento)));
}

export async function identificarSesion(request, env) {
  const token = request.headers.get("Authorization")?.match(/^Bearer ([^\s]+)$/)?.[1];
  if (!token || token.length > 8192) return null;
  const partes = token.split(".");
  if (partes.length !== 3) return null;
  const [cabecera, carga, firma] = partes;

  let header, claims, bytesFirma;
  try {
    header = json(cabecera);
    claims = json(carga);
    bytesFirma = decodificar(firma);
  } catch {
    return null;
  }
  const issuer = new URL(env.PL003_JWT_ISSUER);
  if (issuer.protocol !== "https:" || issuer.search || issuer.hash || issuer.username
      || issuer.password || issuer.pathname !== "/auth/v1") throw new Error("Emisor mal configurado");

  const now = Math.floor(Date.now() / 1000);
  const audiencia = claims?.aud;
  if (header?.alg !== "ES256" || typeof header.kid !== "string" || header.kid.length > 128
      || header.crit !== undefined || bytesFirma.length !== 64 || claims?.iss !== issuer.href
      || (audiencia !== "authenticated" && !(Array.isArray(audiencia) && audiencia.includes("authenticated")))
      || !Number.isSafeInteger(claims.exp) || claims.exp <= now
      || (claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf > now))
      || typeof claims.sub !== "string" || !UUID.test(claims.sub)) return null;

  // El emisor proviene de configuración, nunca de la cabecera ni del token.
  const url = new URL(issuer.href + "/.well-known/jwks.json");
  const respuesta = env.JWKS_PRUEBA
    ? await env.JWKS_PRUEBA.fetch(url, { redirect: "manual" })
    : await fetch(url, { redirect: "manual" });
  if (!respuesta.ok) throw new Error("JWKS indisponible");
  const { keys } = await respuesta.json();
  const coincidencias = keys.filter((key) => key.kid === header.kid && key.kty === "EC"
    && key.crv === "P-256" && (!key.alg || key.alg === "ES256")
    && (!key.use || key.use === "sig"));
  if (coincidencias.length !== 1) return null;
  const clave = await crypto.subtle.importKey("jwk", coincidencias[0],
    { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const valida = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" },
    clave, bytesFirma, TEXTO.encode(`${cabecera}.${carga}`));
  return valida ? { issuer: issuer.href, sub: claims.sub } : null;
}
