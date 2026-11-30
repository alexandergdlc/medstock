import { crearApi } from "./api.ts";
import { leerAcceso, leerUbicaciones } from "./acceso/repositorio.ts";
import { crearVerificador } from "./acceso/sesion.ts";

type Configuracion = {
  MEDSTOCK_AUTH_ISSUER?: string;
  HYPERDRIVE?: { connectionString: string };
};

let emisorConfigurado: string | undefined;
let verificar: ReturnType<typeof crearVerificador> | undefined;

export default {
  fetch(request: Request, env: Configuracion): Promise<Response> {
    return crearApi({
      verificar(token) {
        const emisor = env.MEDSTOCK_AUTH_ISSUER;
        if (!emisor) throw new Error("Emisor sin configurar");
        if (emisorConfigurado !== emisor || !verificar) {
          verificar = crearVerificador(emisor);
          emisorConfigurado = emisor;
        }
        return verificar(token);
      },
      leerAcceso: (identidad) => leerAcceso(env.HYPERDRIVE?.connectionString, identidad),
      leerUbicaciones: (identidad, sede) =>
        leerUbicaciones(env.HYPERDRIVE?.connectionString, identidad, sede),
    })(request);
  },
};
