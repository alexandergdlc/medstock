import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import postgres from "postgres";

const origenAuth = "https://auth-qa.invalid";
const emisor = origenAuth + "/auth/v1";
const sede = "sede-03";
const ubicacion = "farmacia-principal";
const rutaSede = "/api/sedes/" + sede;
const raiz = ruta => fileURLToPath(new URL("../../" + ruta, import.meta.url));

function conexionLocal(variable) {
  const url = new URL(process.env[variable]);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/medstock_qa");
  return url.href;
}

async function prepararIdentidades(admin) {
  const sufijo = randomUUID().slice(0, 8);
  const operador = { id: "e2e-farmacia-" + sufijo, sujeto: randomUUID() };
  const solicitante = { id: "e2e-solicitante-" + sufijo, sujeto: randomUUID() };
  const producto = "insumo-e2e-" + sufijo;
  const servicio = "servicio-e2e-" + sufijo;
  const lote = "LOTE-" + sufijo;
  await admin.begin(async sql => {
    await sql`INSERT INTO medstock.trabajadores (id) VALUES (${operador.id}), (${solicitante.id})`;
    await sql`INSERT INTO medstock.identidades (emisor,sujeto,trabajador_id) VALUES
      (${emisor},${operador.sujeto},${operador.id}), (${emisor},${solicitante.sujeto},${solicitante.id})`;
    await sql`INSERT INTO medstock.asignaciones_sede (trabajador_id,sede_id,rol) VALUES
      (${operador.id},${sede},'farmacia'), (${solicitante.id},${sede},'solicitante')`;
    await sql`INSERT INTO medstock.servicios (sede_id,id,nombre) VALUES (${sede},${servicio},'Servicio E2E')`;
    await sql`INSERT INTO medstock.asignaciones_servicio (sede_id,servicio_id,trabajador_id)
      VALUES (${sede},${servicio},${solicitante.id})`;
    await sql`INSERT INTO medstock.productos (id,tipo,descripcion,unidad_base,fabricante)
      VALUES (${producto},'insumo',${producto},'unidad','QA')`;
    await sql`INSERT INTO medstock.presentaciones (producto_id,id,factor) VALUES (${producto},'unidad',1)`;
  });
  return { operador, solicitante, producto, servicio, lote };
}

test("dos roles completan recepción, solicitud, autorización, despacho parcial y conciliación", async ({ browser }) => {
  test.setTimeout(90_000);
  const conexionApi = conexionLocal("MEDSTOCK_TEST_API_URL");
  const admin = postgres(conexionLocal("MEDSTOCK_TEST_ADMIN_URL"), { max: 1 });
  const sesiones = new Map();
  const contextos = [];
  let worker;
  try {
    const { operador, solicitante, producto, servicio, lote } = await prepararIdentidades(admin);
    const llaves = await generateKeyPair("ES256");
    const jwk = { ...await exportJWK(llaves.publicKey), kid: "qa-e2e", alg: "ES256" };
    worker = new Miniflare(convertV4MiniflareOptions({
      host: "127.0.0.1",
      name: "inventario-e2e",
      compatibilityDate: "2026-11-30",
      compatibilityFlags: ["nodejs_compat"],
      scriptPath: raiz("apps/api/dist/index.js"),
      modules: true,
      bindings: { MEDSTOCK_AUTH_ISSUER: emisor, MEDSTOCK_AUTH_PUBLIC_KEY: "sb_publishable_fixture" },
      hyperdrives: { HYPERDRIVE: conexionApi },
      assets: {
        directory: raiz("apps/web/dist"),
        run_worker_first: ["/api/*"],
        routerConfig: { has_user_worker: true },
      },
      outboundService: async request => {
        const url = new URL(request.url);
        if (url.href === emisor + "/.well-known/jwks.json") return Response.json({ keys: [jwk] });
        if (url.href === emisor + "/user") {
          const usuario = sesiones.get(request.headers.get("Authorization"));
          if (usuario) return Response.json(usuario);
        }
        return new Response(null, { status: 403 });
      },
    }));
    const url = (await worker.ready).href;

    async function iniciar(actor, opciones) {
      const correo = actor.id + "@auth-qa.invalid";
      const token = await new SignJWT({ role: "authenticated" })
        .setProtectedHeader({ alg: "ES256", kid: "qa-e2e" })
        .setIssuer(emisor).setAudience("authenticated").setSubject(actor.sujeto)
        .setExpirationTime("10m").sign(llaves.privateKey);
      const usuario = { id: actor.sujeto, email: correo, aud: "authenticated" };
      sesiones.set("Bearer " + token, usuario);
      const contexto = await browser.newContext(opciones);
      contextos.push(contexto);
      contexto.setDefaultTimeout(10_000);
      await contexto.route(origenAuth + "/auth/v1/token?grant_type=password", async route => {
        const headers = {
          "Access-Control-Allow-Origin": new URL(url).origin,
          "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
          "Access-Control-Allow-Methods": "OPTIONS, POST",
        };
        if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
        assert.equal(route.request().postDataJSON().email, correo);
        await route.fulfill({ headers, json: {
          access_token: token, refresh_token: "fixture", expires_in: 600, token_type: "bearer", user: usuario,
        } });
      });
      const pagina = await contexto.newPage();
      await pagina.goto(url);
      await pagina.getByLabel("Correo de trabajo").fill(correo);
      await pagina.keyboard.press("Tab");
      await expect(pagina.getByLabel("Contraseña")).toBeFocused();
      await pagina.keyboard.type("contrasena-sintetica");
      await pagina.keyboard.press("Enter");
      await expect(pagina.getByRole("heading", { name: "Mi acceso" })).toBeVisible();
      await expect(pagina.getByText(actor.id, { exact: true })).toBeVisible();
      await pagina.getByLabel("Sede de trabajo").selectOption(sede);
      await expect(pagina.getByLabel("Sede de trabajo").locator('option[value="sede-01"]')).toHaveCount(0);
      expect(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      return { pagina, autorizacion: "Bearer " + token };
    }

    const anonima = await fetch(new URL("/api/sesion", url));
    expect(anonima.status, await anonima.text()).toBe(401);
    const { pagina: farmacia } = await iniciar(operador, { viewport: { width: 1366, height: 900 } });
    const { pagina: servicioPagina, autorizacion } = await iniciar(solicitante, { viewport: { width: 360, height: 800 } });
    const inventario = farmacia.getByRole("region", { name: /Inventario/ });
    const solicitudes = pagina => pagina.getByRole("region", { name: "Solicitudes de " + sede });

    await test.step("Navegación de módulos por rol, con teclado y en móvil", async () => {
      const menuFarmacia = farmacia.getByRole("navigation", { name: "Módulos de la sede" });
      await expect(menuFarmacia.getByRole("link", { name: "Controles de lotes" })).toBeVisible();
      const accesoFarmacia = farmacia.getByRole("region", { name: "Mi acceso" });
      await expect(accesoFarmacia.getByText("Farmacia principal", { exact: true })).toBeVisible();
      await menuFarmacia.getByRole("link", { name: "Inventario" }).press("Enter");
      await expect(farmacia.locator("#modulo-inventario")).toBeFocused();
      const menuSolicitante = servicioPagina.getByRole("navigation", { name: "Módulos de la sede" });
      await expect(menuSolicitante.getByRole("link", { name: "Controles de lotes" })).toHaveCount(0);
      const accesoSolicitante = servicioPagina.getByRole("region", { name: "Mi acceso" });
      await expect(accesoSolicitante.getByText("Consultando ubicaciones…")).toHaveCount(0);
      await menuSolicitante.getByRole("link", { name: "Solicitudes" }).click();
      await expect(servicioPagina.locator("#modulo-solicitudes")).toBeFocused();
      await expect(solicitudes(servicioPagina)).toBeVisible();
    });

    await test.step("Recepción de 5 unidades y consulta del lote", async () => {
      await inventario.getByRole("button", { name: "Recepción", exact: true }).click();
      await inventario.getByLabel("Ubicación", { exact: true }).selectOption(ubicacion);
      await inventario.getByLabel("Procedencia").fill("Almacén de origen");
      await inventario.getByLabel("Documento").fill("GR-" + lote);
      await inventario.getByLabel("Producto", { exact: true }).selectOption(producto);
      await inventario.getByLabel("Presentación", { exact: true }).selectOption("unidad");
      await inventario.getByLabel("Lote", { exact: true }).fill(lote);
      await inventario.getByLabel(/Vencimiento/).fill("2099-01-01");
      await inventario.getByLabel("Cantidad de presentaciones").fill("5");
      await inventario.getByRole("button", { name: "Confirmar recepción" }).click();
      await expect(inventario.getByRole("status")).toContainText("Recepción confirmada");
      await inventario.getByRole("button", { name: "Existencias", exact: true }).click();
      await expect(inventario.getByRole("row").filter({ hasText: lote }).getByRole("cell").last()).toHaveText("5");
    });

    let referencia;
    await test.step("Solicitud de 8 unidades y acceso restringido", async () => {
      const panel = solicitudes(servicioPagina);
      await panel.getByRole("button", { name: "Nueva solicitud" }).click();
      await panel.getByLabel("Servicio de destino").selectOption(servicio);
      await panel.getByLabel("Producto 1").selectOption(producto);
      await panel.getByLabel("Unidades solicitadas 1").fill("8");
      await panel.getByRole("button", { name: "Registrar solicitud" }).click();
      await expect(panel.getByRole("status")).toHaveText("Solicitud registrada.");
      referencia = await panel.getByLabel("Referencia de solicitud").inputValue();
      expect(referencia).toMatch(/^[a-f0-9-]{36}$/i);
      await expect(panel.getByRole("button", { name: "Guardar decisión" })).toHaveCount(0);
      expect(await servicioPagina.evaluate(async ([ruta, jwt]) => {
        const respuesta = await fetch(ruta, { headers: { Authorization: jwt } });
        return respuesta.status;
      }, ["/api/sedes/sede-01/ubicaciones", autorizacion])).toBe(403);
    });

    const panel = solicitudes(farmacia);
    await test.step("Autorización de 8 unidades sin descontar el lote", async () => {
      await panel.getByLabel("Referencia de solicitud").fill(referencia);
      await panel.getByRole("button", { name: "Consultar solicitud" }).click();
      await panel.getByLabel("Ubicación de origen").selectOption(ubicacion);
      await panel.getByLabel(/Autorizar línea/).fill("8");
      await panel.getByRole("button", { name: "Guardar decisión" }).click();
      await expect(panel.getByRole("status").filter({ hasText: "Autorización registrada." })).toBeVisible();
      await inventario.getByRole("button", { name: "Catálogo", exact: true }).click();
      await inventario.getByRole("button", { name: "Existencias", exact: true }).click();
      await expect(inventario.getByRole("row").filter({ hasText: lote }).getByRole("cell").last()).toHaveText("5");
    });

    await test.step("Aceptación del parcial, 5 entregadas, 3 pendientes y saldo libre 0", async () => {
      await panel.getByRole("button", { name: "Abrir despacho" }).click();
      await panel.getByRole("button", { name: "Evaluar lotes" }).click();
      await expect(panel.getByRole("region", { name: "Lotes propuestos" })).toContainText(lote);
      await panel.getByLabel("Referencia de la evidencia").fill("Aceptación de " + solicitante.id);
      const saldoActualizado = farmacia.waitForResponse(respuesta =>
        new URL(respuesta.url()).pathname === rutaSede + "/existencias" && respuesta.ok());
      await panel.getByRole("button", { name: "Registrar aceptación y confirmar parcial" }).click();
      await expect(panel.getByRole("status").filter({ hasText: "Constancia de despacho" }))
        .toContainText("5 entregadas y 3 pendientes");
      await saldoActualizado;
      // La vista de existencias omite lotes agotados.
      await expect(inventario.getByRole("row").filter({ hasText: lote })).toHaveCount(0);
      const [movimientos] = await admin`
        SELECT (SELECT sum(l.cantidad_base)::int
                FROM medstock.lineas_recepcion l
                JOIN medstock.recepciones r ON r.id = l.recepcion_id
                WHERE r.sede_id = ${sede} AND l.producto_id = ${producto} AND l.lote = ${lote}) AS recibidas,
               (SELECT sum(unidades)::int FROM medstock.salidas_lote
                WHERE solicitud_id = ${referencia} AND producto_id = ${producto} AND lote = ${lote}) AS entregadas`;
      expect(movimientos).toEqual({ recibidas: 5, entregadas: 5 });
    });
  } finally {
    await Promise.all(contextos.map(contexto => contexto.close()));
    await Promise.all([worker?.dispose(), admin.end()]);
  }
});
