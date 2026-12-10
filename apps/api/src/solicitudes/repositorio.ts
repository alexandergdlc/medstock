import type { Sql } from "postgres";
import { conConexion, type Conexion } from "../acceso/repositorio.ts";
import type { Identidad } from "../acceso/sesion.ts";
import { ErrorInventario } from "../inventario/entrada.ts";
import type { autorizacion, solicitud } from "./entrada.ts";

function actores(sql: Sql, identidad: Identidad, sede: string) {
  return sql`
    SELECT t.id, a.rol
    FROM medstock.identidades i
    JOIN medstock.trabajadores t ON t.id = i.trabajador_id AND t.activo
    JOIN medstock.asignaciones_sede a ON a.trabajador_id = t.id AND a.activa
    JOIN medstock.sedes s ON s.id = a.sede_id AND s.activa
    WHERE i.emisor = ${identidad.emisor} AND i.sujeto = ${identidad.sujeto}::uuid AND i.activa AND s.id = ${sede}
  `;
}

function saldos(sql: Sql, id: string) {
  return sql<{ lineaId: number; productoId: string; solicitadas: number; autorizadas: number; rechazadas: number; porDecidir: number; entregadas: number; autorizadasPendientes: number }[]>`
    SELECT l.id AS "lineaId", l.producto_id AS "productoId", l.solicitadas,
      coalesce(sum(a.autorizadas), 0)::int AS autorizadas, coalesce(sum(a.rechazadas), 0)::int AS rechazadas,
      (l.solicitadas - coalesce(sum(a.autorizadas + a.rechazadas), 0))::int AS "porDecidir",
      coalesce(d.entregadas, 0)::int AS entregadas,
      (coalesce(sum(a.autorizadas), 0) - coalesce(d.entregadas, 0))::int AS "autorizadasPendientes"
    FROM medstock.lineas_solicitud l
    LEFT JOIN medstock.lineas_autorizacion a ON a.solicitud_id = l.solicitud_id AND a.linea_id = l.id
    LEFT JOIN LATERAL (
      SELECT sum(x.unidades) AS entregadas FROM medstock.salidas_lote x
      WHERE x.solicitud_id = l.solicitud_id AND x.linea_id = l.id
    ) d ON true
    WHERE l.solicitud_id = ${id}::uuid
    GROUP BY l.id, l.producto_id, l.solicitadas, d.entregadas ORDER BY l.id
  `;
}

export function crearSolicitud(conexion: Conexion, identidad: Identidad, sede: string, datos: ReturnType<typeof solicitud>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    const [solicitante] = await tx<{ id: string }[]>`
      SELECT a.id FROM (${actores(tx, identidad, sede)}) a
      JOIN medstock.asignaciones_servicio x ON x.trabajador_id = a.id AND x.sede_id = ${sede} AND x.activa
      JOIN medstock.servicios s ON s.sede_id = x.sede_id AND s.id = x.servicio_id AND s.activo
      WHERE a.rol = 'solicitante' AND s.id = ${datos.servicioDestinoId}
    `;
    if (!solicitante) return null;
    const productos = datos.lineas.map(linea => linea.productoId);
    const [validacion] = await tx<{ activos: number }[]>`
      SELECT count(*)::int AS activos FROM medstock.productos WHERE activo AND id IN ${tx(productos)}
    `;
    if (validacion.activos !== productos.length) throw new ErrorInventario("PRODUCTO_NO_DISPONIBLE");
    const [nueva] = await tx<{ id: string; version: number }[]>`
      INSERT INTO medstock.solicitudes (sede_id, servicio_id, solicitante_id)
      VALUES (${sede}, ${datos.servicioDestinoId}, ${solicitante.id}) RETURNING id, version
    `;
    await tx`INSERT INTO medstock.lineas_solicitud ${tx(datos.lineas.map((linea, indice) => ({
      solicitud_id: nueva.id, id: indice + 1, producto_id: linea.productoId, solicitadas: linea.unidadesSolicitadas,
    })))}`;
    return { ...nueva, seguimiento: nueva.id, solicitanteId: solicitante.id, lineas: await saldos(tx, nueva.id) };
  }));
}

export function leerSolicitud(conexion: Conexion, identidad: Identidad, sede: string, id: string) {
  return conConexion(conexion, async sql => {
    const [fila] = await sql<{ resultado: object }[]>`
      SELECT json_build_object(
        'id', s.id, 'seguimiento', s.id, 'version', s.version, 'servicioDestinoId', s.servicio_id, 'solicitanteId', s.solicitante_id,
        'lineas', (SELECT json_agg(l) FROM (${saldos(sql, id)}) l)
      ) AS resultado
      FROM medstock.solicitudes s
      WHERE s.id = ${id}::uuid AND s.sede_id = ${sede}
        AND EXISTS (SELECT 1 FROM (${actores(sql, identidad, sede)}) a
          WHERE a.rol IN ('farmacia', 'responsable_farmaceutico')
             OR (a.rol = 'solicitante' AND EXISTS (
               SELECT 1 FROM medstock.asignaciones_servicio x
               JOIN medstock.servicios d ON d.sede_id = x.sede_id AND d.id = x.servicio_id AND d.activo
               WHERE x.trabajador_id = a.id AND x.sede_id = s.sede_id AND x.servicio_id = s.servicio_id AND x.activa
             )))
    `;
    return fila?.resultado ?? null;
  });
}

export function autorizarSolicitud(
  conexion: Conexion, identidad: Identidad, sede: string, id: string, datos: ReturnType<typeof autorizacion>,
) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    const [actor] = await tx<{ id: string }[]>`
      SELECT a.id FROM (${actores(tx, identidad, sede)}) a
      WHERE a.rol IN ('farmacia', 'responsable_farmaceutico') LIMIT 1
    `;
    if (!actor) return null;
    const [actual] = await tx<{ version: number }[]>`
      SELECT version FROM medstock.solicitudes WHERE id = ${id}::uuid AND sede_id = ${sede} FOR UPDATE
    `;
    if (!actual) return null;
    if (actual.version !== datos.versionSolicitud) throw new ErrorInventario("VERSION_OBSOLETA", 409);
    const [origen] = await tx`
      SELECT id FROM medstock.ubicaciones WHERE sede_id = ${sede} AND id = ${datos.ubicacionOrigenId} AND activa
    `;
    if (!origen) throw new ErrorInventario("UBICACION_INVALIDA");
    const existentes = new Map((await saldos(tx, id)).map(linea => [linea.lineaId, linea]));
    for (const linea of datos.lineas) {
      const saldo = existentes.get(linea.lineaId);
      if (!saldo) throw new ErrorInventario("LINEA_INVALIDA");
      if (linea.autorizadas + linea.rechazadas > saldo.porDecidir) throw new ErrorInventario("SALDO_POR_DECIDIR_INSUFICIENTE", 409);
    }
    const version = actual.version + 1;
    const [decision] = await tx<{ id: string }[]>`
      INSERT INTO medstock.autorizaciones (solicitud_id, sede_id, ubicacion_origen_id, actor_id, version)
      VALUES (${id}, ${sede}, ${datos.ubicacionOrigenId}, ${actor.id}, ${version}) RETURNING id
    `;
    await tx`INSERT INTO medstock.lineas_autorizacion ${tx(datos.lineas.map(linea => ({
      autorizacion_id: decision.id, solicitud_id: id, linea_id: linea.lineaId,
      autorizadas: linea.autorizadas, rechazadas: linea.rechazadas, motivo_rechazo: linea.motivo,
    })))}`;
    await tx`UPDATE medstock.solicitudes SET version = ${version} WHERE id = ${id}::uuid`;
    return { id: decision.id, version, lineas: await saldos(tx, id) };
  }));
}

export function listarServicios(conexion: Conexion, identidad: Identidad, sede: string) {
  return conConexion(conexion, async sql => {
    const servicios = await sql<{ id: string; nombre: string }[]>`
      SELECT s.id, s.nombre FROM (${actores(sql, identidad, sede)}) a
      JOIN medstock.asignaciones_servicio x ON x.trabajador_id = a.id AND x.sede_id = ${sede} AND x.activa
      JOIN medstock.servicios s ON s.sede_id = x.sede_id AND s.id = x.servicio_id AND s.activo
      WHERE a.rol = 'solicitante' ORDER BY s.nombre, s.id
    `;
    return { servicios };
  });
}
