import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import postgres from "postgres";
import { crearApi } from "../src/api.ts";
import { confirmarRecepcion, consultarExistencias, listarCatalogo, registrarProducto } from "../src/inventario/repositorio.ts";

function conexionQa(variable) {
  const url = new URL(process.env[variable]);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/medstock_qa");
  return url.href;
}

test("PL-007 registra una recepción una sola vez y separa saldo utilizable, vencido y cuarentena", async (t) => {
  const admin = postgres(conexionQa("MEDSTOCK_TEST_ADMIN_URL"), { max: 1 });
  t.after(() => admin.end());
  const conexion = conexionQa("MEDSTOCK_TEST_API_URL");
  const emisor = "https://inventario-qa.invalid/auth/v1";
  const identidades = { gestor: randomUUID(), almacen: randomUUID() };
  await admin.begin(async (sql) => {
    await sql`INSERT INTO medstock.trabajadores (id) VALUES ('qa-inventario-gestor'), ('qa-inventario-almacen')`;
    await sql`INSERT INTO medstock.identidades (emisor, sujeto, trabajador_id) VALUES
      (${emisor}, ${identidades.gestor}, 'qa-inventario-gestor'), (${emisor}, ${identidades.almacen}, 'qa-inventario-almacen')`;
    await sql`INSERT INTO medstock.asignaciones_sede (trabajador_id, sede_id, rol) VALUES
      ('qa-inventario-gestor', 'sede-01', 'gestor_catalogo'), ('qa-inventario-almacen', 'sede-01', 'almacenero')`;
  });

  const api = crearApi({
    verificar: async (token) => Object.hasOwn(identidades, token) ? { emisor, sujeto: identidades[token] } : null,
    leerAcceso: async () => null,
    leerUbicaciones: async () => null,
    inventario: {
      listarCatalogo: (...args) => listarCatalogo(conexion, ...args),
      registrarProducto: (...args) => registrarProducto(conexion, ...args),
      confirmarRecepcion: (...args) => confirmarRecepcion(conexion, ...args),
      consultarExistencias: (...args) => consultarExistencias(conexion, ...args),
    },
  });
  function pedir(recurso, token, datos, clave, sede = "sede-01") {
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    if (clave) headers["Idempotency-Key"] = clave;
    return api(new Request(`https://medstock.invalid/api/sedes/${sede}/${recurso}`, {
      headers, method: datos ? "POST" : "GET", body: datos ? JSON.stringify(datos) : undefined,
    }));
  }

  const producto = { id: "qa-gasa", tipo: "insumo", descripcion: "Gasa sintética", unidadBase: "unidad", fabricante: "QA",
    presentacion: { id: "caja", factor: 20 } };
  assert.equal((await pedir("catalogo", "almacen", producto)).status, 403);
  assert.equal((await pedir("catalogo", "gestor", producto)).status, 201);
  const catalogo = await pedir("catalogo", "almacen");
  assert.equal(catalogo.status, 200);
  assert.deepEqual((await catalogo.json()).items.find(item => item.id === producto.id)?.presentaciones, [{ id: "caja", factor: 20 }]);

  const linea = { productoId: producto.id, presentacionId: "caja", lote: "QA-VIGENTE", vence: "2099-01-01", cantidad: 2,
    condicion: "utilizable" };
  const documento = { ubicacionId: "farmacia-principal", procedencia: "Proveedor sintético", documento: "QA-001", lineas: [
    linea, { ...linea, cantidad: 1, condicion: "cuarentena" },
    { ...linea, lote: "QA-VENCIDO", vence: "2000-01-01", cantidad: 1 },
  ] };
  const clave = randomUUID();
  assert.equal((await pedir("recepciones", "gestor", documento, clave)).status, 403);
  assert.equal((await pedir("recepciones", "almacen", documento, clave, "sede-02")).status, 403);
  assert.equal((await pedir("recepciones", "almacen", { ...documento, lineas: [{ ...linea, cantidad: 0 }] }, clave)).status, 400);
  const respuestas = await Promise.all([
    pedir("recepciones", "almacen", documento, clave), pedir("recepciones", "almacen", documento, clave),
  ]);
  assert.deepEqual(respuestas.map(r => r.status).sort(), [200, 201]);
  const [primera, segunda] = await Promise.all(respuestas.map(r => r.json()));
  assert.equal(primera.id, segunda.id);
  assert.equal((await pedir("recepciones", "almacen", { ...documento, documento: "OTRO" }, clave)).status, 409);

  const contradictoria = await pedir("recepciones", "almacen", {
    ...documento, lineas: [{ ...linea, lote: "QA-ALTA" }, { ...linea, vence: "2099-01-02" }],
  }, randomUUID());
  assert.equal(contradictoria.status, 409);
  assert.deepEqual(await contradictoria.json(), { codigo: "VENCIMIENTO_CONTRADICTORIO" });
  const [auditoria] = await admin`SELECT count(*)::int AS total FROM medstock.recepciones WHERE trabajador_id = 'qa-inventario-almacen'`;
  assert.equal(auditoria.total, 1);
  const [rollback] = await admin`SELECT count(*)::int AS total FROM medstock.lotes WHERE codigo = 'QA-ALTA'`;
  assert.equal(rollback.total, 0);

  const existencias = await pedir("existencias", "almacen");
  assert.equal(existencias.status, 200);
  const { items } = await existencias.json();
  assert.deepEqual(items.filter(i => i.productoId === producto.id)
    .map(i => [i.lote, i.condicion, i.cantidad, i.disponible]), [
    ["QA-VENCIDO", "utilizable", "20", "0"],
    ["QA-VIGENTE", "cuarentena", "20", "0"],
    ["QA-VIGENTE", "utilizable", "40", "40"],
  ]);
  assert.equal((await pedir("existencias", "almacen", null, null, "sede-02")).status, 403);
});

test("PL-018 pagina saldos de un mismo lote sin duplicarlos ni omitir condiciones", async (t) => {
  const admin = postgres(conexionQa("MEDSTOCK_TEST_ADMIN_URL"), { max: 1 });
  t.after(() => admin.end());
  const conexion = conexionQa("MEDSTOCK_TEST_API_URL");
  const identidad = { emisor: "https://paginacion-qa.invalid/auth/v1", sujeto: randomUUID() };
  const sede = "sede-pl018";
  const producto = "qa-pl018-producto";
  await admin.begin(async sql => {
    await sql`INSERT INTO medstock.sedes (id,nombre,zona_horaria) VALUES (${sede},'Sede PL-018','America/Lima')`;
    await sql`INSERT INTO medstock.ubicaciones (sede_id,id,nombre) VALUES (${sede},'farmacia-principal','Farmacia principal')`;
    await sql`INSERT INTO medstock.trabajadores (id) VALUES ('qa-pl018-almacen')`;
    await sql`INSERT INTO medstock.identidades (emisor,sujeto,trabajador_id)
      VALUES (${identidad.emisor},${identidad.sujeto},'qa-pl018-almacen')`;
    await sql`INSERT INTO medstock.asignaciones_sede (trabajador_id,sede_id,rol)
      VALUES ('qa-pl018-almacen',${sede},'almacenero')`;
    await sql`INSERT INTO medstock.productos (id,tipo,descripcion,unidad_base,fabricante)
      VALUES (${producto},'insumo','Producto sintético PL-018','unidad','QA')`;
    await sql`INSERT INTO medstock.presentaciones (producto_id,id,factor) VALUES (${producto},'unidad',1)`;
  });
  const lineas = Array.from({ length: 51 }, (_, i) => ({
    productoId: producto, presentacionId: "unidad", lote: "QA-" + String(i + 1).padStart(3, "0"),
    vence: i === 50 ? "2000-01-01" : "2099-01-01",
    cantidad: 2, condicion: "utilizable",
  }));
  lineas.push({ ...lineas[49], cantidad: 1, condicion: "cuarentena" });
  for (let inicio = 0; inicio < lineas.length; inicio += 25) {
    const recepcion = await confirmarRecepcion(conexion, identidad, sede, randomUUID(), {
      ubicacionId: "farmacia-principal", procedencia: "QA", documento: "PL-018-" + inicio,
      lineas: lineas.slice(inicio, inicio + 25),
    });
    assert.ok(recepcion?.id);
  }

  const primera = await consultarExistencias(conexion, identidad, sede, "");
  assert.equal(primera.items.length, 50);
  assert.equal(primera.siguiente, primera.items.at(-1).cursor);
  assert.deepEqual(primera.items.map(i => i.lote), lineas.slice(0, 50).map(i => i.lote));
  assert.deepEqual(
    primera.items.slice(-1).map(i => [i.lote, i.condicion, i.cantidad, i.disponible]),
    [["QA-050", "cuarentena", "1", "0"]],
  );
  const segunda = await consultarExistencias(conexion, identidad, sede, primera.siguiente);
  assert.deepEqual(segunda.items.map(i => [i.lote, i.condicion, i.cantidad, i.disponible]), [
    ["QA-050", "utilizable", "2", "2"],
    ["QA-051", "utilizable", "2", "0"],
  ]);
  assert.equal(segunda.siguiente, null);
  assert.equal(new Set([...primera.items, ...segunda.items].map(i => i.cursor)).size, 52);
  assert.equal(await consultarExistencias(conexion, identidad, "sede-02", primera.siguiente), null);
});
