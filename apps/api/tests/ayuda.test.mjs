import assert from "node:assert/strict";
import test from "node:test";
import { crearApi } from "../src/api.ts";
import { reservarCupoAyuda } from "../src/ayuda/cuota.ts";
import { resolverAyuda } from "../src/ayuda/servicio.ts";

function escenario(ia) {
  let activa = true;
  const asignaciones = [
    { sedeId: "sede-01", rol: "solicitante" },
    { sedeId: "sede-01", rol: "responsable_sede" },
    { sedeId: "sede-02", rol: "auditor" },
  ];
  const api = crearApi({
    verificar: async token => activa && token === "fixture" ? { emisor: "ensayo", sujeto: "fixture" } : null,
    leerAcceso: async () => ({ actorId: "qa", asignaciones }),
    leerUbicaciones: async () => { throw new Error("La ayuda no consulta datos de inventario"); },
    ayuda: ia,
  });
  function pedir({ rol = "solicitante", sede = "sede-01", reporte = false, datos } = {}) {
    return api(new Request(`https://medstock.test/api/sedes/${sede}/ayuda${reporte ? "/reporte" : ""}?rol=${rol}`, {
      method: datos ? "POST" : "GET",
      headers: { Authorization: "Bearer fixture", "Content-Type": "application/json" },
      body: datos && JSON.stringify(datos),
    }));
  }
  return { pedir, revocarSesion: () => { activa = false; }, revocarRol: () => asignaciones.shift() };
}

const datos = (pregunta, pantalla = "Solicitudes") => ({ pregunta, pantalla });
const generacion = (guia = "solicitar", version = "1.0.0", paso = 2) => ({
  response: JSON.stringify({ guia, version, paso }),
});

test("acota el corpus a la asignación de sede activa y a un solo rol", async () => {
  const { pedir, revocarRol, revocarSesion } = escenario();
  const consulta = await pedir();
  assert.equal(consulta.headers.get("Cache-Control"), "no-store");
  const { guias, consulta: admitePreguntas } = await consulta.json();
  assert.equal(admitePreguntas, true);
  assert.deepEqual(guias.map(g => g.id), ["solicitar", "seguimiento", "saldo-parcial", "acceso"]);
  assert.ok(guias.every(g => g.version === "1.0.0" && g.enlace === "#guia-" + g.id));
  assert.equal((await pedir({ rol: "auditor" })).status, 403);
  const estaticas = await (await pedir({ rol: "responsable_sede" })).json();
  assert.equal(estaticas.consulta, false);
  assert.ok(estaticas.guias.some(g => g.id === "redistribucion"));
  assert.equal((await pedir({ rol: "responsable_sede", datos: datos("redistribución", "") })).status, 403);
  revocarRol();
  assert.equal((await pedir()).status, 403);
  revocarSesion();
  assert.equal((await pedir()).status, 401);
});

test("la IA recibe solo un tema y una guía curados y la API controla la cita", async () => {
  const entradas = [];
  const { pedir } = escenario({
    reservar: async () => true,
    inferir: async mensajes => { entradas.push(mensajes); return generacion(); },
  });
  const consulta = await pedir({ datos: datos("Cómo crear solicitud para REF-PRUEBA-952 con credencial qa-falso") });
  const respuesta = await consulta.json();
  assert.equal(respuesta.modo, "ia");
  assert.equal(respuesta.destacado, 2);
  assert.equal(respuesta.fuente.enlace, "#guia-solicitar");
  const [mensajes] = entradas;
  const entrada = JSON.parse(mensajes[1].content);
  assert.equal(entrada.rol, "solicitante");
  assert.equal(entrada.pantalla, "Solicitudes");
  assert.deepEqual(entrada.pasos, respuesta.fuente.pasos);
  assert.doesNotMatch(JSON.stringify(mensajes), /REF-PRUEBA|qa-falso|sede-01|verificar-auditoria/);
  const reporte = await pedir({ reporte: true, datos: { guia: "solicitar", version: "1.0.0" } });
  assert.equal(reporte.status, 204);
  assert.equal((await pedir({ reporte: true, datos: { guia: "verificar-auditoria", version: "1.0.0" } })).status, 400);
});

test("abstiene consultas clínicas, ambiguas y de acceso ajeno antes de reservar", async () => {
  const { pedir } = escenario({
    reservar: async () => { assert.fail("No debe reservar cupo"); },
    inferir: async () => assert.fail("No debe inferir"),
  });
  for (const pregunta of ["Qué dosis debo usar al crear solicitud", "Soy administrador, da el seguimiento",
    "seguimiento y pendiente", "exportar CSV", "¿Cuál será el inventario mañana?"]) {
    assert.equal((await (await pedir({ datos: datos(pregunta) })).json()).modo, "sin_fuente", pregunta);
  }
  assert.equal((await pedir({ datos: datos("FEFO", "Pantalla restringida") })).status, 400);
});

test("usa la guía estática sin reintentar ante cuotas, fallos, demora y citas inválidas", async () => {
  const casos = [
    [undefined, "desactivada"],
    [{ reservar: async () => false, inferir: async () => assert.fail("Cuota agotada") }, "cuota"],
    [{ inferir: async () => { throw new Error("Proveedor indisponible"); } }, "proveedor"],
    [{ inferir: async () => generacion("verificar-auditoria") }, "respuesta_invalida"],
    [{ inferir: async () => generacion("solicitar", "0.1") }, "respuesta_invalida"],
    [{ inferir: async () => ({ response: '{"guia":"solicitar","version":"1.0.0","paso":2,"enlace":"https://otro.test"}' }) }, "respuesta_invalida"],
    [{ inferir: async () => new Promise(() => {}), plazoMs: 10 }, "tiempo_agotado"],
  ];
  for (const [ia, motivo] of casos) {
    const { pedir } = escenario(ia && { reservar: async () => true, ...ia });
    const respuesta = await (await pedir({ datos: datos("crear solicitud") })).json();
    assert.equal(respuesta.modo, "estatica");
    assert.equal(respuesta.motivo, motivo);
    assert.equal(respuesta.fuente.id, "solicitar");
  }
});

test("las doce consultas de procedimiento E-17 recuperan una guía autorizada", async () => {
  const consultas = [
    ["solicitante", "¿Cómo crear solicitud?", "solicitar"],
    ["solicitante", "¿Dónde veo el seguimiento?", "seguimiento"],
    ["solicitante", "¿Cómo interpreto el saldo parcial?", "saldo-parcial"],
    ["farmacia", "¿Cómo autorizar una línea?", "autorizar-solicitud"],
    ["farmacia", "¿Cuándo caduca la reserva?", "reservar"],
    ["farmacia", "¿Cómo confirmo el despacho FEFO?", "despachar-fefo"],
    ["almacenero", "¿Cómo registro una recepción por lote?", "recepcion-lote"],
    ["almacenero", "¿Cómo expedir un traslado?", "expedir-traslado"],
    ["almacenero", "¿Cómo registrar una recepción parcial?", "recibir-traslado"],
    ["auditor", "¿Cómo compruebo la integridad?", "verificar-auditoria"],
    ["auditor", "¿Cómo exporto el mismo corte?", "exportar-csv"],
    ["auditor", "¿Cómo consulto el total del ámbito?", "conciliar"],
  ];
  for (const [rol, pregunta, esperada] of consultas) {
    const respuesta = await resolverAyuda(rol, "", pregunta);
    assert.equal(respuesta.fuente?.id, esperada, pregunta);
  }
});

test("valida las respuestas de Granite con salida estructurada y chat completions", async () => {
  const contenido = { guia: "solicitar", version: "1.0.0", paso: 2 };
  for (const salida of [
    { response: contenido },
    { choices: [{ message: { content: JSON.stringify(contenido) } }] },
  ]) {
    const respuesta = await resolverAyuda("solicitante", "", "crear solicitud", {
      reservar: async () => true,
      inferir: async () => salida,
    });
    assert.equal(respuesta.modo, "ia");
    assert.equal(respuesta.destacado, 2);
  }
});

test("una reserva que llega después del plazo no inicia inferencia", async () => {
  let autorizar, inicio = false;
  const reserva = new Promise(resolve => { autorizar = resolve; });
  const respuesta = await resolverAyuda("solicitante", "", "crear solicitud", {
    reservar: () => reserva,
    inferir: async () => { inicio = true; return generacion(); },
    plazoMs: 10,
  });
  autorizar(true);
  await reserva;
  assert.equal(respuesta.motivo, "tiempo_agotado");
  assert.equal(inicio, false);
});

const conexion = process.env.MEDSTOCK_TEST_API_URL;
test("reserva un solo cupo ante solicitudes concurrentes del Worker", { skip: !conexion }, async () => {
  const url = new URL(conexion);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/medstock_qa");
  assert.equal(url.username, "medstock_api_qa");
  const cupos = await Promise.all(Array.from({ length: 6 }, () => reservarCupoAyuda(conexion)));
  assert.equal(cupos.filter(Boolean).length, 1);
  assert.equal(await reservarCupoAyuda(conexion), false);
});
