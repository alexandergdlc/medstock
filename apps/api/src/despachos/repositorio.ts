import type { Sql } from "postgres";
import type { Identidad } from "../acceso/sesion.ts";
import { conConexion, type Conexion } from "../acceso/repositorio.ts";
import { ErrorInventario } from "../inventario/entrada.ts";
import { bloquearStock } from "../inventario/bloqueo.ts";
import type { Cantidad, confirmacion, consentimiento, propuesta } from "./entrada.ts";

type Ambito = { actor: string; version: number; servicio: string };
type Linea = { lineaId: number; productoId: string; pendiente: number; origen: string };
type Lote = { lote: string; vence: string; unidades: number };
type Evaluada = { lineaId: number; productoId: string; pendiente: number; disponible: number; lotes: Lote[] };
type Propuesta = { id: string; version: number; ubicacion: string; reservaId: string | null; lineas: Evaluada[] };

export function conflicto(codigo: string): never {
  throw new ErrorInventario(codigo, 409);
}

export async function ambito(sql: Sql, identidad: Identidad, sede: string, solicitud: string, bloquear = false, roles = ["farmacia"]) {
  const [fila] = await sql<Ambito[]>`
    SELECT t.id AS actor, s.version, s.servicio_id AS servicio
    FROM medstock.solicitudes s
    JOIN medstock.sedes sd ON sd.id = s.sede_id AND sd.activa
    JOIN medstock.identidades i ON i.emisor = ${identidad.emisor}
      AND i.sujeto = ${identidad.sujeto}::uuid AND i.activa
    JOIN medstock.trabajadores t ON t.id = i.trabajador_id AND t.activo
    WHERE s.id = ${solicitud}::uuid AND s.sede_id = ${sede}
      AND EXISTS (SELECT 1 FROM medstock.asignaciones_sede a WHERE a.sede_id = s.sede_id
        AND a.trabajador_id = t.id AND a.rol IN ${sql(roles)} AND a.activa)
    ${bloquear ? sql`FOR UPDATE OF s` : sql``}
  `;
  return fila;
}

export async function lineasVigentes(sql: Sql, id: string, cantidades: Cantidad[]) {
  const lineas = await sql<Linea[]>`
    SELECT l.id AS "lineaId", l.producto_id AS "productoId",
      (autorizado.total - entregado.total)::int AS pendiente, autorizado.origen
    FROM medstock.lineas_solicitud l
    JOIN medstock.productos p ON p.id = l.producto_id AND p.activo
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(a.autorizadas),0) AS total,
        CASE WHEN count(DISTINCT d.ubicacion_origen_id) = 1 THEN min(d.ubicacion_origen_id) END AS origen
      FROM medstock.lineas_autorizacion a JOIN medstock.autorizaciones d ON d.id = a.autorizacion_id
      WHERE a.solicitud_id = l.solicitud_id AND a.linea_id = l.id AND a.autorizadas > 0
    ) autorizado
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(x.unidades),0) AS total FROM medstock.salidas_lote x
      WHERE x.solicitud_id = l.solicitud_id AND x.linea_id = l.id
    ) entregado
    WHERE l.solicitud_id = ${id}::uuid AND l.id IN ${sql(cantidades.map(l => l.lineaId))}
    ORDER BY l.id
  `;
  if (lineas.length !== cantidades.length || lineas.some((l, i) => l.pendiente < cantidades[i].unidades)) {
    conflicto("SALDO_AUTORIZADO_INSUFICIENTE");
  }
  const ubicacion = lineas[0].origen;
  if (!ubicacion || lineas.some(l => l.origen !== ubicacion)) conflicto("ORIGEN_AUTORIZADO_INCOMPATIBLE");
  return { lineas, ubicacion };
}

export async function asignar(sql: Sql, sede: string, ubicacion: string, linea: Linea, cantidad: number, reservaId: string | null = null) {
  const filas = await sql<{ lote: string; vence: string; cantidad: string }[]>`
    SELECT l.lote, to_char(medstock.vence_operativo(sd.id,k.producto_id,k.codigo,k.vence), 'YYYY-MM-DD') AS vence,
      (CASE WHEN ${reservaId}::uuid IS NULL THEN greatest(l.cantidad - c.total, 0)
            ELSE least(l.cantidad, c.para_reserva) END)::text AS cantidad
    FROM medstock.saldo_lotes l
    JOIN medstock.lotes k ON k.producto_id = l.producto_id AND k.codigo = l.lote
    JOIN medstock.sedes sd ON sd.id = l.sede_id AND sd.activa
    JOIN medstock.ubicaciones u ON u.sede_id = l.sede_id AND u.id = l.ubicacion_id AND u.activa
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(v.remanente),0) AS total,
             coalesce(sum(v.remanente) FILTER (WHERE v.reserva_id = ${reservaId}::uuid AND v.linea_id = ${linea.lineaId}),0) AS para_reserva
      FROM medstock.compromisos_vigentes v
      WHERE v.sede_id = l.sede_id AND v.ubicacion_id = l.ubicacion_id AND v.producto_id = l.producto_id AND v.lote = l.lote
    ) c
    WHERE l.sede_id = ${sede} AND l.ubicacion_id = ${ubicacion} AND l.producto_id = ${linea.productoId}
      AND l.condicion = 'utilizable' AND l.cantidad > 0
      AND NOT EXISTS (SELECT 1 FROM medstock.lotes_bloqueados b WHERE b.sede_id=l.sede_id AND b.producto_id=l.producto_id AND b.lote=l.lote)
      AND medstock.vence_operativo(sd.id,k.producto_id,k.codigo,k.vence) > (statement_timestamp() AT TIME ZONE sd.zona_horaria)::date
      AND (${reservaId}::uuid IS NULL OR c.para_reserva > 0)
    ORDER BY medstock.vence_operativo(sd.id,k.producto_id,k.codigo,k.vence), l.primera_recepcion, l.lote
  `;
  let faltan = cantidad;
  const lotes: Lote[] = [];
  for (const fila of filas) {
    if (!faltan) break;
    const unidades = Math.min(faltan, Number(fila.cantidad));
    if (unidades <= 0) continue;
    lotes.push({ lote: fila.lote, vence: fila.vence, unidades });
    faltan -= unidades;
  }
  return { lineaId: linea.lineaId, productoId: linea.productoId, pendiente: linea.pendiente, disponible: cantidad - faltan, lotes };
}

async function leerPropuesta(sql: Sql, propuestaId: string, sede: string, solicitud: string) {
  const [fila] = await sql<Propuesta[]>`
    SELECT id, version, ubicacion_id AS ubicacion, reserva_id AS "reservaId", lineas
    FROM medstock.propuestas_despacho
    WHERE id = ${propuestaId}::uuid AND sede_id = ${sede} AND solicitud_id = ${solicitud}::uuid
  `;
  if (!fila) conflicto("PROPUESTA_INVALIDA");
  return fila;
}

function admite(plan: Propuesta, elegidas: Cantidad[]) {
  for (const linea of elegidas) {
    const candidata = plan.lineas.find(l => l.lineaId === linea.lineaId);
    if (!candidata || linea.unidades > candidata.disponible) conflicto("CANTIDAD_FUERA_DE_PROPUESTA");
  }
}

function esParcial(plan: Propuesta, elegidas: Cantidad[]) {
  return plan.lineas.some(l => elegidas.find(e => e.lineaId === l.lineaId)?.unidades !== l.pendiente);
}

export function proponer(conexion: Conexion, identidad: Identidad, sede: string, id: string, datos: ReturnType<typeof propuesta>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    const permiso = await ambito(tx, identidad, sede, id, true);
    if (!permiso) return null;
    if (permiso.version !== datos.versionSolicitud) conflicto("VERSION_OBSOLETA");
    const { lineas, ubicacion } = await lineasVigentes(tx, id, datos.lineas);
    await bloquearStock(tx, sede, ubicacion, lineas.map(l => l.productoId));
    await verificarCompromisos(tx, id, lineas, datos.lineas, datos.reservaId);
    const evaluadas = [];
    for (const [indice, linea] of lineas.entries()) {
      evaluadas.push(await asignar(tx, sede, ubicacion, linea, datos.lineas[indice].unidades, datos.reservaId));
    }
    const [fila] = await tx<{ id: string }[]>`
      INSERT INTO medstock.propuestas_despacho (solicitud_id, sede_id, ubicacion_id, version, lineas, reserva_id)
      VALUES (${id}::uuid, ${sede}, ${ubicacion}, ${permiso.version}, ${tx.json(evaluadas)}, ${datos.reservaId}::uuid) RETURNING id
    `;
    return { propuestaId: fila.id, versionSolicitud: permiso.version, ubicacionOrigenId: ubicacion, lineas: evaluadas };
  }));
}

async function aceptanteVigente(sql: Sql, sede: string, servicio: string, actor: string) {
  const [fila] = await sql`
    SELECT t.id FROM medstock.trabajadores t
    JOIN medstock.asignaciones_servicio x ON x.trabajador_id = t.id AND x.activa
    JOIN medstock.servicios s ON s.sede_id = x.sede_id AND s.id = x.servicio_id AND s.activo
    JOIN medstock.asignaciones_sede a ON a.sede_id = s.sede_id AND a.trabajador_id = t.id AND a.activa
    WHERE t.id = ${actor} AND t.activo AND s.sede_id = ${sede} AND s.id = ${servicio} AND a.rol = 'solicitante'
  `;
  return Boolean(fila);
}

export function consentir(conexion: Conexion, identidad: Identidad, sede: string, id: string, datos: ReturnType<typeof consentimiento>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    const permiso = await ambito(tx, identidad, sede, id, true);
    if (!permiso) return null;
    const plan = await leerPropuesta(tx, datos.propuestaId, sede, id);
    if (plan.version !== permiso.version) conflicto("VERSION_OBSOLETA");
    admite(plan, datos.lineas);
    if (!esParcial(plan, datos.lineas)) conflicto("CONSENTIMIENTO_INNECESARIO");
    if (!await aceptanteVigente(tx, sede, permiso.servicio, datos.aceptanteId)) conflicto("ACEPTANTE_NO_HABILITADO");
    const [fila] = await tx<{ id: string }[]>`
      INSERT INTO medstock.consentimientos_parciales (propuesta_id, aceptante_id, registrador_id, referencia, lineas)
      VALUES (${plan.id}::uuid, ${datos.aceptanteId}, ${permiso.actor}, ${datos.referencia}, ${tx.json(datos.lineas)}) RETURNING id
    `;
    return { consentimientoParcialId: fila.id };
  }));
}

export function confirmarDespacho(
  conexion: Conexion, identidad: Identidad, sede: string, id: string, clave: string, datos: ReturnType<typeof confirmacion>,
) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    const permiso = await ambito(tx, identidad, sede, id);
    if (!permiso) return null;
    const llave = JSON.stringify(["despacho", sede, permiso.actor, clave.toLowerCase()]);
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${llave}, 0))`;
    const actual = await ambito(tx, identidad, sede, id, true);
    if (!actual || actual.actor !== permiso.actor) return null;
    const contenido = tx.json({ solicitudId: id.toLowerCase(), ...datos });
    const [previo] = await tx<{ coincide: boolean; constancia: object }[]>`
      SELECT contenido = ${contenido} AS coincide, constancia FROM medstock.despachos
      WHERE sede_id = ${sede} AND actor_id = ${actual.actor} AND clave = ${clave}::uuid
    `;
    if (previo) {
      if (!previo.coincide) conflicto("CLAVE_REUTILIZADA");
      return { repetido: true, constancia: previo.constancia };
    }
    const plan = await leerPropuesta(tx, datos.propuestaId, sede, id);
    if (actual.version !== datos.versionSolicitud || plan.version !== actual.version) conflicto("VERSION_OBSOLETA");
    admite(plan, datos.lineas);
    const { lineas, ubicacion } = await lineasVigentes(tx, id, datos.lineas);
    if (ubicacion !== plan.ubicacion) conflicto("ORIGEN_AUTORIZADO_INCOMPATIBLE");
    await bloquearStock(tx, sede, ubicacion, lineas.map(l => l.productoId));
    await verificarCompromisos(tx, id, lineas, datos.lineas, plan.reservaId);
    if (esParcial(plan, datos.lineas)) {
      const [evidencia] = await tx<{ aceptante: string }[]>`
        SELECT aceptante_id AS aceptante FROM medstock.consentimientos_parciales
        WHERE id = ${datos.consentimientoParcialId}::uuid AND propuesta_id = ${plan.id}::uuid AND lineas = ${tx.json(datos.lineas)}
      `;
      if (!evidencia || !await aceptanteVigente(tx, sede, actual.servicio, evidencia.aceptante)) conflicto("CONSENTIMIENTO_REQUERIDO");
    }
    const entregas = [];
    for (const [indice, linea] of lineas.entries()) {
      const cantidad = datos.lineas[indice].unidades;
      const seleccion = await asignar(tx, sede, ubicacion, linea, cantidad, plan.reservaId);
      if (seleccion.disponible !== cantidad) conflicto("STOCK_INSUFICIENTE");
      entregas.push({ ...seleccion, unidadesEntregadasEnDespacho: cantidad, autorizadasPendientes: linea.pendiente - cantidad });
    }
    const despachoId = crypto.randomUUID();
    const version = actual.version + 1;
    const constancia = {
      despachoId, numeroConstancia: despachoId, solicitudId: id, versionSolicitud: version,
      sedeId: sede, ubicacionOrigenId: ubicacion, actorId: actual.actor, lineas: entregas,
    };
    await tx`
      INSERT INTO medstock.despachos (id, propuesta_id, solicitud_id, sede_id, ubicacion_id, actor_id, clave, contenido, constancia)
      VALUES (${despachoId}::uuid, ${plan.id}::uuid, ${id}::uuid, ${sede}, ${ubicacion}, ${actual.actor},
              ${clave}::uuid, ${contenido}, ${tx.json(constancia)})
    `;
    await tx`INSERT INTO medstock.salidas_lote ${tx(entregas.flatMap(linea => linea.lotes.map(lote => ({
      despacho_id: despachoId, solicitud_id: id, linea_id: linea.lineaId,
      producto_id: linea.productoId, lote: lote.lote, unidades: lote.unidades,
    }))))}`;
    if (plan.reservaId) {
      const consumos = await tx`
        INSERT INTO medstock.consumos_reserva (despacho_id, reserva_id, linea_id, lote)
        SELECT x.despacho_id, v.reserva_id, x.linea_id, x.lote
        FROM medstock.salidas_lote x JOIN medstock.compromisos_vigentes v
          ON v.reserva_id = ${plan.reservaId}::uuid AND v.solicitud_id = x.solicitud_id
          AND v.linea_id = x.linea_id AND v.lote = x.lote AND v.remanente >= x.unidades
        WHERE x.despacho_id = ${despachoId}::uuid
        RETURNING linea_id
      `;
      if (consumos.length !== entregas.reduce((n, linea) => n + linea.lotes.length, 0)) conflicto("RESERVA_NO_VIGENTE");
    }
    await tx`UPDATE medstock.solicitudes SET version = ${version} WHERE id = ${id}::uuid`;
    return { repetido: false, constancia };
  }));
}

export function recuperarDespacho(conexion: Conexion, identidad: Identidad, sede: string, id: string, clave: string) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    const permiso = await ambito(tx, identidad, sede, id);
    if (!permiso) return null;
    const [fila] = await tx<{ constancia: object }[]>`
      SELECT constancia FROM medstock.despachos WHERE sede_id = ${sede} AND solicitud_id = ${id}::uuid
        AND actor_id = ${permiso.actor} AND clave = ${clave}::uuid
    `;
    if (!fila) throw new ErrorInventario("OPERACION_NO_ENCONTRADA", 404);
    return fila.constancia;
  }));
}

export async function verificarCompromisos(
  sql: Sql, solicitud: string, lineas: Linea[], cantidades: Cantidad[], reservaId: string | null,
) {
  const reservadas = await sql<{ lineaId: number; total: number }[]>`
    SELECT linea_id AS "lineaId", sum(remanente)::int AS total
    FROM medstock.compromisos_vigentes
    WHERE solicitud_id = ${solicitud}::uuid AND (${reservaId}::uuid IS NULL OR reserva_id = ${reservaId}::uuid)
    GROUP BY linea_id
  `;
  const porLinea = new Map(reservadas.map(l => [l.lineaId, l.total]));
  for (const [indice, l] of lineas.entries()) {
    const reservado = porLinea.get(l.lineaId) ?? 0;
    const maximo = reservaId ? reservado : l.pendiente - reservado;
    if (cantidades[indice].unidades > maximo) {
      conflicto(reservaId ? "RESERVA_NO_VIGENTE_O_INSUFICIENTE" : "SALDO_AUTORIZADO_COMPROMETIDO");
    }
  }
}
