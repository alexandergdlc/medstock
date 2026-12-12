import http from "k6/http";
import { check, fail, sleep } from "k6";
import { SharedArray } from "k6/data";
import exec from "k6/execution";

const origen = (__ENV.MEDSTOCK_ORIGEN || "http://127.0.0.1:8787").replace(/\/$/, "");
const local = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origen);
const ensayo = /^https:\/\/medstock-app-ensayo(?:-pr\d+)?\.alexander-gomez-27\.workers\.dev$/.test(origen);
const pico = Number(__ENV.MEDSTOCK_VU || "1");
const capa = __ENV.MEDSTOCK_CAPA || "worker";
if (!local && !ensayo) throw new Error("Usa un origen local o un Worker de ensayo del proyecto.");
if (![1, 100, 500, 1500, 2000].includes(pico) || !["web", "worker", "datos"].includes(capa)) {
  throw new Error("Escalón o capa desconocidos.");
}
if (ensayo && (__ENV.MEDSTOCK_AUTORIZAR_ENSAYO !== "si" || pico !== 1)) {
  throw new Error("Este perfil solo admite un smoke remoto autorizado. Ejecuta los escalones en local.");
}
const identidades = capa === "datos" ? new SharedArray("identidades QA", () => {
  const archivo = __ENV.MEDSTOCK_IDENTIDADES;
  if (!archivo) throw new Error("Falta el archivo privado de identidades QA.");
  const filas = JSON.parse(open(archivo));
  if (!Array.isArray(filas) || filas.length < pico || filas.some(f =>
    !f || !/^sede-[a-z0-9-]+$/.test(f.sede) || typeof f.token !== "string" || !f.token
  ) || new Set(filas.map(f => f.token)).size !== filas.length) {
    throw new Error("El perfil requiere una sesión QA distinta por VU y su sede.");
  }
  return filas;
}) : [];

export const options = {
  scenarios: {
    medstock: pico === 1
      ? { executor: "shared-iterations", vus: 1, iterations: 3, maxDuration: "1m" }
      : { executor: "ramping-vus", startVUs: 0, stages: [
        { target: pico, duration: "5m" },
        { target: pico, duration: "10m" },
        { target: 0, duration: "2m" },
      ] },
  },
  discardResponseBodies: true,
  systemTags: ["method", "name", "status", "expected_response", "scenario", "error_code"],
  summaryTrendStats: ["count", "avg", "med", "p(95)", "p(99)", "max"],
  thresholds: { checks: ["rate==1"], http_req_failed: ["rate==0"] },
};

function leer(ruta, nombre, campos = {}) {
  return http.get(origen + ruta, { timeout: "10s", redirects: 0, tags: { name: nombre }, ...campos });
}

export function setup() {
  if (capa !== "web") return {};
  const portada = leer("/", "web_portada_preflight", { responseType: "text" });
  const js = portada.body?.match(/src="(\/assets\/[\w-]+\.js)"/)?.[1];
  const css = portada.body?.match(/href="(\/assets\/[\w-]+\.css)"/)?.[1];
  if (portada.status !== 200 || !js || !css) fail("La portada no referencia un paquete MedStock.");
  return { js, css };
}

export default function (web) {
  const inicio = Date.now();
  if (capa === "web") {
    check(leer("/", "web_portada"), { "portada HTTP 200": r => r.status === 200 });
    check(leer(web.js, "web_js"), { "JS HTTP 200": r => r.status === 200 });
    check(leer(web.css, "web_css"), { "CSS HTTP 200": r => r.status === 200 });
  } else if (capa === "worker") {
    check(leer("/api/health", "worker_salud"), { "salud HTTP 200": r => r.status === 200 });
  } else {
    const identidad = identidades[exec.vu.idInTest - 1];
    if (!identidad) fail("No hay identidad para el VU.");
    const base = "/api/sedes/" + identidad.sede;
    const params = { headers: { Authorization: "Bearer " + identidad.token } };
    check(leer(base + "/existencias", "datos_existencias", params), {
      "existencias HTTP 200 y no-store": r =>
        r.status === 200 && /no-store/.test(r.headers["Cache-Control"] || ""),
    });
  }
  if (pico > 1) sleep(Math.max(0, 10 - (Date.now() - inicio) / 1000));
}
