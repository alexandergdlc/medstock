import assert from "node:assert/strict";
import { lookup } from "node:dns/promises";

const origen = new URL(process.argv[2] ?? "https://medstock-app-ensayo.alexander-gomez-27.workers.dev");
assert.equal(origen.protocol, "https:");
assert.equal(origen.href, origen.origin + "/");
const vigente = process.argv[3] !== "--linea-base";

const leer = (ruta, headers) => fetch(new URL(ruta, origen), {
  headers, redirect: "error", signal: AbortSignal.timeout(15_000),
});
const resumir = respuesta => ({
  estado: respuesta.status,
  cacheControl: respuesta.headers.get("cache-control"),
  cacheCDN: respuesta.headers.get("cf-cache-status"),
  etag: respuesta.headers.get("etag"),
  centro: respuesta.headers.get("cf-ray")?.split("-").at(-1),
});

const dns = await lookup(origen.hostname, { all: true });
const [pagina, salud, privada, callback] = await Promise.all([
  leer("/"), leer("/api/health"), leer("/api/sesion"), leer("/auth/callback"),
]);
assert.equal(pagina.status, 200);
assert.equal(callback.status, 200);
assert.match(pagina.headers.get("content-type") ?? "", /text\/html/);
assert.match(pagina.headers.get("cache-control") ?? "", /(?:no-cache|no-store|max-age=0)/);
assert.equal(salud.status, 200);
assert.deepEqual(await salud.json(), { servicio: "medstock-api", estado: "ok" });
assert.equal(privada.status, 401);
for (const respuesta of [salud, privada]) {
  assert.match(respuesta.headers.get("cache-control") ?? "", /\bno-store\b/);
}
if (vigente) assert.match(callback.headers.get("cache-control") ?? "", /\bno-store\b/);

const html = await pagina.text();
const recurso = html.match(/src="(\/assets\/[\w-]+\.js)"/)?.[1];
assert.ok(recurso, "La portada no referencia un JS versionado de Vite");
const muestras = [];
for (let i = 0; i < 3; i++) {
  const respuesta = await leer(recurso);
  assert.equal(respuesta.status, 200);
  assert.match(respuesta.headers.get("content-type") ?? "", /javascript/);
  if (vigente) assert.match(respuesta.headers.get("cache-control") ?? "", /\bimmutable\b/);
  muestras.push(resumir(respuesta));
  await respuesta.arrayBuffer();
}
const etag = muestras[0].etag;
assert.ok(etag, "El CDN no entregó ETag para el recurso");
assert.ok(muestras.every(muestra => muestra.etag === etag));
const revalidacion = await leer(recurso, { "If-None-Match": etag });
assert.equal(revalidacion.status, 304);
console.log(JSON.stringify({
  fechaUtc: new Date().toISOString(), origen: origen.origin, dns,
  pagina: resumir(pagina), callback: resumir(callback), salud: resumir(salud), privada: resumir(privada),
  recurso, muestras, revalidacion: resumir(revalidacion),
}, null, 2));
