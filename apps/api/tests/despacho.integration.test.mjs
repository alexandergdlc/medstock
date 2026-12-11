import { consultarDevoluciones, evaluarDevolucion, registrarDevolucion } from "../src/devoluciones/repositorio.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import postgres from "postgres";
import { leerAuditoriaDespacho } from "../src/auditoria/despachos.ts";
import { crearApi } from "../src/api.ts";
import { confirmarDespacho, consentir, proponer, recuperarDespacho } from "../src/despachos/repositorio.ts";
import { consultarExistencias } from "../src/inventario/repositorio.ts";

function conexionQa(variable) {
  const url = new URL(process.env[variable]);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/medstock_qa");
  return url.href;
}

test("PL-009 asigna por FEFO y dos despachos concurrentes no sobregiran 12 unidades", async t => {
  const admin = postgres(conexionQa("MEDSTOCK_TEST_ADMIN_URL"), { max: 1 });
  t.after(() => admin.end());
  const conexion = conexionQa("MEDSTOCK_TEST_API_URL");
  const emisor = "https://despachos-qa.invalid/auth/v1";
  const sujetos = { farmacia: randomUUID(), otra: randomUUID(), auditor: randomUUID(), solicitante: randomUUID(), responsable: randomUUID() };
  const ids = [randomUUID(), randomUUID()];
  await admin.begin(async sql => {
    await sql`INSERT INTO medstock.trabajadores (id) VALUES ('qa-fefo-farmacia'), ('qa-fefo-servicio'), ('qa-fefo-otra'), ('qa-fefo-auditor'), ('qa-fefo-farmaceutico')`;
    await sql`INSERT INTO medstock.identidades (emisor, sujeto, trabajador_id) VALUES
      (${emisor}, ${sujetos.farmacia}, 'qa-fefo-farmacia'), (${emisor}, ${sujetos.otra}, 'qa-fefo-otra'),
      (${emisor}, ${sujetos.auditor}, 'qa-fefo-auditor'), (${emisor}, ${sujetos.solicitante}, 'qa-fefo-servicio'),
      (${emisor}, ${sujetos.responsable}, 'qa-fefo-farmaceutico')`;
    await sql`INSERT INTO medstock.asignaciones_sede (trabajador_id, sede_id, rol) VALUES
      ('qa-fefo-farmacia', 'sede-02', 'farmacia'), ('qa-fefo-servicio', 'sede-02', 'solicitante'), ('qa-fefo-otra', 'sede-01', 'farmacia'),
      ('qa-fefo-auditor', 'sede-02', 'auditor'), ('qa-fefo-farmaceutico', 'sede-02', 'responsable_farmaceutico')`;
    await sql`INSERT INTO medstock.servicios (sede_id,id,nombre) VALUES ('sede-02','qa-fefo-destino','Servicio FEFO')`;
    await sql`INSERT INTO medstock.asignaciones_servicio (sede_id,servicio_id,trabajador_id)
      VALUES ('sede-02','qa-fefo-destino','qa-fefo-servicio')`;
    await sql`INSERT INTO medstock.productos (id,tipo,descripcion,unidad_base,fabricante)
      VALUES ('qa-fefo-producto','insumo','Producto FEFO','unidad','QA')`;
    await sql`INSERT INTO medstock.presentaciones (producto_id,id,factor) VALUES ('qa-fefo-producto','unidad',1)`;
    await sql`INSERT INTO medstock.lotes (producto_id,codigo,vence) VALUES
      ('qa-fefo-producto','A-TARDIO','2099-01-02'), ('qa-fefo-producto','Z-TEMPRANO','2099-01-01'),
      ('qa-fefo-producto','VENCIDO','2000-01-01'), ('qa-fefo-producto','CUARENTENA','2098-01-01')`;
    const [recepcion] = await sql`INSERT INTO medstock.recepciones
      (sede_id,ubicacion_id,trabajador_id,clave,contenido,procedencia,documento)
      VALUES ('sede-02','farmacia-principal','qa-fefo-farmacia',${randomUUID()},'{}','QA','QA-FEFO') RETURNING id`;
    await sql`INSERT INTO medstock.lineas_recepcion
      (recepcion_id,numero,producto_id,lote,presentacion_id,cantidad_presentaciones,factor_aplicado,condicion) VALUES
      (${recepcion.id},1,'qa-fefo-producto','A-TARDIO','unidad',7,1,'utilizable'),
      (${recepcion.id},2,'qa-fefo-producto','Z-TEMPRANO','unidad',5,1,'utilizable'),
      (${recepcion.id},3,'qa-fefo-producto','VENCIDO','unidad',8,1,'utilizable'),
      (${recepcion.id},4,'qa-fefo-producto','CUARENTENA','unidad',9,1,'cuarentena')`;
    for (const id of ids) {
      await sql`INSERT INTO medstock.solicitudes (id,sede_id,servicio_id,solicitante_id,version)
        VALUES (${id},'sede-02','qa-fefo-destino','qa-fefo-servicio',2)`;
      await sql`INSERT INTO medstock.lineas_solicitud (solicitud_id,id,producto_id,solicitadas)
        VALUES (${id},1,'qa-fefo-producto',20)`;
      const [autorizacion] = await sql`INSERT INTO medstock.autorizaciones (solicitud_id,sede_id,ubicacion_origen_id,actor_id,version)
        VALUES (${id},'sede-02','farmacia-principal','qa-fefo-farmacia',2) RETURNING id`;
      await sql`INSERT INTO medstock.lineas_autorizacion (autorizacion_id,solicitud_id,linea_id,autorizadas,rechazadas)
        VALUES (${autorizacion.id},${id},1,20,0)`;
    }
  });

  const api = crearApi({
    verificar: async token => Object.hasOwn(sujetos, token) ? { emisor, sujeto: sujetos[token] } : null,
    leerAcceso: async () => null, leerUbicaciones: async () => null,
    devoluciones: {
      consultar: (...args) => consultarDevoluciones(conexion, ...args),
      registrar: (...args) => registrarDevolucion(conexion, ...args),
      evaluar: (...args) => evaluarDevolucion(conexion, ...args),
    },
    auditarDespacho: (...args) => leerAuditoriaDespacho(conexion, ...args),
    despacho: {
      proponer: (...args) => proponer(conexion, ...args),
      consentir: (...args) => consentir(conexion, ...args),
      confirmar: (...args) => confirmarDespacho(conexion, ...args),
      recuperar: (...args) => recuperarDespacho(conexion, ...args),
    },
  });
  function llamar(id, ruta, datos, clave, token = "farmacia") {
    const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
    if (clave) headers["Idempotency-Key"] = clave;
    return api(new Request(`https://medstock.invalid/api/sedes/sede-02/solicitudes/${id}/${ruta}`,
      { method: datos ? "POST" : "GET", headers, body: datos ? JSON.stringify(datos) : undefined }));
  }

  const stock = () => consultarExistencias(conexion, { emisor, sujeto: sujetos.farmacia }, "sede-02", "");
  const inicial = await stock();
  assert.equal(inicial.items.reduce((sum, l) => sum + Number(l.disponible), 0), 12);
  const operaciones = [];
  for (const id of ids) {
    const propuesta = await llamar(id, "propuestas-despacho", {
      versionSolicitud: 2, lineas: [{ lineaId: 1, unidadesSolicitadasParaSalida: 20 }],
    });
    assert.equal(propuesta.status, 200);
    const plan = await propuesta.json();
    assert.deepEqual(plan.lineas[0].lotes.map(l => [l.lote, l.unidades]), [["Z-TEMPRANO", 5], ["A-TARDIO", 7]]);
    const clave = randomUUID();
    const cuerpo = { versionSolicitud: 2, propuestaId: plan.propuestaId, lineas: [{ lineaId: 1, unidadesEntregar: 12 }] };
    const sinConsentir = await llamar(id, "despachos", cuerpo, clave);
    assert.equal(sinConsentir.status, 409);
    assert.equal((await sinConsentir.json()).codigo, "CONSENTIMIENTO_REQUERIDO");
    const acepta = await llamar(id, "consentimientos-parciales", {
      propuestaId: plan.propuestaId, aceptanteId: "qa-fefo-servicio", referenciaEvidencia: "Acta sintética",
      lineas: [{ lineaId: 1, unidadesAceptadas: 12 }],
    });
    assert.equal(acepta.status, 201);
    operaciones.push({ id, clave, cuerpo: { ...cuerpo, ...await acepta.json() } });
  }
  assert.deepEqual(await stock(), inicial);
  const respuestas = await Promise.all(operaciones.map(o => llamar(o.id, "despachos", o.cuerpo, o.clave)));
  assert.deepEqual(respuestas.map(r => r.status).sort(), [201, 409]);
  const rechazo = await respuestas.find(r => r.status === 409).json();
  assert.equal(rechazo.codigo, "STOCK_INSUFICIENTE");
  const indice = respuestas.findIndex(r => r.status === 201);
  const ganadora = operaciones[indice];
  const constancia = await respuestas[indice].json();
  assert.equal(constancia.lineas[0].unidadesEntregadasEnDespacho, 12);
  assert.equal(constancia.lineas[0].autorizadasPendientes, 8);
  const repetida = await llamar(ganadora.id, "despachos", ganadora.cuerpo, ganadora.clave);
  assert.equal(repetida.status, 200);
  assert.deepEqual(await repetida.json(), constancia);
  const consulta = "operaciones-despacho/" + ganadora.clave;
  const recuperada = await llamar(ganadora.id, consulta);
  assert.equal(recuperada.status, 200);
  assert.deepEqual(await recuperada.json(), constancia);
  assert.equal((await llamar(ganadora.id, consulta, null, null, "otra")).status, 403);
  const cambiada = await llamar(ganadora.id, "despachos", { ...ganadora.cuerpo,
    lineas: [{ lineaId: 1, unidadesEntregar: 11 }] }, ganadora.clave);
  assert.equal(cambiada.status, 409);
  assert.equal((await cambiada.json()).codigo, "CLAVE_REUTILIZADA");
  const [salidas] = await admin`SELECT count(DISTINCT despacho_id)::int AS despachos, sum(unidades)::int AS unidades
    FROM medstock.salidas_lote WHERE producto_id = 'qa-fefo-producto'`;
  assert.deepEqual(salidas, { despachos: 1, unidades: 12 });
  assert.deepEqual((await stock()).items.map(l => [l.lote, l.cantidad, l.disponible]), [
    ["CUARENTENA", "9", "0"], ["VENCIDO", "8", "0"],
  ]);

  function auditar(token, sede = "sede-02", method = "GET", id = constancia.despachoId) {
    const headers = token ? { Authorization: "Bearer " + token } : {};
    return api(new Request(`https://medstock.invalid/api/sedes/${sede}/despachos/${id}/auditoria`, { headers, method }));
  }
  assert.equal((await auditar(null)).status, 401);
  assert.equal((await auditar("otra")).status, 403);
  assert.equal((await auditar("auditor", "sede-01")).status, 403);
  assert.equal((await auditar("solicitante")).status, 403);
  assert.equal((await auditar("auditor", "sede-02", "GET", randomUUID())).status, 403);
  assert.equal((await auditar("auditor", "sede-02", "POST")).status, 405);
  const respuestaAuditor = await auditar("auditor");
  assert.equal(respuestaAuditor.status, 200);
  assert.equal(respuestaAuditor.headers.get("Cache-Control"), "no-store");
  const evento = await respuestaAuditor.json();
  const respuestaFarmacia = await auditar("farmacia");
  assert.equal(respuestaFarmacia.status, 200);
  assert.deepEqual(await respuestaFarmacia.json(), evento);
  assert.equal(evento.tipo, "DESPACHO_CONFIRMADO");
  assert.equal(evento.despachoId, constancia.despachoId);
  assert.equal(evento.numeroConstancia, constancia.numeroConstancia);
  assert.equal(evento.solicitudId, ganadora.id);
  assert.equal(evento.actorId, "qa-fefo-farmacia");
  assert.equal(evento.sedeId, "sede-02");
  assert.equal(evento.ubicacionOrigenId, "farmacia-principal");
  assert.ok(Number.isFinite(Date.parse(evento.confirmadoEn)));
  assert.equal(evento.motivo, "ENTREGA_PARCIAL_ACEPTADA");
  assert.deepEqual(evento.lotes.map(l => [l.lote, l.unidades]), [["Z-TEMPRANO", 5], ["A-TARDIO", 7]]);
  assert.deepEqual(Object.keys(evento).sort(), [
    "actorId", "confirmadoEn", "despachoId", "lotes", "motivo", "numeroConstancia",
    "sedeId", "solicitudId", "tipo", "ubicacionOrigenId",
  ]);
  await admin`UPDATE medstock.asignaciones_sede SET activa = false
    WHERE trabajador_id = 'qa-fefo-auditor' AND sede_id = 'sede-02'`;
  assert.equal((await auditar("auditor")).status, 403);
  const [despachoDevuelto] = await admin`SELECT id FROM medstock.despachos
    WHERE sede_id='sede-02' AND actor_id='qa-fefo-farmacia'`;
  const rutaRetorno = "/despachos/" + despachoDevuelto.id + "/devoluciones";
  async function retornar(partes, cuerpo, token = "farmacia", clave = randomUUID()) {
    const r = await api(new Request("https://medstock.invalid/api/sedes/sede-02" + rutaRetorno + partes, {
      method: cuerpo ? "POST" : "GET", headers: { Authorization: "Bearer " + token, "Idempotency-Key": clave },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    }));
    return [r.status, await r.json()];
  }
  const datos = { lineaId: 1, lote: "A-TARDIO", unidades: 6, origen: "Servicio FEFO", causa: "Excedente" };
  const claveRetorno = randomUUID();
  const reenvios = await Promise.all([1,2].map(() => retornar("", datos, "farmacia", claveRetorno)));
  assert.deepEqual(reenvios.map(r => r[0]).sort(), [200, 201]);
  const rutaEval = "/" + reenvios[0][1].id + "/evaluaciones";
  assert.equal(reenvios[1][1].id, reenvios[0][1].id);
  const saldoRetorno = () => stock().then(s => s.items.filter(l => l.lote === "A-TARDIO")
    .map(l => [l.condicion, Number(l.cantidad)]).sort());
  assert.deepEqual(await saldoRetorno(), [["cuarentena",6]]);
  const decide = { decision: "liberar", unidades: 2, motivo: "Integridad verificada", evidencia: "Acta QA" };
  assert.equal((await retornar(rutaEval, decide))[0], 403);
  const claveEvaluacion = randomUUID();
  const evaluadas = await Promise.all([1,2].map(() => retornar(rutaEval, decide, "responsable", claveEvaluacion)));
  assert.deepEqual(evaluadas.map(r => r[0]).sort(), [200,201]);
  assert.equal((await retornar(rutaEval, { ...decide, unidades: 1, decision: "rechazar" }, "responsable"))[0], 201);
  assert.equal((await retornar(rutaEval, { ...decide, unidades: 3, decision: "mantener" }, "responsable"))[0], 201);
  assert.equal((await retornar(rutaEval, { ...decide, unidades: 4 }, "responsable"))[1].codigo, "SALDO_EVALUABLE_INSUFICIENTE");
  assert.deepEqual(await saldoRetorno(), [["cuarentena",4],["utilizable",2]]);
  const otros = { ...datos, lote: "Z-TEMPRANO", unidades: 2, causa: null };
  assert.equal((await retornar("", otros))[0],201);
  const concurrentes = await Promise.all([1,2].map(() => retornar("", otros)));
  assert.deepEqual(concurrentes.map(r => r[0]).sort(),[201,409]);
  const [estado, detalle] = await retornar("", null, "responsable");
  assert.equal(estado, 200);
  assert.equal(detalle.salidas.find(l => l.lote === "Z-TEMPRANO").retornables, 1);
  const vencida = detalle.devoluciones.find(r => r.lote === "Z-TEMPRANO");
  assert.equal((await retornar("/"+vencida.id+"/evaluaciones", { ...decide, unidades: 1 }, "responsable"))[1].codigo, "CAUSA_RETORNO_REQUERIDA");
  await admin`UPDATE medstock.lotes SET vence='2000-01-01' WHERE producto_id='qa-fefo-producto' AND codigo='Z-TEMPRANO'`;
  assert.equal((await retornar("/"+vencida.id+"/evaluaciones",
    { ...decide, unidades: 1, causa: "Excedente" }, "responsable"))[1].codigo, "LOTE_NO_ELEGIBLE");

});
