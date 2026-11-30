import postgres from "./postgres/cf/src/index.js";

const IDENTIFICADOR = /^[a-z0-9-]{1,64}$/;
const CLAVE = /^[a-zA-Z0-9-]{1,80}$/;
const MAX_BODY = 4096;

function error(estado, codigo) {
  return { estado, resultado: { codigo } };
}

async function huellaToken(request) {
  const token = request.headers.get("Authorization")?.match(/^Bearer ([\w-]{32,128})$/)?.[1];
  if (!token) return null;
  const huella = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(huella), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function leerEntrada(request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let texto = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY) {
        await reader.cancel();
        return null;
      }
      texto += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(texto + decoder.decode());
    if (!Number.isSafeInteger(body?.versionSolicitud) || body.versionSolicitud < 1
      || typeof body.propuestaId !== "string" || !IDENTIFICADOR.test(body.propuestaId)
      || !Array.isArray(body.lineas) || body.lineas.length < 1 || body.lineas.length > 10
      || Object.keys(body).some((key) => !["versionSolicitud", "propuestaId", "lineas"].includes(key))) {
      return null;
    }

    const cantidades = Array(body.lineas.length).fill(null);
    for (const linea of body.lineas) {
      const numero = Number(linea?.lineaId);
      if (typeof linea?.lineaId !== "string" || String(numero) !== linea.lineaId
        || !Number.isInteger(numero) || numero < 1 || numero > cantidades.length
        || cantidades[numero - 1] !== null || !Number.isInteger(linea.unidadesEntregar)
        || linea.unidadesEntregar < 1 || linea.unidadesEntregar > 2147483647
        || Object.keys(linea).length !== 2) return null;
      cantidades[numero - 1] = linea.unidadesEntregar;
    }
    return { versionSolicitud: body.versionSolicitud, propuestaId: body.propuestaId, cantidades };
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function confirmar(tx, sede, actor, solicitudId, clave, entrada) {
  const contenido = JSON.stringify({ solicitudId, ...entrada });
  await tx`
    INSERT INTO operaciones_http (sede, actor, clave, entrada)
    VALUES (${sede}, ${actor}, ${clave}, ${contenido})
    ON CONFLICT (sede, actor, clave) DO NOTHING
  `;
  const [operacion] = await tx`
    SELECT entrada, estado_http, resultado FROM operaciones_http
    WHERE sede = ${sede} AND actor = ${actor} AND clave = ${clave} FOR UPDATE
  `;
  if (operacion.entrada !== contenido) return error(409, "CLAVE_REUTILIZADA");
  if (operacion.estado_http !== null) {
    return { estado: operacion.estado_http, resultado: operacion.resultado };
  }

  const [solicitud] = await tx`
    SELECT version, propuesta FROM solicitudes_http
    WHERE sede = ${sede} AND solicitud = ${solicitudId} FOR NO KEY UPDATE
  `;
  if (!solicitud) {
    await tx`DELETE FROM operaciones_http WHERE sede = ${sede} AND actor = ${actor} AND clave = ${clave}`;
    return error(404, "RECURSO_NO_DISPONIBLE");
  }

  let respuesta;
  if (solicitud.version !== entrada.versionSolicitud || solicitud.propuesta !== entrada.propuestaId) {
    respuesta = error(409, "VERSION_OBSOLETA");
  } else {
    try {
      respuesta = await tx.savepoint(async (despacho) => {
        const id = crypto.randomUUID();
        await despacho`SELECT despachar_multilinea(${id}::text, ${solicitudId}::text,
                                                   ${despacho.array(entrada.cantidades, 23)}::integer[])`;
        await despacho`UPDATE solicitudes_http SET version = version + 1 WHERE solicitud = ${solicitudId}`;
        const asignaciones = await despacho`
          SELECT linea AS "lineaId", lote AS "loteId", unidades
          FROM asignaciones_multilinea WHERE despacho = ${id} ORDER BY linea, orden
        `;
        return { estado: 201, resultado: {
          despachoId: id, solicitudId, versionSolicitud: solicitud.version + 1, asignaciones,
        } };
      });
    } catch (problema) {
      if (problema.code === "P0001" && problema.message.startsWith("stock insuficiente para ")) {
        respuesta = error(409, "STOCK_INSUFICIENTE");
      } else if (problema.code === "22023") {
        respuesta = error(409, "SALDO_O_LINEAS_INVALIDAS");
      } else {
        throw problema;
      }
    }
  }
  await tx`
    UPDATE operaciones_http SET estado_http = ${respuesta.estado}, resultado = ${tx.json(respuesta.resultado)}
    WHERE sede = ${sede} AND actor = ${actor} AND clave = ${clave}
  `;
  return respuesta;
}

async function manejar(request, env) {
  const ruta = new URL(request.url).pathname.match(
    /^\/v1\/sedes\/([a-z0-9-]{1,64})\/(?:solicitudes\/([a-z0-9-]{1,64})\/despachos|operaciones\/([a-zA-Z0-9-]{1,80}))$/,
  );
  if (!ruta || request.method !== (ruta[2] ? "POST" : "GET")) {
    return error(404, "RECURSO_NO_DISPONIBLE");
  }
  const [, sede, solicitudId, operacionId] = ruta;
  const huella = await huellaToken(request);
  if (!huella) return error(401, "SESION_INVALIDA");

  const clave = solicitudId ? request.headers.get("Idempotency-Key") : operacionId;
  const entrada = solicitudId ? await leerEntrada(request) : null;
  if (!clave || !CLAVE.test(clave) || (solicitudId && !entrada)) return error(400, "DATOS_INVALIDOS");

  const sql = postgres(env.PL003_DATABASE_URL, {
    max: 1, connect_timeout: 4, ssl: false,
    connection: { application_name: "medstock-pl003-http" },
  });
  try {
    return await sql.begin("isolation level read committed", async (tx) => {
      await tx`SELECT set_config('search_path', ${env.PL003_SCHEMA + ", pg_catalog"}, true)`;
      await tx`SELECT set_config('statement_timeout', '15s', true)`;
      const [identidad] = await tx`SELECT actor FROM identidades_http WHERE huella = ${huella}`;
      if (!identidad) return error(401, "SESION_INVALIDA");
      const { actor } = identidad;
      const [permiso] = await tx`
        SELECT vigente FROM permisos_http WHERE actor = ${actor} AND sede = ${sede} FOR SHARE
      `;
      if (!permiso?.vigente) return error(403, "ACCESO_DENEGADO");

      if (solicitudId) return await confirmar(tx, sede, actor, solicitudId, clave, entrada);
      const [operacion] = await tx`
        SELECT estado_http, resultado FROM operaciones_http
        WHERE sede = ${sede} AND actor = ${actor} AND clave = ${clave}
      `;
      if (!operacion) return error(404, "RECURSO_NO_DISPONIBLE");
      return { estado: 200, resultado: {
        estado: operacion.estado_http === 201 ? "confirmada" : "rechazada",
        httpOriginal: operacion.estado_http,
        resultado: operacion.resultado,
      } };
    });
  } catch (problema) {
    console.error(JSON.stringify({ evento: "fallo_pl003", sqlstate: problema.code ?? "desconocido" }));
    return error(503, "RESULTADO_INCIERTO");
  } finally {
    await sql.end({ timeout: 1 });
  }
}

export default {
  async fetch(request, env) {
    const { estado, resultado } = await manejar(request, env);
    return Response.json(resultado, { status: estado, headers: { "Cache-Control": "no-store" } });
  },
};
