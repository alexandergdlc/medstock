import { generateKeyPairSync, randomUUID, sign } from "node:crypto";

const issuer = "https://ensayo.medstock.invalid/auth/v1";
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const ajena = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey;
const now = Math.floor(Date.now() / 1000);
const sujetos = Object.fromEntries(["farmacia-a", "farmacia-b", "farmacia-otra"]
  .map((actor) => [actor, randomUUID()]));

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
function token(sub, extra = {}, encabezado = {}, clave = privateKey) {
  const header = { alg: "ES256", typ: "JWT", kid: "prueba-1", ...encabezado };
  const data = `${b64(header)}.${b64({ sub, iss: issuer, aud: "authenticated", exp: now + 300, ...extra })}`;
  const firma = sign("sha256", Buffer.from(data), { key: clave, dsaEncoding: "ieee-p1363" });
  return `${data}.${firma.toString("base64url")}`;
}

const a = sujetos["farmacia-a"];
process.stdout.write(JSON.stringify({
  issuer, sujetos,
  jwks: { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "prueba-1", alg: "ES256", use: "sig" }] },
  tokens: Object.fromEntries(Object.entries(sujetos).map(([actor, sub]) => [actor, token(sub)])),
  invalidos: {
    vencido: token(a, { exp: now - 1 }),
    audiencia: token(a, { aud: "anon" }),
    emisor: token(a, { iss: "https://otro.invalid/auth/v1" }),
    futuro: token(a, { nbf: now + 120 }),
    firma: token(a, {}, {}, ajena),
    clave: token(a, {}, { kid: "desconocida" }),
    sin_vinculo: token(randomUUID()),
  },
}));
