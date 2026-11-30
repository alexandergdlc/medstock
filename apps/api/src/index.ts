import { crearApi } from "./api.ts";
import { leerAcceso, leerUbicaciones } from "./acceso/repositorio.ts";
import { crearVerificador } from "./acceso/sesion.ts";
import { confirmarSesion } from "./acceso/sesion-vigente.ts";

type Configuracion = {
  MEDSTOCK_AUTH_ISSUER?: string;
  MEDSTOCK_AUTH_PUBLIC_KEY?: string;
  HYPERDRIVE?: { connectionString: string };
};

let emisorConfigurado: string | undefined;
let verificar: ReturnType<typeof crearVerificador> | undefined;

export default {
  fetch(request: Request, env: Configuracion): Promise<Response> {
    return crearApi({
      async verificar(token) {
        const emisor = env.MEDSTOCK_AUTH_ISSUER;
        if (!emisor) throw new Error("Emisor sin configurar");
        if (emisorConfigurado !== emisor || !verificar) {
          verificar = crearVerificador(emisor);
          emisorConfigurado = emisor;
        }
        const identidad = await verificar(token);
        return identidad ? confirmarSesion(identidad, token, env.MEDSTOCK_AUTH_PUBLIC_KEY) : null;
      },
      leerAcceso: (identidad) => leerAcceso(env.HYPERDRIVE?.connectionString, identidad),
      leerUbicaciones: (identidad, sede) =>
        leerUbicaciones(env.HYPERDRIVE?.connectionString, identidad, sede),
    })(request);
  },
};
