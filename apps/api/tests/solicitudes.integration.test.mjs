import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import postgres from "postgres";
import { crearApi } from "../src/api.ts";
import { consultarExistencias } from "../src/inventario/repositorio.ts";
import { autorizarSolicitud, crearSolicitud, leerSolicitud, listarServicios } from "../src/solicitudes/repositorio.ts";

function conexionQa(variable) {
  const url = new URL(process.env[variable]);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/medstock_qa");
  return url.href;
}

test("PL-008 solicita 100, autoriza 80 y deja 20 por decidir sin mover stock", async (t) => {
  const admin = postgres(conexionQa("MEDSTOCK_TEST_ADMIN_URL"), { max: 1 });
  t.after(() => admin.end());
  const conexion = conexionQa("MEDSTOCK_TEST_API_URL");
  const emisor = "https://solicitudes-qa.invalid/auth/v1";
  const identidades = { solicita: randomUUID(), farmacia: randomUUID(), otro: randomUUID() };
  await admin.begin(async sql => {
    await sql`INSERT INTO medstock.trabajadores (id) VALUES ('qa-demanda-solicita'), ('qa-demanda-farmacia'), ('qa-demanda-otro')`;
    await sql`INSERT INTO medstock.identidades (emisor, sujeto, trabajador_id) VALUES
      (${emisor}, ${identidades.solicita}, 'qa-demanda-solicita'), (${emisor}, ${identidades.farmacia}, 'qa-demanda-farmacia'),
      (${emisor}, ${identidades.otro}, 'qa-demanda-otro')`;
    await sql`INSERT INTO medstock.asignaciones_sede (trabajador_id, sede_id, rol) VALUES
      ('qa-demanda-solicita', 'sede-03', 'solicitante'), ('qa-demanda-farmacia', 'sede-03', 'farmacia'),
      ('qa-demanda-otro', 'sede-03', 'solicitante')`;
    await sql`INSERT INTO medstock.servicios (sede_id, id, nombre) VALUES
      ('sede-03', 'qa-servicio', 'Servicio sintético'), ('sede-03', 'qa-otro-servicio', 'Otro servicio')`;
    await sql`INSERT INTO medstock.asignaciones_servicio (sede_id, servicio_id, trabajador_id) VALUES
      ('sede-03', 'qa-servicio', 'qa-demanda-solicita'), ('sede-03', 'qa-otro-servicio', 'qa-demanda-otro')`;
    await sql`INSERT INTO medstock.productos (id, tipo, descripcion, unidad_base, fabricante)
      VALUES ('qa-pl008-insumo', 'insumo', 'Insumo sintético', 'unidad', 'QA')`;
    await sql`INSERT INTO medstock.presentaciones (producto_id, id, factor) VALUES ('qa-pl008-insumo', 'caja', 10)`;
    await sql`INSERT INTO medstock.lotes (producto_id, codigo, vence) VALUES ('qa-pl008-insumo', 'QA-PL008', '2099-01-01')`;
    const [rec] = await sql`INSERT INTO medstock.recepciones
      (sede_id, ubicacion_id, trabajador_id, clave, contenido, procedencia, documento)
      VALUES ('sede-03', 'farmacia-principal', 'qa-demanda-farmacia', ${randomUUID()}, '{}', 'QA', 'QA-PL008') RETURNING id`;
    await sql`INSERT INTO medstock.lineas_recepcion
      (recepcion_id, numero, producto_id, lote, presentacion_id, cantidad_presentaciones, factor_aplicado, condicion)
      VALUES (${rec.id}, 1, 'qa-pl008-insumo', 'QA-PL008', 'caja', 12, 10, 'utilizable')`;
  });
  const api = crearApi({
    verificar: async token => Object.hasOwn(identidades, token) ? { emisor, sujeto: identidades[token] } : null,
    leerAcceso: async () => null,
    leerUbicaciones: async () => null,
    solicitudes: {
      servicios: (...args) => listarServicios(conexion, ...args),
      crear: (...args) => crearSolicitud(conexion, ...args),
      leer: (...args) => leerSolicitud(conexion, ...args),
      autorizar: (...args) => autorizarSolicitud(conexion, ...args),
    },
  });
  function pedir(ruta, token, datos, sede = "sede-03") {
    return api(new Request(`https://medstock.invalid/api/sedes/${sede}/solicitudes${ruta}`, {
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      method: datos ? "POST" : "GET", body: datos ? JSON.stringify(datos) : undefined,
    }));
  }

  const stock = () => consultarExistencias(conexion, { emisor, sujeto: identidades.farmacia }, "sede-03", "");
  const antes = await stock();
  assert.equal(antes.items.find(i => i.lote === "QA-PL008").cantidad, "120");
  const servicios = await pedir("", "solicita");
  assert.equal(servicios.status, 200);
  assert.deepEqual(await servicios.json(), { servicios: [{ id: "qa-servicio", nombre: "Servicio sintético" }] });
  const pedido = { servicioDestinoId: "qa-servicio", lineas: [{ productoId: "qa-pl008-insumo", unidadesSolicitadas: 100 }] };
  assert.equal((await pedir("", "otro", pedido)).status, 403);
  assert.equal((await pedir("", "solicita", { ...pedido, lineas: [...pedido.lineas, ...pedido.lineas] })).status, 400);
  const alta = await pedir("", "solicita", pedido);
  assert.equal(alta.status, 201);
  const creada = await alta.json();
  assert.equal(creada.lineas[0].porDecidir, 100);
  assert.deepEqual(await stock(), antes);
  const ruta = "/" + creada.id;
  const decidir = ruta + "/autorizaciones";
  assert.equal((await pedir(ruta, "otro")).status, 403);
  assert.equal((await pedir(ruta, "farmacia", null, "sede-02")).status, 403);
  const decision = { versionSolicitud: 1, ubicacionOrigenId: "farmacia-principal",
    lineas: [{ lineaId: 1, unidadesAAutorizar: 80, unidadesARechazar: 0 }] };
  assert.equal((await pedir(decidir, "solicita", decision)).status, 403);
  const concurrentes = await Promise.all([pedir(decidir, "farmacia", decision), pedir(decidir, "farmacia", decision)]);
  assert.deepEqual(concurrentes.map(r => r.status).sort(), [201, 409]);
  assert.equal((await concurrentes.find(r => r.status === 409).json()).codigo, "VERSION_OBSOLETA");
  const lectura = await pedir(ruta, "solicita");
  assert.equal(lectura.status, 200);
  const resultado = await lectura.json();
  assert.equal(resultado.version, 2);
  assert.deepEqual(resultado.lineas, [{ lineaId: 1, productoId: "qa-pl008-insumo",
    solicitadas: 100, autorizadas: 80, rechazadas: 0, porDecidir: 20, entregadas: 0, autorizadasPendientes: 80 }]);
  assert.deepEqual(await stock(), antes);
  const rechazo = { versionSolicitud: 2, ubicacionOrigenId: "farmacia-principal",
    lineas: [{ lineaId: 1, unidadesAAutorizar: 0, unidadesARechazar: 5 }] };
  assert.equal((await pedir(decidir, "farmacia", rechazo)).status, 400);
  assert.equal((await pedir(decidir, "farmacia", { ...rechazo,
    lineas: [{ lineaId: 1, unidadesAAutorizar: 21, unidadesARechazar: 0 }] })).status, 409);
});
