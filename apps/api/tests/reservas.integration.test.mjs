import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import postgres from "postgres";
import { crearApi } from "../src/api.ts";
import { confirmarDespacho, consentir, proponer } from "../src/despachos/repositorio.ts";
import { consultarExistencias } from "../src/inventario/repositorio.ts";
import { cerrarReserva, crearReserva, leerReserva, listarReservas } from "../src/reservas/repositorio.ts";

function conexionQa(variable) {
  const url = new URL(process.env[variable]);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/medstock_qa");
  return url.href;
}

test("PL-010 conserva 30 físicas al reservar, consume 5, libera 15 y deja de comprometer al vencer", async t => {
  const admin = postgres(conexionQa("MEDSTOCK_TEST_ADMIN_URL"), { max: 1 });
  t.after(() => admin.end());
  const conexion = conexionQa("MEDSTOCK_TEST_API_URL");
  const emisor = "https://reservas-qa.invalid/auth/v1";
  const actores = { farmacia: randomUUID(), auditor: randomUUID(), otra: randomUUID(), responsable: randomUUID() };
  const residuos = [randomUUID(), randomUUID()];
  const producto = "zz-qa-pl010-insumo";
  await admin.begin(async sql => {
    await sql`INSERT INTO medstock.trabajadores (id) VALUES
      ('qa-reserva-farmacia'), ('qa-reserva-servicio'), ('qa-reserva-auditor'), ('qa-reserva-otra'), ('qa-reserva-responsable')`;
    await sql`INSERT INTO medstock.identidades (emisor,sujeto,trabajador_id) VALUES
      (${emisor},${actores.farmacia},'qa-reserva-farmacia'), (${emisor},${actores.auditor},'qa-reserva-auditor'),
      (${emisor},${actores.otra},'qa-reserva-otra'), (${emisor},${actores.responsable},'qa-reserva-responsable')`;
    await sql`INSERT INTO medstock.asignaciones_sede (trabajador_id,sede_id,rol) VALUES
      ('qa-reserva-farmacia','sede-01','farmacia'), ('qa-reserva-servicio','sede-01','solicitante'),
      ('qa-reserva-auditor','sede-01','auditor'), ('qa-reserva-otra','sede-02','farmacia'),
      ('qa-reserva-responsable','sede-01','responsable_farmaceutico')`;
    await sql`INSERT INTO medstock.servicios (sede_id,id,nombre) VALUES ('sede-01','qa-reserva-servicio','Servicio PL-010')`;
    await sql`INSERT INTO medstock.asignaciones_servicio (sede_id,servicio_id,trabajador_id)
      VALUES ('sede-01','qa-reserva-servicio','qa-reserva-servicio')`;
    await sql`INSERT INTO medstock.productos (id,tipo,descripcion,unidad_base,fabricante)
      VALUES (${producto},'insumo','Insumo PL-010','unidad','QA')`;
    await sql`INSERT INTO medstock.presentaciones (producto_id,id,factor) VALUES (${producto},'unidad',1)`;
    await sql`INSERT INTO medstock.lotes (producto_id,codigo,vence) VALUES
      (${producto},'PL010-PRIMERO','2099-01-31'), (${producto},'PL010-SEGUNDO','2099-02-28')`;
    const [recepcion] = await sql`INSERT INTO medstock.recepciones
      (sede_id,ubicacion_id,trabajador_id,clave,contenido,procedencia,documento)
      VALUES ('sede-01','farmacia-principal','qa-reserva-farmacia',${randomUUID()},'{}','QA','QA-PL010') RETURNING id`;
    await sql`INSERT INTO medstock.lineas_recepcion
      (recepcion_id,numero,producto_id,lote,presentacion_id,cantidad_presentaciones,factor_aplicado,condicion) VALUES
      (${recepcion.id},1,${producto},'PL010-PRIMERO','unidad',10,1,'utilizable'),
      (${recepcion.id},2,${producto},'PL010-SEGUNDO','unidad',20,1,'utilizable')`;
    for (const id of residuos) {
      await sql`INSERT INTO medstock.solicitudes (id,sede_id,servicio_id,solicitante_id,version)
        VALUES (${id},'sede-01','qa-reserva-servicio','qa-reserva-servicio',2)`;
      await sql`INSERT INTO medstock.lineas_solicitud (solicitud_id,id,producto_id,solicitadas) VALUES (${id},1,${producto},20)`;
      const [a] = await sql`INSERT INTO medstock.autorizaciones (solicitud_id,sede_id,ubicacion_origen_id,actor_id,version)
        VALUES (${id},'sede-01','farmacia-principal','qa-reserva-farmacia',2) RETURNING id`;
      await sql`INSERT INTO medstock.lineas_autorizacion (autorizacion_id,solicitud_id,linea_id,autorizadas,rechazadas)
        VALUES (${a.id},${id},1,20,0)`;
    }
  });
  const api = crearApi({
    verificar: async token => Object.hasOwn(actores, token) ? { emisor, sujeto: actores[token] } : null,
    leerAcceso: async () => null, leerUbicaciones: async () => null,
    despacho: {
      proponer: (...args) => proponer(conexion, ...args),
      consentir: (...args) => consentir(conexion, ...args),
      confirmar: (...args) => confirmarDespacho(conexion, ...args),
    },
    reservas: {
      listar: (...args) => listarReservas(conexion, ...args),
      crear: (...args) => crearReserva(conexion, ...args, 900),
      leer: (...args) => leerReserva(conexion, ...args),
      cerrar: (...args) => cerrarReserva(conexion, ...args),
    },
  });
  async function pedir(solicitud, ruta, cuerpo, clave, token = "farmacia", sede = "sede-01") {
    const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
    if (clave) headers["Idempotency-Key"] = clave;
    const r = await api(new Request(`https://medstock.invalid/api/sedes/${sede}/solicitudes/${solicitud}/${ruta}`,
      { method: cuerpo ? "POST" : "GET", body: cuerpo ? JSON.stringify(cuerpo) : undefined, headers }));
    return { estado: r.status, datos: await r.json() };
  }
  async function stock() {
    const { items } = await consultarExistencias(conexion, { emisor, sujeto: actores.farmacia }, "sede-01", "");
    return ["cantidad","elegible","comprometido","disponible"].map(k =>
      items.filter(l => l.productoId === producto).reduce((s,l) => s + Number(l[k]),0));
  }

  const [primera, segunda] = residuos;
  const clave = randomUUID();
  const cuerpo = { versionSolicitud: 2, lineas: [{ lineaId: 1, unidadesReservar: 20 }] };
  assert.deepEqual(await stock(), [30,30,0,30]);
  const [a,b] = await Promise.all([pedir(primera,"reservas",cuerpo,clave),pedir(primera,"reservas",cuerpo,clave)]);
  assert.deepEqual([a.estado,b.estado].sort(), [200,201]);
  assert.equal(a.datos.reservaId,b.datos.reservaId);
  const id = a.datos.reservaId;
  assert.equal((await pedir(primera,"reservas",null,null,"otra","sede-02")).estado,403);
  const lista = await pedir(primera,"reservas",null,null,"auditor");
  assert.equal(lista.estado,200);
  assert.deepEqual(lista.datos.items.map(r => [r.reservaId,r.vigentes]),[[id,20]]);
  assert.deepEqual(a.datos.lineas.map(l => [l.lote,l.vigentes]), [["PL010-PRIMERO",10],["PL010-SEGUNDO",10]]);
  assert.deepEqual(await stock(), [30,30,20,10]);
  assert.equal((await pedir(primera,"reservas/"+id,null,null,"auditor")).estado,200);
  assert.equal((await pedir(primera,"reservas/"+id,null,null,"otra","sede-02")).estado,403);
  assert.equal((await pedir(segunda,"reservas",cuerpo,randomUUID())).datos.codigo,"STOCK_INSUFICIENTE");
  const evaluar = { versionSolicitud: 3, lineas: [{ lineaId: 1, unidadesSolicitadasParaSalida: 5 }] };
  assert.equal((await pedir(primera,"propuestas-despacho",evaluar)).datos.codigo,"SALDO_AUTORIZADO_COMPROMETIDO");
  assert.equal((await pedir(segunda,"propuestas-despacho",{...evaluar,versionSolicitud:2,reservaId:id})).datos.codigo,
    "RESERVA_NO_VIGENTE_O_INSUFICIENTE");
  const plan = await pedir(primera,"propuestas-despacho",{...evaluar,reservaId:id});
  assert.equal(plan.estado,200,plan.datos.codigo);
  assert.equal(plan.datos.lineas[0].lotes[0].lote,"PL010-PRIMERO");
  const c = await pedir(primera,"consentimientos-parciales",{
    propuestaId:plan.datos.propuestaId,aceptanteId:"qa-reserva-servicio",referenciaEvidencia:"Aceptación sintética",
    lineas:[{lineaId:1,unidadesAceptadas:5}],
  });
  assert.equal(c.estado,201,c.datos.codigo);
  const salida = { propuestaId:plan.datos.propuestaId,versionSolicitud:3,consentimientoParcialId:c.datos.consentimientoParcialId,
    lineas:[{lineaId:1,unidadesEntregar:5}] };
  const claveSalida = randomUUID();
  const despacho = await pedir(primera,"despachos",salida,claveSalida);
  assert.equal(despacho.estado,201,despacho.datos.codigo);
  const repetido = await pedir(primera,"despachos",salida,claveSalida);
  assert.equal(repetido.estado,200);
  assert.deepEqual(repetido.datos,despacho.datos);
  assert.deepEqual(await stock(),[25,25,15,10]);
  const cancelar = { tipo:"cancelada",motivo:"Remanente sin entrega" };
  const cierre = await pedir(primera,"reservas/"+id+"/cierre",cancelar);
  assert.equal(cierre.estado,200,cierre.datos.codigo);
  assert.equal(cierre.datos.cierre.liberadas,15);
  assert.deepEqual((await pedir(primera,"reservas/"+id+"/cierre",cancelar)).datos,cierre.datos);
  assert.equal(cierre.datos.consumos[0].unidades,5);
  assert.deepEqual(await stock(),[25,25,0,25]);

  const temporal = await pedir(segunda,"reservas",{...cuerpo,lineas:[{lineaId:1,unidadesReservar:6}]},randomUUID());
  assert.equal(temporal.estado,201,temporal.datos.codigo);
  assert.deepEqual(await stock(),[25,25,6,19]);
  const fin = temporal.datos.reservaId;
  // Igualdad con T usando el reloj de PostgreSQL; no hay transición ni limpieza de la reserva.
  await admin`UPDATE medstock.reservas SET vence_en = statement_timestamp() WHERE id = ${fin}`;
  const expirada = await pedir(segunda,"reservas/"+fin);
  assert.equal(expirada.datos.estado,"expirada");
  assert.equal(expirada.datos.cierre,null);
  assert.deepEqual(await stock(),[25,25,0,25]);
  assert.equal((await pedir(segunda,"propuestas-despacho",{...evaluar,reservaId:fin})).datos.codigo,
    "RESERVA_NO_VIGENTE_O_INSUFICIENTE");
  const invalidable = await pedir(segunda,"reservas",{...cuerpo,versionSolicitud:3,lineas:[{lineaId:1,unidadesReservar:6}]},randomUUID());
  assert.equal(invalidable.estado,201,invalidable.datos.codigo);
  const invalidar = "reservas/" + invalidable.datos.reservaId + "/cierre";
  assert.equal((await pedir(segunda,invalidar,{tipo:"invalidada",motivo:"Ensayo"})).estado,403);
  const invalidada = await pedir(segunda,invalidar,{tipo:"invalidada",motivo:"Ensayo"},null,"responsable");
  assert.equal(invalidada.estado,200,invalidada.datos.codigo);
  assert.equal(invalidada.datos.estado,"invalidada");
  assert.deepEqual(await stock(),[25,25,0,25]);
});
