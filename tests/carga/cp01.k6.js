import http from "k6/http";
import { check, sleep } from "k6";
import { SharedArray } from "k6/data";
import exec from "k6/execution";
import { Counter, Trend } from "k6/metrics";

const origen = __ENV.MEDSTOCK_ORIGEN || "http://127.0.0.1:8787";
const pico = Number(__ENV.MEDSTOCK_VU || "1");
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origen) ||
    __ENV.MEDSTOCK_DATASET !== "VD-01" || ![1, 100, 500, 1500, 2000].includes(pico)) {
  throw new Error("CP-01 escribe. Configura un Worker local conectado al dataset VD-01 aislado.");
}
const perfiles = new SharedArray("pares QA de CP-01", () => {
  const ruta = __ENV.MEDSTOCK_IDENTIDADES;
  if (!ruta) throw new Error("Falta el archivo privado de perfiles.");
  const filas = JSON.parse(open(ruta));
  if (!Array.isArray(filas) || filas.length < pico || filas.some(f =>
    !f || !/^sede-(0[1-9]|[1-4][0-9]|50)$/.test(f.sede) ||
    !["farmacia", "solicitante"].every(k => typeof f[k] === "string" && f[k])
  ) || new Set(filas.flatMap(f => [f.farmacia, f.solicitante])).size !== filas.length * 2) {
    throw new Error("Cada VU requiere una sede VD-01 y dos sesiones QA distintas.");
  }
  return filas;
});
const acciones = new Counter("acciones_cp01");
const duracion = new Trend("duracion_accion_cp01", true);
const despachos = new Counter("despachos_cp01");
let cursor;
export const options = {
  scenarios: { cp01: pico === 1
    ? { executor: "shared-iterations", vus: 1, iterations: 4, maxDuration: "2m" }
    : { executor: "ramping-vus", startVUs: 0, stages: [
      { target: pico, duration: "5m" }, { target: pico, duration: "10m" }, { target: 0, duration: "2m" },
    ] } },
  systemTags: ["method", "name", "status", "expected_response", "scenario", "error_code"],
  summaryTrendStats: ["count", "avg", "p(95)", "p(99)", "max"],
  thresholds: { checks: ["rate==1"], http_req_failed: ["rate==0"] },
};

function pedir(metodo, ruta, nombre, token, cuerpo, esperado = 200, clave) {
  const headers = { Authorization: "Bearer " + token };
  if (cuerpo) headers["Content-Type"] = "application/json";
  if (clave) headers["Idempotency-Key"] = clave;
  const res = http.request(metodo, origen + ruta, cuerpo ? JSON.stringify(cuerpo) : null,
    { timeout: "10s", redirects: 0, headers, tags: { name: nombre } });
  if (clave) despachos.add(1, { clave, estado: String(res.status), error: String(res.error_code || 0) });
  if (!check(res, { [nombre + " HTTP " + esperado]: r => r.status === esperado })) return null;
  return res.json();
}

export default function () {
  const inicio = Date.now();
  const id = exec.vu.idInTest;
  const f = perfiles[id - 1];
  const indice = (exec.vu.iterationInScenario + (id - 1) * 37) % 100;
  const accion = pico === 1 ? ["lectura", "solicitud", "confirmacion", "reporte"][indice]
    : indice < 80 ? "lectura" : indice < 90 ? "solicitud" : indice < 98 ? "confirmacion" : "reporte";
  const base = "/api/sedes/" + f.sede;
  const producto = "vd-" + String((Number(f.sede.slice(-2)) - 1) * 100 + ((id - 1) % 40) + 1).padStart(4, "0");
  let ok;
  if (accion === "lectura") {
    const pagina = pedir("GET", base + "/existencias" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
      "existencias", f.farmacia);
    if (pagina) cursor = pagina.siguiente;
    ok = Boolean(pagina);
  } else if (accion === "reporte") {
    ok = Boolean(pedir("GET", "/api/planeamiento?sede=" + f.sede + "&productoId=" + producto,
      "reporte", f.farmacia));
  } else {
    const creada = pedir("POST", base + "/solicitudes", "crear_solicitud", f.solicitante,
      { servicioDestinoId: "servicio-vd01", lineas: [{ productoId: producto, unidadesSolicitadas: 1 }] }, 201);
    ok = Boolean(creada && (accion === "solicitud"
      ? pedir("GET", base + "/solicitudes/" + creada.id, "seguir_solicitud", f.solicitante)
      : confirmar(base + "/solicitudes/" + creada.id, creada, f.farmacia)));
  }
  const tags = { accion, resultado: ok ? "completada" : "fallida" };
  acciones.add(1, tags);
  duracion.add(Date.now() - inicio, tags);
  if (pico > 1) sleep(Math.max(0, 10 - (Date.now() - inicio) / 1000));
}

function confirmar(ruta, creada, farmacia) {
  const lineaId = creada.lineas[0].lineaId;
  const decision = pedir("POST", ruta + "/autorizaciones", "autorizar", farmacia, {
    versionSolicitud: creada.version, ubicacionOrigenId: "farmacia-principal",
    lineas: [{ lineaId, unidadesAAutorizar: 1, unidadesARechazar: 0 }],
  }, 201);
  if (!decision) return null;
  const plan = pedir("POST", ruta + "/propuestas-despacho", "proponer_despacho", farmacia, {
    versionSolicitud: decision.version, lineas: [{ lineaId, unidadesSolicitadasParaSalida: 1 }],
  });
  if (!plan || plan.lineas[0]?.disponible !== 1) {
    check(false, { "FEFO con una unidad disponible": x => x });
    return null;
  }
  return pedir("POST", ruta + "/despachos", "confirmar_despacho", farmacia, {
    versionSolicitud: decision.version, propuestaId: plan.propuestaId,
    lineas: [{ lineaId, unidadesEntregar: 1 }],
  }, 201, crypto.randomUUID());
}
