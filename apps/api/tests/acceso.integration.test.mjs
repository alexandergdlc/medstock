import assert from "node:assert/strict";
import { test } from "node:test";
import { customFetch, exportJWK, generateKeyPair, SignJWT } from "jose";
import postgres from "postgres";
import { crearApi } from "../src/api.ts";
import { crearVerificador } from "../src/acceso/sesion.ts";
import { leerAcceso, leerUbicaciones } from "../src/acceso/repositorio.ts";

function conexionQa(nombre) {
  const url = new URL(process.env[nombre]);
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/medstock_qa") {
    throw new Error("La prueba requiere la base local desechable medstock_qa");
  }
  return url.href;
}

test("sesión firmada y autorización vigente sobre PostgreSQL QA", async (t) => {
  const admin = postgres(conexionQa("MEDSTOCK_TEST_ADMIN_URL"), { max: 1 });
  t.after(() => admin.end());
  const conexion = conexionQa("MEDSTOCK_TEST_API_URL");
  const urlConexion = new URL(conexion);
  const camposConexion = {
    host: urlConexion.hostname,
    port: Number(urlConexion.port || 5432),
    user: decodeURIComponent(urlConexion.username),
    password: decodeURIComponent(urlConexion.password),
    database: urlConexion.pathname.slice(1),
  };
  const emisor = "https://identidad-qa.invalid/auth/v1";
  const sujetos = {
    farmacia: "00000000-0000-4000-8000-000000000001",
    solicitante: "00000000-0000-4000-8000-000000000002",
    sinVinculo: "00000000-0000-4000-8000-000000000003",
  };
  await admin.begin(async (sql) => {
    await sql`INSERT INTO medstock.trabajadores (id) VALUES ('qa-farmacia'), ('qa-solicitante')`;
    await sql`
      INSERT INTO medstock.identidades (emisor, sujeto, trabajador_id) VALUES
        (${emisor}, ${sujetos.farmacia}, 'qa-farmacia'),
        (${emisor}, ${sujetos.solicitante}, 'qa-solicitante')
    `;
    await sql`
      INSERT INTO medstock.asignaciones_sede (trabajador_id, sede_id, rol) VALUES
        ('qa-farmacia', 'sede-01', 'farmacia'),
        ('qa-solicitante', 'sede-01', 'solicitante')
    `;
  });

  const llaves = await generateKeyPair("ES256");
  const otraLlave = await generateKeyPair("ES256");
  const jwk = { ...await exportJWK(llaves.publicKey), kid: "qa", alg: "ES256" };
  const api = crearApi({
    verificar: crearVerificador(emisor, {
      [customFetch]: async (url) => {
        assert.equal(String(url), emisor + "/.well-known/jwks.json");
        return Response.json({ keys: [jwk] });
      },
    }),
    leerAcceso: (identidad) => leerAcceso(conexion, identidad),
    leerUbicaciones: (identidad, sede) => leerUbicaciones(camposConexion, identidad, sede),
  });

  function firmar(sujeto, opciones = {}) {
    return new SignJWT({ user_metadata: { rol: "administrador", sede: "sede-02" } })
      .setProtectedHeader({ alg: "ES256", kid: "qa" })
      .setIssuer(opciones.emisor ?? emisor)
      .setAudience(opciones.audiencia ?? "authenticated")
      .setSubject(sujeto)
      .setExpirationTime(opciones.exp ?? "5m")
      .sign(opciones.llave ?? llaves.privateKey);
  }

  function obtener(ruta, jwt) {
    const headers = jwt ? { Authorization: "Bearer " + jwt } : {};
    return api(new Request("https://medstock.invalid" + ruta, { headers }));
  }

  const sede1 = "/api/sedes/sede-01/ubicaciones";
  const jwt = await firmar(sujetos.farmacia);
  assert.equal((await obtener(sede1)).status, 401);
  for (const opciones of [
    { exp: 1 }, { audiencia: "anon" }, { emisor: "https://otro.invalid/auth/v1" },
    { llave: otraLlave.privateKey },
  ]) {
    assert.equal((await obtener(sede1, await firmar(sujetos.farmacia, opciones))).status, 401);
  }
  assert.equal((await obtener(sede1, await firmar(sujetos.sinVinculo))).status, 403);
  assert.equal((await obtener(sede1, await firmar(sujetos.solicitante))).status, 403);
  assert.equal((await obtener("/api/sedes/sede-02/ubicaciones", jwt)).status, 403);
  const sesion = await obtener("/api/sesion", jwt);
  assert.equal(sesion.status, 200);
  assert.equal(sesion.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await sesion.json(), {
    actorId: "qa-farmacia", asignaciones: [{ sedeId: "sede-01", rol: "farmacia" }],
  });
  const ubicaciones = await obtener(sede1, jwt);
  assert.equal(ubicaciones.status, 200);
  assert.deepEqual(await ubicaciones.json(), {
    ubicaciones: [{ id: "farmacia-principal", nombre: "Farmacia principal" }],
  });

  const sede4 = "/api/sedes/sede-04/ubicaciones";
  assert.equal((await obtener(sede4, jwt)).status, 403);
  await admin.begin(async (sql) => {
    await sql`INSERT INTO medstock.sedes (id,nombre,zona_horaria)
      VALUES ('sede-04','Cuarta sede sintética','America/Lima')`;
    await sql`INSERT INTO medstock.ubicaciones (sede_id,id,nombre)
      VALUES ('sede-04','farmacia-principal','Farmacia de la cuarta sede')`;
  });
  assert.equal((await obtener(sede4, jwt)).status, 403);
  await admin`INSERT INTO medstock.asignaciones_sede (trabajador_id,sede_id,rol)
    VALUES ('qa-farmacia','sede-04','farmacia')`;
  const cuarta = await obtener(sede4, jwt);
  assert.equal(cuarta.status, 200);
  assert.deepEqual(await cuarta.json(), {
    ubicaciones: [{ id: "farmacia-principal", nombre: "Farmacia de la cuarta sede" }],
  });

  await admin`UPDATE medstock.asignaciones_sede SET activa = false WHERE trabajador_id = 'qa-farmacia'`;
  assert.equal((await obtener(sede1, jwt)).status, 403);
  assert.equal((await obtener(sede4, jwt)).status, 403);
  const revocada = await obtener("/api/sesion", jwt);
  assert.deepEqual((await revocada.json()).asignaciones, []);
  await admin`UPDATE medstock.trabajadores SET activo = false WHERE id = 'qa-farmacia'`;
  assert.equal((await obtener("/api/sesion", jwt)).status, 403);

  const soloLectura = postgres(conexion, { max: 1 });
  t.after(() => soloLectura.end());
  await assert.rejects(soloLectura`UPDATE medstock.trabajadores SET activo = true`, { code: "42501" });
});
