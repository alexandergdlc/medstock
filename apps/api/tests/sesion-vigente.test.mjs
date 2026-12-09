import assert from "node:assert/strict";
import { test } from "node:test";
import { crearApi } from "../src/api.ts";
import { confirmarSesion } from "../src/acceso/sesion-vigente.ts";

test("rechaza el mismo token cuando Supabase termina la sesión", async () => {
  const identidad = { emisor: "https://auth-qa.invalid/auth/v1", sujeto: "usuario-de-qa" };
  const token = "token-de-prueba";
  let sesionActiva = true;
  let consultasSQL = 0;
  const api = crearApi({
    verificar: (jwt) => confirmarSesion(identidad, jwt, "sb_publishable_prueba", async (url, opciones) => {
      assert.equal(url.href, identidad.emisor + "/user");
      assert.equal(opciones.headers.Authorization, "Bearer " + token);
      assert.equal(opciones.headers.apikey, "sb_publishable_prueba");
      return sesionActiva
        ? Response.json({ id: identidad.sujeto })
        : Response.json({ code: "session_not_found" }, { status: 403 });
    }),
    leerAcceso: async () => {
      consultasSQL++;
      return { actorId: "qa", asignaciones: [] };
    },
    leerUbicaciones: async () => { throw new Error("ruta inesperada"); },
  });
  const pedir = () => api(new Request("https://medstock.invalid/api/sesion", {
    headers: { Authorization: "Bearer " + token },
  }));

  assert.equal((await pedir()).status, 200);
  sesionActiva = false;
  const revocada = await pedir();
  assert.equal(revocada.status, 401);
  assert.equal(revocada.headers.get("Cache-Control"), "no-store");
  assert.equal(consultasSQL, 1);
});

test("distingue una identidad distinta de una caída de Supabase", async () => {
  const identidad = { emisor: "https://auth-qa.invalid/auth/v1", sujeto: "usuario-de-qa" };
  const clave = "sb_publishable_prueba";
  assert.equal(await confirmarSesion(identidad, "jwt", clave,
    async () => Response.json({ id: "otro" })), null);
  await assert.rejects(confirmarSesion(identidad, "jwt", clave,
    async () => new Response(null, { status: 503 })), /no disponible/);
  await assert.rejects(confirmarSesion(identidad, "jwt", clave, async (_url, opciones) => {
    assert.equal(opciones.redirect, "manual");
    return Response.redirect("https://otro.invalid/", 302);
  }), /no disponible/);
  await assert.rejects(confirmarSesion(identidad, "jwt", undefined,
    async () => { throw new Error("No debe llegar al proveedor"); }), /clave publicable/);
});

test("una interrupción de Auth o PostgreSQL devuelve 503 y el acceso se recupera", async () => {
  const identidad = { emisor: "https://auth-qa.invalid/auth/v1", sujeto: "usuario-de-qa" };
  let estadoAuth = 200;
  let baseDisponible = true;
  let consultasSQL = 0;
  const api = crearApi({
    verificar: (jwt) => confirmarSesion(identidad, jwt, "sb_publishable_prueba", async () => {
      if (estadoAuth === 200) return Response.json({ id: identidad.sujeto });
      return new Response(null, { status: estadoAuth });
    }),
    leerAcceso: async () => { throw new Error("ruta inesperada"); },
    leerUbicaciones: async () => {
      consultasSQL++;
      if (!baseDisponible) throw new Error("conexión interrumpida");
      return [{ id: "farmacia-principal", nombre: "Farmacia principal" }];
    },
  });
  const pedir = () => api(new Request("https://medstock.invalid/api/sedes/sede-01/ubicaciones", {
    headers: { Authorization: "Bearer token-de-prueba" },
  }));
  async function comprobarIndisponibilidad() {
    const respuesta = await pedir();
    assert.equal(respuesta.status, 503);
    assert.equal(respuesta.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await respuesta.json(), { codigo: "SERVICIO_NO_DISPONIBLE" });
  }

  assert.equal((await pedir()).status, 200);
  for (const estado of [429, 503]) {
    estadoAuth = estado;
    await comprobarIndisponibilidad();
  }
  assert.equal(consultasSQL, 1);

  estadoAuth = 200;
  baseDisponible = false;
  await comprobarIndisponibilidad();
  assert.equal(consultasSQL, 2);

  baseDisponible = true;
  const recuperada = await pedir();
  assert.equal(recuperada.status, 200);
  assert.deepEqual(await recuperada.json(), {
    ubicaciones: [{ id: "farmacia-principal", nombre: "Farmacia principal" }],
  });
});
