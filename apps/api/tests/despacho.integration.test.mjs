import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import postgres from "postgres";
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
  const sujetos = { farmacia: randomUUID(), otra: randomUUID() };
  const ids = [randomUUID(), randomUUID()];
  await admin.begin(async sql => {
    await sql`INSERT INTO medstock.trabajadores (id) VALUES ('qa-fefo-farmacia'), ('qa-fefo-servicio'), ('qa-fefo-otra')`;
    await sql`INSERT INTO medstock.identidades (emisor, sujeto, trabajador_id) VALUES
      (${emisor}, ${sujetos.farmacia}, 'qa-fefo-farmacia'), (${emisor}, ${sujetos.otra}, 'qa-fefo-otra')`;
    await sql`INSERT INTO medstock.asignaciones_sede (trabajador_id, sede_id, rol) VALUES
      ('qa-fefo-farmacia', 'sede-02', 'farmacia'), ('qa-fefo-servicio', 'sede-02', 'solicitante'), ('qa-fefo-otra', 'sede-01', 'farmacia')`;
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
});
