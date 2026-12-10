import { autorizacion, solicitud } from "./solicitudes/entrada.ts";
import type { Identidad } from "./acceso/sesion.ts";
import type { Acceso, Ubicacion } from "./acceso/repositorio.ts";
import { ErrorInventario, leerJson, producto, recepcion, uuid } from "./inventario/entrada.ts";

type Dependencias = {
  verificar(token: string): Promise<Identidad | null>;
  leerAcceso(identidad: Identidad): Promise<Acceso | null>;
  leerUbicaciones(identidad: Identidad, sede: string): Promise<Ubicacion[] | null>;
  solicitudes?: {
    servicios?(identidad: Identidad, sede: string): Promise<unknown>;
    crear(identidad: Identidad, sede: string, datos: ReturnType<typeof solicitud>): Promise<unknown>;
    leer(identidad: Identidad, sede: string, id: string): Promise<unknown>;
    autorizar(identidad: Identidad, sede: string, id: string, datos: ReturnType<typeof autorizacion>): Promise<unknown>;
  };
  inventario?: {
    listarCatalogo(identidad: Identidad, sede: string, cursor: string): Promise<unknown>;
    registrarProducto(identidad: Identidad, sede: string, entrada: ReturnType<typeof producto>): Promise<unknown>;
    confirmarRecepcion(identidad: Identidad, sede: string, clave: string, entrada: ReturnType<typeof recepcion>): Promise<{ id: string; repetida: boolean } | null>;
    consultarExistencias(identidad: Identidad, sede: string, cursor: string): Promise<unknown>;
  };
};

const headers = { "Cache-Control": "no-store" };

export function crearApi(dependencias: Dependencias) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const ruta = url.pathname;
    const [, sede, recurso] = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/(ubicaciones|catalogo|recepciones|existencias)$/) ?? [];

    const demanda = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/solicitudes(?:\/([^/]+)(\/autorizaciones)?)?$/);
    if (ruta !== "/api/health" && ruta !== "/api/sesion" && !sede && !demanda) {
      return Response.json({ codigo: "RUTA_NO_ENCONTRADA" }, { status: 404, headers });
    }
    const metodos = demanda ? (demanda[2] ? [demanda[3] ? "POST" : "GET"] : ["GET", "POST"]) : recurso === "recepciones" ? ["POST"] : recurso === "catalogo" ? ["GET", "POST"] : ["GET"];
    if (!metodos.includes(request.method)) {
      return Response.json(
        { codigo: "METODO_NO_PERMITIDO" },
        { status: 405, headers: { ...headers, Allow: metodos.join(", ") } },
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
      if (demanda) {
        const [, sedeDemanda, id, decidir] = demanda;
        if (id && !uuid.test(id)) return Response.json({ codigo: "RUTA_NO_ENCONTRADA" }, { status: 404, headers });
        const modulo = dependencias.solicitudes;
        if (!modulo) return Response.json({ codigo: "SERVICIO_NO_DISPONIBLE" }, { status: 503, headers });
        const resultado = !id && request.method === "GET"
          ? await modulo.servicios?.(identidad, sedeDemanda) ?? { servicios: [] }
          : decidir
          ? await modulo.autorizar(identidad, sedeDemanda, id, autorizacion(await leerJson(request)))
          : id ? await modulo.leer(identidad, sedeDemanda, id)
            : await modulo.crear(identidad, sedeDemanda, solicitud(await leerJson(request)));
        return resultado === null
          ? Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers })
          : Response.json(resultado, { status: request.method === "POST" ? 201 : 200, headers });
      }
      if (sede && recurso !== "ubicaciones") {
        return await manejarInventario(dependencias.inventario, request, url, identidad, sede, recurso);
      }
      const resultado = sede
        ? await dependencias.leerUbicaciones(identidad, sede)
        : await dependencias.leerAcceso(identidad);
      if (resultado === null) {
        return Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers });
      }
      return Response.json(sede ? { ubicaciones: resultado } : resultado, { headers });
    } catch (error) {
      if (error instanceof ErrorInventario) return Response.json({ codigo: error.codigo }, { status: error.status, headers });
      return Response.json({ codigo: "SERVICIO_NO_DISPONIBLE" }, { status: 503, headers });
    }
  };
}

async function manejarInventario(
  inventario: Dependencias["inventario"], request: Request, url: URL, identidad: Identidad, sede: string, recurso: string,
) {
  if (!inventario) return Response.json({ codigo: "SERVICIO_NO_DISPONIBLE" }, { status: 503, headers });
  let resultado: unknown;
  let status = 200;
  if (request.method === "GET") {
    const cursor = url.searchParams.get("cursor") ?? "";
    if (cursor.length > 512 || /[\u0000-\u001f\u007f]/.test(cursor)) throw new ErrorInventario("CURSOR_INVALIDO");
    resultado = recurso === "catalogo"
      ? await inventario.listarCatalogo(identidad, sede, cursor)
      : await inventario.consultarExistencias(identidad, sede, cursor);
  } else if (recurso === "catalogo") {
    resultado = await inventario.registrarProducto(identidad, sede, producto(await leerJson(request)));
    status = 201;
  } else {
    const clave = request.headers.get("Idempotency-Key");
    if (!clave || !uuid.test(clave)) throw new ErrorInventario("CLAVE_INVALIDA");
    const recibida = await inventario.confirmarRecepcion(identidad, sede, clave, recepcion(await leerJson(request)));
    resultado = recibida;
    status = recibida?.repetida ? 200 : 201;
  }
  if (resultado === null) return Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers });
  return Response.json(resultado, { status, headers });
}
