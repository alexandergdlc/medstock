import postgres from "postgres";
import { crearWorker } from "./api.mjs";

export default crearWorker({
  postgres,
  conexion: (env) => env.PL003_DATABASE_URL,
  async identificar(request) {
    const token = request.headers.get("Authorization")?.match(/^Bearer ([\w-]{32,128})$/)?.[1];
    if (!token) return null;
    const huella = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    return Array.from(new Uint8Array(huella), (byte) => byte.toString(16).padStart(2, "0")).join("");
  },
  async buscarActor(tx, huella) {
    const [identidad] = await tx`SELECT actor FROM identidades_http WHERE huella = ${huella}`;
    return identidad?.actor;
  },
});
