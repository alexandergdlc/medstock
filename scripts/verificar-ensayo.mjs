import assert from "node:assert/strict";
import { lookup } from "node:dns/promises";
import { performance } from "node:perf_hooks";
import { writeSync } from "node:fs";

const origen = new URL(process.argv[2] ?? "https://medstock-app-ensayo.alexander-gomez-27.workers.dev");
assert.equal(origen.protocol, "https:");
assert.equal(origen.href, origen.origin + "/");
const vigente = process.argv[3] !== "--linea-base";
const registrarDesafio = process.argv[3] === "--registrar-desafio";

const mediciones = new WeakMap();
async function leer(ruta, headers) {
  const inicio = performance.now();
  const respuesta = await fetch(new URL(ruta, origen), {
    headers, redirect: "error", signal: AbortSignal.timeout(15_000),
  });
  mediciones.set(respuesta, Math.round(performance.now() - inicio));
  return respuesta;
}
const resumir = respuesta => ({
  estado: respuesta.status,
  cacheControl: respuesta.headers.get("cache-control"),
  cacheCDN: respuesta.headers.get("cf-cache-status"),
  etag: respuesta.headers.get("etag"),
  centro: respuesta.headers.get("cf-ray")?.split("-").at(-1),
  msHastaCabeceras: mediciones.get(respuesta),
});

const dns = await lookup(origen.hostname, { all: true });
const [pagina, salud, privada, callback] = await Promise.all([
  leer("/"), leer("/api/health"), leer("/api/sesion"), leer("/auth/callback"),
]);
const rutas = [
  ["/", pagina, 200], ["/api/health", salud, 200],
  ["/api/sesion", privada, 401], ["/auth/callback", callback, 200],
];
const desafios = registrarDesafio ? rutas.filter(([, respuesta]) =>
  respuesta.status === 403 && respuesta.headers.get("cf-mitigated") === "challenge"
) : [];

if (desafios.length) {
  for (const ruta of rutas) {
    const [nombre, respuesta, esperado] = ruta;
    if (!desafios.includes(ruta)) assert.equal(respuesta.status, esperado, nombre);
  }
  writeSync(1, JSON.stringify({
    fechaUtc: new Date().toISOString(), origen: origen.origin, dns,
    verificacionHttp: "pendiente_por_desafio_cloudflare",
    rutas: rutas.map(([ruta, respuesta]) => ({
      ruta, ...resumir(respuesta), mitigacion: respuesta.headers.get("cf-mitigated"),
    })),
  }, null, 2) + "\n");
  process.exit(0);
}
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

async function verificarActivo(recurso, tipo) {
  assert.ok(recurso, "Falta un activo versionado de Vite: " + tipo);
  const muestras = [];
  for (let i = 0; i < 3; i++) {
    const respuesta = await leer(recurso);
    assert.equal(respuesta.status, 200);
    assert.match(respuesta.headers.get("content-type") ?? "", tipo);
    if (vigente) assert.match(respuesta.headers.get("cache-control") ?? "", /\bimmutable\b/);
    const bytes = (await respuesta.arrayBuffer()).byteLength;
    assert.ok(bytes > 0);
    muestras.push({ ...resumir(respuesta), bytes });
  }
  const etag = muestras[0].etag;
  assert.ok(etag, "El CDN no entregó ETag para " + recurso);
  assert.ok(muestras.every(muestra => muestra.etag === etag));
  const revalidacion = await leer(recurso, { "If-None-Match": etag });
  assert.equal(revalidacion.status, 304);
  return { recurso, muestras, revalidacion: resumir(revalidacion) };
}

const html = await pagina.text();
const javascript = await verificarActivo(html.match(/src="(\/assets\/[\w-]+\.js)"/)?.[1], /javascript/);
const css = await verificarActivo(html.match(/href="(\/assets\/[\w-]+\.css)"/)?.[1], /text\/css/);
console.log(JSON.stringify({
  fechaUtc: new Date().toISOString(), origen: origen.origin, dns,
  verificacionHttp: "aprobada",
  pagina: resumir(pagina), callback: resumir(callback), salud: resumir(salud), privada: resumir(privada),
  ...javascript, css,
}, null, 2));
