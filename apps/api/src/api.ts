import { guiasPorRol, guiaPublica, rolesIa, versionGuias } from "./ayuda/guias.ts";
import { resolverAyuda, type InferenciaAyuda } from "./ayuda/servicio.ts";
import { decidirRedistribucion, filtrosInforme, interpretacion, politica, redistribucion } from "./planeamiento/entrada.ts";
import { controlLote, decidirControl, filtrosAuditoria, loteControl, operacionControl } from "./controles/entrada.ts";
import { devolucion, evaluacion } from "./devoluciones/entrada.ts";
import { faltanteTraslado, recepcionTraslado, solicitudTraslado } from "./traslados/entrada.ts";
import { cierre, reserva } from "./reservas/entrada.ts";
import { confirmacion, consentimiento, propuesta } from "./despachos/entrada.ts";
import { autorizacion, solicitud } from "./solicitudes/entrada.ts";
import type { Identidad } from "./acceso/sesion.ts";
import type { Acceso, Ubicacion } from "./acceso/repositorio.ts";
import { ErrorInventario, leerJson, producto, recepcion, uuid } from "./inventario/entrada.ts";

type ResultadoControl = { id: string; repetida: boolean } | null;

type Dependencias = {
  verificar(token: string): Promise<Identidad | null>;
  leerAcceso(identidad: Identidad): Promise<Acceso | null>;
  leerUbicaciones(identidad: Identidad, sede: string): Promise<Ubicacion[] | null>;
  ayuda?: InferenciaAyuda;
  solicitudes?: {
    servicios?(identidad: Identidad, sede: string): Promise<unknown>;
    crear(identidad: Identidad, sede: string, datos: ReturnType<typeof solicitud>): Promise<unknown>;
    leer(identidad: Identidad, sede: string, id: string): Promise<unknown>;
    autorizar(identidad: Identidad, sede: string, id: string, datos: ReturnType<typeof autorizacion>): Promise<unknown>;
  };
  traslados?: {
    crear(identidad: Identidad, sede: string, clave: string, datos: ReturnType<typeof solicitudTraslado>): Promise<{ id: string; repetida: boolean } | null>;
    leer(identidad: Identidad, sede: string, id: string): Promise<unknown>;
    autorizar(identidad: Identidad, sede: string, id: string): Promise<unknown>;
    expedir(identidad: Identidad, sede: string, id: string, clave: string): Promise<{ id: string; repetida: boolean } | null>;
    registrarFaltante?(identidad: Identidad, sede: string, id: string, clave: string, datos: ReturnType<typeof faltanteTraslado>): Promise<{ id: string; repetida: boolean } | null>;
    aprobarFaltante?(identidad: Identidad, sede: string, id: string, faltante: string): Promise<{ id: string; repetida: boolean } | null>;
    recibir(identidad: Identidad, sede: string, id: string, clave: string, datos: ReturnType<typeof recepcionTraslado>): Promise<{ id: string; repetida: boolean } | null>;
  };
  planeamiento?: {
    informe(identidad: Identidad, datos: ReturnType<typeof filtrosInforme>): Promise<unknown>;
    politica(identidad: Identidad, sede: string, clave: string, datos: ReturnType<typeof politica>): Promise<{ version:number; repetida:boolean } | null>;
    interpretar(identidad: Identidad, sede: string, datos: ReturnType<typeof interpretacion>): Promise<{ vence:string; repetida:boolean } | null>;
    propuestas(identidad: Identidad, sede: string, producto: string): Promise<unknown>;
    proponer(identidad: Identidad, sede: string, clave: string, datos: ReturnType<typeof redistribucion>): Promise<ResultadoControl>;
    decidir(identidad: Identidad, sede: string, id: string, datos: ReturnType<typeof decidirRedistribucion>): Promise<{ id:string; trasladoId:string|null; repetida:boolean } | null>;
  };
  controles?: {
    consultar(identidad: Identidad, sede: string, datos: ReturnType<typeof loteControl>): Promise<unknown>;
    lote(identidad: Identidad, sede: string, clave: string, datos: ReturnType<typeof controlLote>): Promise<ResultadoControl>;
    proponer(identidad: Identidad, sede: string, clave: string, datos: ReturnType<typeof operacionControl>): Promise<ResultadoControl>;
    decidir(identidad: Identidad, sede: string, id: string, datos: ReturnType<typeof decidirControl>): Promise<ResultadoControl>;
    confirmar(identidad: Identidad, sede: string, id: string): Promise<ResultadoControl>;
    auditar(identidad: Identidad, sede: string, datos: ReturnType<typeof filtrosAuditoria>): Promise<unknown>;
  };
  devoluciones?: {
    consultar(identidad: Identidad, sede: string, id: string): Promise<unknown>;
    registrar(identidad: Identidad, sede: string, id: string, clave: string, datos: ReturnType<typeof devolucion>): Promise<{ id: string; repetida: boolean } | null>;
    evaluar(identidad: Identidad, sede: string, id: string, retorno: string, clave: string, datos: ReturnType<typeof evaluacion>): Promise<{ id: string; repetida: boolean } | null>;
  };
  reservas?: {
    listar(identidad: Identidad, sede: string, solicitud: string): Promise<unknown>;
    crear(identidad: Identidad, sede: string, solicitud: string, clave: string, datos: ReturnType<typeof reserva>): Promise<{ repetida: boolean; reserva: object | null } | null>;
    leer(identidad: Identidad, sede: string, solicitud: string, id: string): Promise<unknown>;
    cerrar(identidad: Identidad, sede: string, solicitud: string, id: string, datos: ReturnType<typeof cierre>): Promise<{ repetida: boolean; reserva: object | null } | null>;
  };
  auditarDespacho?(identidad: Identidad, sede: string, id: string): Promise<unknown>;
  despacho?: {
    proponer(identidad: Identidad, sede: string, id: string, datos: ReturnType<typeof propuesta>): Promise<unknown>;
    consentir(identidad: Identidad, sede: string, id: string, datos: ReturnType<typeof consentimiento>): Promise<unknown>;
    confirmar(identidad: Identidad, sede: string, id: string, clave: string, datos: ReturnType<typeof confirmacion>): Promise<{ repetido: boolean; constancia: object } | null>;
    recuperar(identidad: Identidad, sede: string, id: string, clave: string): Promise<unknown>;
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
    const ayuda = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/ayuda(\/reporte)?$/);
    const [, sede, recurso] = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/(ubicaciones|catalogo|recepciones|existencias)$/) ?? [];

    const demanda = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/solicitudes(?:\/([^/]+)(\/autorizaciones)?)?$/);
    const salida = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/solicitudes\/([^/]+)\/(propuestas-despacho|consentimientos-parciales|despachos|operaciones-despacho)(?:\/([^/]+))?$/);
    const informe = ruta === "/api/planeamiento";
    const planeamiento = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/planeamiento\/(politicas|interpretaciones|redistribuciones)(?:\/([^/]+)\/decision)?$/);
    const control = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/controles\/(lotes|operaciones|auditoria)(?:\/([^/]+)\/(decision|ejecucion))?$/);
    const retorno = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/despachos\/([^/]+)\/devoluciones(?:\/([^/]+)\/evaluaciones)?$/);
    const auditoria = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/despachos\/([^/]+)\/auditoria$/);
    const compromiso = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/solicitudes\/([^/]+)\/reservas(?:\/([^/]+)(\/cierre)?)?$/);
    const traslado = ruta.match(/^\/api\/sedes\/([a-z0-9-]{1,64})\/traslados(?:\/([^/]+)(?:\/(autorizacion|expedicion|recepciones|faltantes)(?:\/([^/]+)\/aprobacion)?)?)?$/);
    if (ruta !== "/api/health" && ruta !== "/api/sesion" && !sede && !demanda && !salida && !auditoria && !compromiso && !traslado && !retorno && !control && !informe && !planeamiento && !ayuda) {
      return Response.json({ codigo: "RUTA_NO_ENCONTRADA" }, { status: 404, headers });
    }
    const metodos = ayuda ? (ayuda[2] ? ["POST"] : ["GET", "POST"])
      : informe ? ["GET"] : planeamiento ? (planeamiento[2]==="redistribuciones" && !planeamiento[3] ? ["GET","POST"] : ["POST"]) : control ? (control[2] === "auditoria" ? ["GET"] : control[2] === "lotes" ? ["GET","POST"] : ["POST"]) : retorno ? (retorno[3] ? ["POST"] : ["GET", "POST"]) : traslado ? (traslado[2] && !traslado[3] ? ["GET"] : ["POST"]) : compromiso ? (compromiso[3] ? [compromiso[4] ? "POST" : "GET"] : ["GET", "POST"]) : auditoria ? ["GET"] : salida ? [salida[3] === "operaciones-despacho" ? "GET" : "POST"] : demanda ? (demanda[2] ? [demanda[3] ? "POST" : "GET"] : ["GET", "POST"]) : recurso === "recepciones" ? ["POST"] : recurso === "catalogo" ? ["GET", "POST"] : ["GET"];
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
      if (ayuda) return await manejarAyuda(dependencias, request, url, identidad, ayuda[1], Boolean(ayuda[2]));
      if (informe || planeamiento) {
        return await manejarPlaneamiento(dependencias.planeamiento,request,identidad,url.searchParams,planeamiento);
      }
      if (control) return await manejarControl(dependencias.controles, request, identidad, control, url.searchParams);
      if (retorno) return await manejarDevolucion(dependencias.devoluciones, request, identidad, retorno);
      if (traslado) return await manejarTraslado(dependencias.traslados, request, identidad, traslado);
      if (compromiso) return await manejarReserva(dependencias.reservas, request, identidad, compromiso);
      if (auditoria) {
        const [, sedeAuditoria, id] = auditoria;
        if (!uuid.test(id)) return Response.json({ codigo: "RUTA_NO_ENCONTRADA" }, { status: 404, headers });
        if (!dependencias.auditarDespacho) {
          return Response.json({ codigo: "SERVICIO_NO_DISPONIBLE" }, { status: 503, headers });
        }
        const evento = await dependencias.auditarDespacho(identidad, sedeAuditoria, id);
        return evento === null
          ? Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers })
          : Response.json(evento, { headers });
      }
      if (salida) return await manejarDespacho(dependencias.despacho, request, identidad, salida);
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

async function manejarAyuda(dependencias: Dependencias, request: Request, url: URL,
  identidad: Identidad, sede: string, reporte: boolean) {
  const rol = url.searchParams.get("rol");
  const acceso = await dependencias.leerAcceso(identidad);
  if (!rol || !acceso?.asignaciones.some(a => a.sedeId === sede && a.rol === rol)) {
    return Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers });
  }
  const guias = guiasPorRol(rol);
  const consulta = rolesIa.includes(rol);
  if (request.method === "GET") {
    return Response.json({ guias: guias.map(guiaPublica), consulta }, { headers });
  }
  if (!consulta) return Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers });
  const datos = await leerJson(request);
  if (!datos || typeof datos !== "object" || Array.isArray(datos) || Object.keys(datos).length !== 2) {
    throw new ErrorInventario("DATOS_INVALIDOS");
  }
  if (reporte) {
    if (!("guia" in datos) || !("version" in datos) || datos.version !== versionGuias
      || !guias.some(g => g.id === datos.guia)) throw new ErrorInventario("DATOS_INVALIDOS");
    console.info("medstock_ayuda_reporte", { guia: datos.guia, version: versionGuias, rol });
    return new Response(null, { status: 204, headers });
  }
  if (!("pregunta" in datos) || typeof datos.pregunta !== "string" || !datos.pregunta.trim()
    || datos.pregunta.length > 320 || !("pantalla" in datos) || typeof datos.pantalla !== "string"
    || (datos.pantalla !== "" && !guias.some(g => g.pantalla === datos.pantalla))) {
    throw new ErrorInventario("DATOS_INVALIDOS");
  }
  return Response.json(await resolverAyuda(rol, datos.pantalla, datos.pregunta, dependencias.ayuda), { headers });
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

async function manejarDespacho(
  modulo: Dependencias["despacho"], request: Request, identidad: Identidad, ruta: RegExpMatchArray,
) {
  const [, sede, id, recurso, operacion] = ruta;
  if (!uuid.test(id) || (recurso === "operaciones-despacho" ? !operacion || !uuid.test(operacion) : Boolean(operacion))) {
    return Response.json({ codigo: "RUTA_NO_ENCONTRADA" }, { status: 404, headers });
  }
  if (!modulo) return Response.json({ codigo: "SERVICIO_NO_DISPONIBLE" }, { status: 503, headers });
  let resultado: unknown;
  let status = 201;
  if (recurso === "operaciones-despacho") {
    resultado = await modulo.recuperar(identidad, sede, id, operacion);
    status = 200;
  } else if (recurso === "propuestas-despacho") {
    resultado = await modulo.proponer(identidad, sede, id, propuesta(await leerJson(request)));
    status = 200;
  } else if (recurso === "consentimientos-parciales") {
    resultado = await modulo.consentir(identidad, sede, id, consentimiento(await leerJson(request)));
  } else {
    const clave = request.headers.get("Idempotency-Key");
    if (!clave || !uuid.test(clave)) throw new ErrorInventario("CLAVE_INVALIDA");
    const confirmado = await modulo.confirmar(identidad, sede, id, clave, confirmacion(await leerJson(request)));
    resultado = confirmado?.constancia ?? null;
    status = confirmado?.repetido ? 200 : 201;
  }
  return resultado === null
    ? Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers })
    : Response.json(resultado, { status, headers });
}

async function manejarReserva(
  modulo: Dependencias["reservas"], request: Request, identidad: Identidad, ruta: RegExpMatchArray,
) {
  const [, sede, solicitud, id, termina] = ruta;
  if (!uuid.test(solicitud) || (id && !uuid.test(id))) {
    return Response.json({ codigo: "RUTA_NO_ENCONTRADA" }, { status: 404, headers });
  }
  if (!modulo) return Response.json({ codigo: "SERVICIO_NO_DISPONIBLE" }, { status: 503, headers });
  let resultado: unknown;
  let status = 200;
  if (termina) {
    const cerrada = await modulo.cerrar(identidad, sede, solicitud, id, cierre(await leerJson(request)));
    resultado = cerrada?.reserva ?? null;
  } else if (id) {
    resultado = await modulo.leer(identidad, sede, solicitud, id);
  } else if (request.method === "GET") {
    resultado = await modulo.listar(identidad, sede, solicitud);
  } else {
    const clave = request.headers.get("Idempotency-Key");
    if (!clave || !uuid.test(clave)) throw new ErrorInventario("CLAVE_INVALIDA");
    const creada = await modulo.crear(identidad, sede, solicitud, clave, reserva(await leerJson(request)));
    resultado = creada?.reserva ?? null;
    status = creada?.repetida ? 200 : 201;
  }
  return resultado === null
    ? Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers })
    : Response.json(resultado, { status, headers });
}

async function manejarTraslado(
  modulo: Dependencias["traslados"], request: Request, identidad: Identidad, ruta: RegExpMatchArray,
) {
  const [, sede, id, operacion, faltante] = ruta;
  if ((id && !uuid.test(id)) || (faltante && (operacion !== "faltantes" || !uuid.test(faltante)))) return Response.json({ codigo: "RUTA_NO_ENCONTRADA" }, { status: 404, headers });
  if (!modulo) return Response.json({ codigo: "SERVICIO_NO_DISPONIBLE" }, { status: 503, headers });
  let resultado: unknown;
  let status = 200;
  if (operacion === "faltantes") {
    if (!modulo.registrarFaltante || !modulo.aprobarFaltante) {
      return Response.json({ codigo: "SERVICIO_NO_DISPONIBLE" }, { status: 503, headers });
    }
    let aplicado;
    if (faltante) {
      aplicado = await modulo.aprobarFaltante(identidad, sede, id, faltante);
    } else {
      const clave = request.headers.get("Idempotency-Key");
      if (!clave || !uuid.test(clave)) throw new ErrorInventario("CLAVE_INVALIDA");
      aplicado = await modulo.registrarFaltante(identidad, sede, id, clave, faltanteTraslado(await leerJson(request)));
    }
    resultado = aplicado && { id: aplicado.id };
    status = aplicado?.repetida ? 200 : 201;
  } else if (operacion === "expedicion" || operacion === "recepciones") {
    const clave = request.headers.get("Idempotency-Key");
    if (!clave || !uuid.test(clave)) throw new ErrorInventario("CLAVE_INVALIDA");
    const aplicado = operacion === "expedicion"
      ? await modulo.expedir(identidad, sede, id, clave)
      : await modulo.recibir(identidad, sede, id, clave, recepcionTraslado(await leerJson(request)));
    resultado = aplicado && { id: aplicado.id };
    status = aplicado?.repetida ? 200 : 201;
  } else if (id) {
    resultado = operacion === "autorizacion" ? await modulo.autorizar(identidad, sede, id) : await modulo.leer(identidad, sede, id);
  } else {
    const clave = request.headers.get("Idempotency-Key");
    if (!clave || !uuid.test(clave)) throw new ErrorInventario("CLAVE_INVALIDA");
    const nueva = await modulo.crear(identidad, sede, clave, solicitudTraslado(await leerJson(request), sede));
    resultado = nueva ? { id: nueva.id, estado: "solicitado" } : null;
    status = nueva?.repetida ? 200 : 201;
  }
  return resultado === null
    ? Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers })
    : Response.json(resultado, { status, headers });
}

async function manejarDevolucion(modulo: Dependencias["devoluciones"], request: Request, identidad: Identidad, ruta: RegExpMatchArray) {
  const [, sede, id, retorno] = ruta;
  if (!uuid.test(id) || (retorno && !uuid.test(retorno))) {
    return Response.json({ codigo: "RUTA_NO_ENCONTRADA" }, { status: 404, headers });
  }
  if (!modulo) return Response.json({ codigo: "SERVICIO_NO_DISPONIBLE" }, { status: 503, headers });
  if (request.method === "GET") {
    const detalle = await modulo.consultar(identidad, sede, id);
    return detalle === null
      ? Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers })
      : Response.json(detalle, { headers });
  }
  const clave = request.headers.get("Idempotency-Key");
  if (!clave || !uuid.test(clave)) throw new ErrorInventario("CLAVE_INVALIDA");
  const datos = await leerJson(request);
  const resultado = retorno
    ? await modulo.evaluar(identidad, sede, id, retorno, clave, evaluacion(datos))
    : await modulo.registrar(identidad, sede, id, clave, devolucion(datos));
  return resultado === null
    ? Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers })
    : Response.json({ id: resultado.id }, { status: resultado.repetida ? 200 : 201, headers });
}

async function manejarControl(modulo: Dependencias["controles"], request: Request, identidad: Identidad,
  ruta: RegExpMatchArray, filtros: URLSearchParams) {
  const [, sede, recurso, id, accion] = ruta;
  if (id && (recurso !== "operaciones" || !uuid.test(id))) {
    return Response.json({ codigo: "RUTA_NO_ENCONTRADA" }, { status: 404, headers });
  }
  if (!modulo) return Response.json({ codigo: "SERVICIO_NO_DISPONIBLE" }, { status: 503, headers });
  const denegado = () => Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403, headers });
  if (request.method === "GET") {
    const datos = recurso === "auditoria" ? await modulo.auditar(identidad,sede,filtrosAuditoria(filtros))
      : await modulo.consultar(identidad,sede,loteControl(Object.fromEntries(filtros)));
    return datos === null ? denegado() : Response.json(datos,{headers});
  }
  let resultado;
  if (accion === "decision") {
    resultado = await modulo.decidir(identidad,sede,id,decidirControl(await leerJson(request)));
  } else if (accion === "ejecucion") {
    resultado = await modulo.confirmar(identidad,sede,id);
  } else {
    const clave = request.headers.get("Idempotency-Key");
    if (!clave || !uuid.test(clave)) throw new ErrorInventario("CLAVE_INVALIDA");
    const datos = await leerJson(request);
    resultado = recurso === "lotes" ? await modulo.lote(identidad,sede,clave,controlLote(datos))
      : await modulo.proponer(identidad,sede,clave,operacionControl(datos));
  }
  return resultado === null ? denegado()
    : Response.json({id:resultado.id},{status:resultado.repetida ? 200 : 201,headers});
}

async function manejarPlaneamiento(modulo: Dependencias["planeamiento"], request: Request, identidad: Identidad,
  filtros: URLSearchParams, ruta: RegExpMatchArray | null) {
  if (!modulo) return Response.json({codigo:"SERVICIO_NO_DISPONIBLE"},{status:503,headers});
  const denegado=()=>Response.json({codigo:"ACCESO_DENEGADO"},{status:403,headers});
  if (!ruta) {
    const r=await modulo.informe(identidad,filtrosInforme(filtros));
    return r===null ? denegado() : Response.json(r,{headers});
  }
  const [,sede,tipo,id]=ruta;
  if(id && (tipo!=="redistribuciones" || !uuid.test(id))) {
    return Response.json({codigo:"RUTA_NO_ENCONTRADA"},{status:404,headers});
  }
  if(request.method==="GET") {
    const filtro=filtrosInforme(new URLSearchParams({sede,productoId:filtros.get("productoId")??""}));
    const r=await modulo.propuestas(identidad,sede,filtro.producto);
    return r===null ? denegado() : Response.json(r,{headers});
  }
  const datos=await leerJson(request);
  let r;
  if(id) r=await modulo.decidir(identidad,sede,id,decidirRedistribucion(datos));
  else if(tipo==="interpretaciones") r=await modulo.interpretar(identidad,sede,interpretacion(datos));
  else {
    const clave=request.headers.get("Idempotency-Key");
    if(!clave || !uuid.test(clave)) throw new ErrorInventario("CLAVE_INVALIDA");
    r=tipo==="politicas" ? await modulo.politica(identidad,sede,clave,politica(datos))
      : await modulo.proponer(identidad,sede,clave,redistribucion(datos));
  }
  return r===null ? denegado() : Response.json(r,{status:r.repetida?200:201,headers});
}
