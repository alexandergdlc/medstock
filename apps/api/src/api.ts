import type { Identidad } from "./acceso/sesion.ts";
import type { Acceso, Ubicacion } from "./acceso/repositorio.ts";

type Dependencias = {
  verificar(token: string): Promise<Identidad | null>;
  leerAcceso(identidad: Identidad): Promise<Acceso | null>;
  leerUbicaciones(identidad: Identidad, sede: string): Promise<Ubicacion[] | null>;
};

const headers = { "Cache-Control": "no-store" };

export function crearApi(dependencias: Dependencias) {
  return async (request: Request): Promise<Response> => {
    const ruta = new URL(request.url).pathname;
    const sede = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/ubicaciones$/)?.[1];

    if (ruta !== "/api/health" && ruta !== "/api/sesion" && !sede) {
      return Response.json({ codigo: "RUTA_NO_ENCONTRADA" }, { status: 404, headers });
    }
    if (request.method !== "GET") {
      return Response.json(
        { codigo: "METODO_NO_PERMITIDO" },
        { status: 405, headers: { ...headers, Allow: "GET" } },
      );
    }
    if (ruta === "/api/health") {
      return Response.json({ servicio: "medstock-api", estado: "ok" }, { headers });
    }

    const token = request.headers.get("Authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
    const faltaSesion = () => Response.json(
      { codigo: "SESION_INVALIDA" },
      { status: 401, headers: { ...headers, "WWW-Authenticate": "Bearer" } },
    );
    if (!token || token.length > 8192) return faltaSesion();

    try {
      const identidad = await dependencias.verificar(token);
      if (!identidad) return faltaSesion();
      const resultado = sede
        ? await dependencias.leerUbicaciones(identidad, sede)
        : await dependencias.leerAcceso(identidad);
      if (resultado === null) {
        return Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers });
      }
      return Response.json(sede ? { ubicaciones: resultado } : resultado, { headers });
    } catch {
      return Response.json({ codigo: "SERVICIO_NO_DISPONIBLE" }, { status: 503, headers });
    }
  };
}
