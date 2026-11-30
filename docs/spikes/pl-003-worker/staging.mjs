import postgres from "postgres";
import { crearWorker } from "./api.mjs";
import { identificarSesion } from "./identidad-jwt.mjs";

export default crearWorker({
  postgres,
  conexion: (env) => env.HYPERDRIVE.connectionString,
  identificar: identificarSesion,
  async buscarActor(tx, { issuer, sub }) {
    const [identidad] = await tx`
      SELECT actor FROM identidades_jwt WHERE emisor = ${issuer} AND sujeto = ${sub}::uuid
    `;
    return identidad?.actor;
  },
});
