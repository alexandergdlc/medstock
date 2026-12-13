import { mkdir, readFile, writeFile } from "node:fs/promises";

const url = process.env.VITE_SUPABASE_URL?.trim();
const clave = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const hyperdrive = process.env.MEDSTOCK_APP_HYPERDRIVE_ID?.trim();
const ayudaModo = process.env.MEDSTOCK_AYUDA_MODO?.trim();
const produccion = process.argv[2] === "--produccion";
const perfil = produccion ? "produccion" : "ensayo";

if (!url || !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(url)) {
  throw new Error(`Configura VITE_SUPABASE_URL con el origen HTTPS del proyecto de ${perfil}.`);
}
if (!clave || !/^sb_publishable_[\w-]+$/.test(clave)) {
  throw new Error("Configura VITE_SUPABASE_PUBLISHABLE_KEY con la clave publicable del proyecto.");
}
if (!hyperdrive || !/^[a-f0-9]{32}$/i.test(hyperdrive)) {
  throw new Error(`Configura MEDSTOCK_APP_HYPERDRIVE_ID con el ID de Hyperdrive de ${perfil}.`);
}
if (ayudaModo && ayudaModo !== "workers-free-verificado") {
  throw new Error("MEDSTOCK_AYUDA_MODO debe estar vacío o ser workers-free-verificado.");
}
if (produccion && (url === "https://soyixwgnoptkfpdclfyo.supabase.co" ||
  hyperdrive.toLowerCase() === "cd6a764102ec44b396b7c3c74e6684bd" || ayudaModo)) {
  throw new Error("Producción requiere Supabase y Hyperdrive propios y la guía estática inicial.");
}

const api = new URL("../apps/api/", import.meta.url);
const base = JSON.parse(await readFile(new URL("wrangler.jsonc", api), "utf8"));
const configuracion = {
  ...base,
  name: produccion ? "medstock-app-produccion" : "medstock-app-ensayo",
  main: "../src/index.ts",
  workers_dev: !produccion,
  ...(produccion && { routes: [{ pattern: "app.medstock.trade", custom_domain: true }] }),
  assets: {
    directory: "../../web/dist",
    not_found_handling: "single-page-application",
    run_worker_first: ["/api/*"],
  },
  vars: {
    MEDSTOCK_AUTH_ISSUER: `${url}/auth/v1`,
    MEDSTOCK_AUTH_PUBLIC_KEY: clave,
    ...(ayudaModo && { MEDSTOCK_AYUDA_MODO: ayudaModo }),
    ...(process.env.MEDSTOCK_RESERVA_VIGENCIA_SEGUNDOS && {
      MEDSTOCK_RESERVA_VIGENCIA_SEGUNDOS: process.env.MEDSTOCK_RESERVA_VIGENCIA_SEGUNDOS,
    }),
  },
  hyperdrive: [{ binding: "HYPERDRIVE", id: hyperdrive }],
  ...(ayudaModo && { ai: { binding: "AI" } }),
  observability: { enabled: true },
};

const salida = new URL(".wrangler/", api);
await mkdir(salida, { recursive: true });
await writeFile(new URL(`${perfil}.json`, salida), JSON.stringify(configuracion, null, 2) + "\n");
