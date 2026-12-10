import type { Sql } from "postgres";
import type { Identidad } from "../acceso/sesion.ts";
import { conConexion, type Conexion } from "../acceso/repositorio.ts";
import { ambito, asignar, conflicto, lineasVigentes, verificarCompromisos } from "../despachos/repositorio.ts";
import { bloquearStock } from "../inventario/bloqueo.ts";
import { ErrorInventario } from "../inventario/entrada.ts";
import type { cierre, reserva } from "./entrada.ts";

async function detalle(sql: Sql, id: string, sede: string, solicitud: string) {
  const [fila] = await sql`
    SELECT r.id AS "reservaId", r.solicitud_id AS "solicitudId", r.actor_id AS "actorId",
      r.sede_id AS "sedeId", r.ubicacion_id AS "ubicacionOrigenId", r.creada_en AS "creadaEn", r.vence_en AS "venceEn",
      r.version AS "versionCreacion",
      CASE WHEN c.tipo IS NOT NULL THEN c.tipo
           WHEN NOT EXISTS (SELECT 1 FROM medstock.remanentes_reserva m WHERE m.reserva_id = r.id AND m.remanente > 0) THEN 'consumida'
           WHEN statement_timestamp() >= r.vence_en THEN 'expirada'
           WHEN NOT EXISTS (SELECT 1 FROM medstock.compromisos_vigentes v WHERE v.reserva_id = r.id) THEN 'no_elegible'
           ELSE 'vigente' END AS estado,
      CASE WHEN c.reserva_id IS NULL THEN NULL ELSE json_build_object(
        'tipo', c.tipo, 'actorId', c.actor_id, 'motivo', c.motivo, 'liberadas', c.liberadas,
        'cerradaEn', c.cerrada_en, 'versionSolicitud', c.version
      ) END AS cierre,
      (SELECT coalesce(json_agg(json_build_object(
        'lineaId', m.linea_id, 'productoId', m.producto_id, 'lote', m.lote, 'reservadasIniciales', m.inicial,
        'consumidas', m.consumidas, 'liberadas', m.remanente - coalesce(v.remanente,0), 'vigentes', coalesce(v.remanente,0)
      ) ORDER BY m.linea_id, k.vence, m.lote), '[]'::json)
       FROM medstock.remanentes_reserva m
       JOIN medstock.lotes k ON k.producto_id = m.producto_id AND k.codigo = m.lote
       LEFT JOIN medstock.compromisos_vigentes v ON v.reserva_id = m.reserva_id AND v.linea_id = m.linea_id AND v.lote = m.lote
       WHERE m.reserva_id = r.id) AS lineas,
      (SELECT coalesce(json_agg(json_build_object(
        'despachoId', d.id, 'confirmadoEn', d.confirmado_en, 'actorId', d.actor_id,
        'lineaId', x.linea_id, 'lote', x.lote, 'unidades', l.unidades
      ) ORDER BY d.confirmado_en, x.linea_id, x.lote), '[]'::json)
       FROM medstock.consumos_reserva x
       JOIN medstock.despachos d ON d.id = x.despacho_id
       JOIN medstock.salidas_lote l ON l.despacho_id = x.despacho_id AND l.linea_id = x.linea_id AND l.lote = x.lote
       WHERE x.reserva_id = r.id) AS consumos
    FROM medstock.reservas r
    LEFT JOIN medstock.cierres_reserva c ON c.reserva_id = r.id
    WHERE r.id = ${id}::uuid AND r.sede_id = ${sede} AND r.solicitud_id = ${solicitud}::uuid
  `;
  return fila ?? null;
}

export function leerReserva(conexion: Conexion, identidad: Identidad, sede: string, solicitud: string, id: string) {
  return conConexion(conexion, async sql => {
    if (!await ambito(sql, identidad, sede, solicitud, false, ["farmacia", "auditor", "responsable_farmaceutico"])) return null;
    return detalle(sql, id, sede, solicitud);
  });
}

export function crearReserva(
  conexion: Conexion, identidad: Identidad, sede: string, solicitud: string, clave: string,
  datos: ReturnType<typeof reserva>, vigencia: number,
) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    const actor = await ambito(tx, identidad, sede, solicitud);
    if (!actor) return null;
    const llave = JSON.stringify(["reserva", sede, actor.actor, clave.toLowerCase()]);
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${llave}, 0))`;
    const permiso = await ambito(tx, identidad, sede, solicitud, true);
    if (!permiso || permiso.actor !== actor.actor) return null;
    const contenido = tx.json({ solicitud: solicitud.toLowerCase(), ...datos });
    const [previa] = await tx<{ id: string; coincide: boolean }[]>`
      SELECT id, contenido = ${contenido} AS coincide FROM medstock.reservas
      WHERE sede_id = ${sede} AND actor_id = ${actor.actor} AND clave = ${clave}::uuid
    `;
    if (previa) {
      if (!previa.coincide) conflicto("CLAVE_REUTILIZADA");
      return { repetida: true, reserva: await detalle(tx, previa.id, sede, solicitud) };
    }
    if (!Number.isInteger(vigencia) || vigencia < 1 || vigencia > 86_400) {
      throw new ErrorInventario("POLITICA_RESERVA_NO_CONFIGURADA", 503);
    }
    if (permiso.version !== datos.versionSolicitud) conflicto("VERSION_OBSOLETA");
    const { lineas, ubicacion } = await lineasVigentes(tx, solicitud, datos.lineas);
    await bloquearStock(tx, sede, ubicacion, lineas.map(l => l.productoId));
    await verificarCompromisos(tx, solicitud, lineas, datos.lineas, null);
    const asignaciones = [];
    for (const [indice, linea] of lineas.entries()) {
      const cantidad = datos.lineas[indice].unidades;
      const asignada = await asignar(tx, sede, ubicacion, linea, cantidad);
      if (asignada.disponible !== cantidad) conflicto("STOCK_INSUFICIENTE");
      asignaciones.push(asignada);
    }
    const version = permiso.version + 1;
    const [nueva] = await tx<{ id: string }[]>`
      INSERT INTO medstock.reservas (solicitud_id,sede_id,ubicacion_id,actor_id,clave,contenido,version,vence_en)
      VALUES (${solicitud}::uuid,${sede},${ubicacion},${permiso.actor},${clave}::uuid,${contenido},${version},
        statement_timestamp() + make_interval(secs => ${vigencia}::int)) RETURNING id
    `;
    await tx`INSERT INTO medstock.reservas_lote ${tx(asignaciones.flatMap(l => l.lotes.map(k => ({
      reserva_id: nueva.id, solicitud_id: solicitud, linea_id: l.lineaId, producto_id: l.productoId, lote: k.lote, unidades: k.unidades,
    }))))}`;
    await tx`UPDATE medstock.solicitudes SET version = ${version} WHERE id = ${solicitud}::uuid`;
    return { repetida: false, reserva: await detalle(tx, nueva.id, sede, solicitud) };
  }));
}

export function cerrarReserva(
  conexion: Conexion, identidad: Identidad, sede: string, solicitud: string, id: string, datos: ReturnType<typeof cierre>,
) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    const permiso = await ambito(tx, identidad, sede, solicitud, true,
      datos.tipo === "invalidada" ? ["responsable_farmaceutico"] : ["farmacia"]);
    if (!permiso) return null;
    const [actual] = await tx<{ ubicacion: string; tipo: string | null; motivo: string | null }[]>`
      SELECT r.ubicacion_id AS ubicacion, c.tipo, c.motivo
      FROM medstock.reservas r LEFT JOIN medstock.cierres_reserva c ON c.reserva_id = r.id
      WHERE r.id = ${id}::uuid AND r.sede_id = ${sede} AND r.solicitud_id = ${solicitud}::uuid
    `;
    if (!actual) return null;
    if (actual.tipo) {
      if (actual.tipo !== datos.tipo || actual.motivo !== datos.motivo) conflicto("RESERVA_YA_CERRADA");
      return { repetida: true, reserva: await detalle(tx, id, sede, solicitud) };
    }
    const productos = await tx<{ producto_id: string }[]>`
      SELECT DISTINCT producto_id FROM medstock.reservas_lote WHERE reserva_id = ${id}::uuid
    `;
    await bloquearStock(tx, sede, actual.ubicacion, productos.map(p => p.producto_id));
    const version = permiso.version + 1;
    const resultado = await tx`
      INSERT INTO medstock.cierres_reserva (reserva_id,actor_id,tipo,motivo,liberadas,version)
      SELECT r.id, ${permiso.actor}, ${datos.tipo}, ${datos.motivo}, sum(m.remanente)::int, ${version}
      FROM medstock.reservas r JOIN medstock.remanentes_reserva m ON m.reserva_id = r.id
      WHERE r.id = ${id}::uuid AND statement_timestamp() < r.vence_en
      GROUP BY r.id HAVING sum(m.remanente) > 0 RETURNING reserva_id
    `;
    if (!resultado.length) conflicto("RESERVA_NO_VIGENTE");
    await tx`UPDATE medstock.solicitudes SET version = ${version} WHERE id = ${solicitud}::uuid`;
    return { repetida: false, reserva: await detalle(tx, id, sede, solicitud) };
  }));
}

export function listarReservas(conexion: Conexion, identidad: Identidad, sede: string, solicitud: string) {
  return conConexion(conexion, async sql => {
    if (!await ambito(sql, identidad, sede, solicitud, false, ["farmacia", "auditor", "responsable_farmaceutico"])) return null;
    const items = await sql`
      SELECT r.id AS "reservaId", r.creada_en AS "creadaEn", r.vence_en AS "venceEn",
        c.tipo AS cierre, coalesce(v.unidades, 0)::int AS vigentes
      FROM medstock.reservas r
      LEFT JOIN medstock.cierres_reserva c ON c.reserva_id = r.id
      LEFT JOIN LATERAL (
        SELECT sum(x.remanente) AS unidades FROM medstock.compromisos_vigentes x WHERE x.reserva_id = r.id
      ) v ON true
      WHERE r.solicitud_id = ${solicitud}::uuid AND r.sede_id = ${sede}
      ORDER BY r.creada_en DESC, r.id DESC LIMIT 50
    `;
    return { items };
  });
}
