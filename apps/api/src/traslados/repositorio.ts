import type { Sql } from "postgres";
import { conConexion, type Conexion } from "../acceso/repositorio.ts";
import type { Identidad } from "../acceso/sesion.ts";
import { ErrorInventario } from "../inventario/entrada.ts";
import type { solicitudTraslado } from "./entrada.ts";

function permiso(sql: Sql, identidad: Identidad, sede: string, roles: string[]) {
  return sql<{ id: string }[]>`
    SELECT t.id FROM medstock.identidades i
    JOIN medstock.trabajadores t ON t.id = i.trabajador_id AND t.activo
    JOIN medstock.sedes s ON s.id = ${sede} AND s.activa
    WHERE i.emisor = ${identidad.emisor} AND i.sujeto = ${identidad.sujeto}::uuid AND i.activa
      AND EXISTS (SELECT 1 FROM medstock.asignaciones_sede a WHERE a.sede_id = s.id AND a.trabajador_id = t.id
        AND a.activa AND a.rol IN ${sql(roles)})
  `;
}

export function crearTraslado(conexion: Conexion, identidad: Identidad, sede: string, clave: string, datos: ReturnType<typeof solicitudTraslado>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    const [actor] = await permiso(tx, identidad, sede, ["responsable_sede"]);
    if (!actor) return null;
    const llave = JSON.stringify(["traslado", sede, actor.id, clave.toLowerCase()]);
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${llave}, 0))`;
    if (!(await permiso(tx, identidad, sede, ["responsable_sede"])).some(p => p.id === actor.id)) return null;
    const contenido = tx.json(datos);
    const [previa] = await tx<{ id: string; coincide: boolean }[]>`
      SELECT id, contenido = ${contenido} AS coincide FROM medstock.traslados
      WHERE sede_destino = ${sede} AND solicitante_id = ${actor.id} AND clave = ${clave}::uuid
    `;
    if (previa) {
      if (!previa.coincide) throw new ErrorInventario("CLAVE_REUTILIZADA", 409);
      return { id: previa.id, repetida: true };
    }
    const [validacion] = await tx<{ ubicaciones: number; productos: number }[]>`
      SELECT (SELECT count(*)::int FROM medstock.ubicaciones u JOIN medstock.sedes s ON s.id = u.sede_id AND s.activa
        WHERE u.activa AND ((u.sede_id = ${sede} AND u.id = ${datos.destino})
          OR (u.sede_id = ${datos.sedeOrigen} AND u.id = ${datos.origen}))) AS ubicaciones,
        (SELECT count(*)::int FROM medstock.productos WHERE activo AND id IN ${tx(datos.lineas.map(l => l.productoId))}) AS productos
    `;
    if (validacion.ubicaciones !== 2) throw new ErrorInventario("UBICACION_INVALIDA");
    if (validacion.productos !== datos.lineas.length) throw new ErrorInventario("PRODUCTO_NO_DISPONIBLE");
    const [nueva] = await tx<{ id: string }[]>`
      INSERT INTO medstock.traslados (sede_origen,ubicacion_origen,sede_destino,ubicacion_destino,solicitante_id,clave,contenido)
      VALUES (${datos.sedeOrigen},${datos.origen},${sede},${datos.destino},${actor.id},${clave}::uuid,${contenido}) RETURNING id
    `;
    await tx`INSERT INTO medstock.lineas_traslado ${tx(datos.lineas.map(l => ({
      traslado_id: nueva.id, producto_id: l.productoId, unidades: l.unidades,
    })))}`;
    return { id: nueva.id, repetida: false };
  }));
}

export function leerTraslado(conexion: Conexion, identidad: Identidad, sede: string, id: string) {
  return conConexion(conexion, async sql => {
    const [fila] = await sql`
      SELECT t.id, t.sede_origen AS "sedeOrigenId", t.ubicacion_origen AS "ubicacionOrigenId",
        t.sede_destino AS "sedeDestinoId", t.ubicacion_destino AS "ubicacionDestinoId",
        t.solicitante_id AS "solicitanteId", t.solicitada_en AS "solicitadaEn",
        CASE WHEN a.traslado_id IS NULL THEN 'solicitado' ELSE 'autorizado' END AS estado,
        a.actor_id AS "autorizadorId", a.autorizada_en AS "autorizadaEn",
        (SELECT json_agg(json_build_object('productoId',l.producto_id,'unidades',l.unidades) ORDER BY l.producto_id)
          FROM medstock.lineas_traslado l WHERE l.traslado_id = t.id) AS lineas
      FROM medstock.traslados t LEFT JOIN medstock.autorizaciones_traslado a ON a.traslado_id = t.id
      WHERE t.id = ${id}::uuid AND ${sede} IN (t.sede_origen,t.sede_destino)
        AND EXISTS (${permiso(sql, identidad, sede, ["responsable_sede", "auditor"])})
    `;
    return fila ?? null;
  });
}

export function autorizarTraslado(conexion: Conexion, identidad: Identidad, sede: string, id: string) {
  return conConexion(conexion, async sql => {
    const resultado = await sql`
      INSERT INTO medstock.autorizaciones_traslado (traslado_id, actor_id)
      SELECT t.id, p.id FROM medstock.traslados t
      CROSS JOIN (${permiso(sql, identidad, sede, ["responsable_sede"])}) p
      JOIN medstock.ubicaciones o ON o.sede_id = t.sede_origen AND o.id = t.ubicacion_origen AND o.activa
      JOIN medstock.ubicaciones d ON d.sede_id = t.sede_destino AND d.id = t.ubicacion_destino AND d.activa
      JOIN medstock.sedes sd ON sd.id = t.sede_destino AND sd.activa
      WHERE t.id = ${id}::uuid AND t.sede_origen = ${sede}
      ON CONFLICT (traslado_id) DO NOTHING
      RETURNING traslado_id
    `;
    if (!resultado.length) {
      const [anterior] = await sql`
        SELECT a.traslado_id FROM medstock.autorizaciones_traslado a
        JOIN medstock.traslados t ON t.id = a.traslado_id
        WHERE t.id = ${id}::uuid AND t.sede_origen = ${sede}
          AND EXISTS (${permiso(sql, identidad, sede, ["responsable_sede"])})
      `;
      if (!anterior) return null;
    }
    return { id, estado: "autorizado" };
  });
}
