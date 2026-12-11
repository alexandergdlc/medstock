import { asignar } from "../despachos/repositorio.ts";
import { bloquearStock } from "../inventario/bloqueo.ts";
import type { Sql } from "postgres";
import { conConexion, type Conexion } from "../acceso/repositorio.ts";
import type { Identidad } from "../acceso/sesion.ts";
import { ErrorInventario } from "../inventario/entrada.ts";
import type { recepcionTraslado, solicitudTraslado } from "./entrada.ts";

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
        CASE WHEN e.traslado_id IS NOT NULL THEN
          CASE WHEN EXISTS (SELECT 1 FROM medstock.transito_traslados x WHERE x.traslado_id = t.id AND x.en_transito > 0)
            THEN 'en_transito' ELSE 'recibido' END
          WHEN a.traslado_id IS NULL THEN 'solicitado' ELSE 'autorizado' END AS estado,
        (SELECT coalesce(json_agg(json_build_object('productoId',x.producto_id,'lote',x.lote,
          'expedidas',x.expedidas,'aceptadas',x.aceptadas,'danadas',x.danadas,'enTransito',x.en_transito)
          ORDER BY x.producto_id,x.lote),'[]'::json) FROM medstock.transito_traslados x WHERE x.traslado_id = t.id) AS transito,
        a.actor_id AS "autorizadorId", a.autorizada_en AS "autorizadaEn",
        (SELECT json_agg(json_build_object('productoId',l.producto_id,'unidades',l.unidades) ORDER BY l.producto_id)
          FROM medstock.lineas_traslado l WHERE l.traslado_id = t.id) AS lineas
      FROM medstock.traslados t LEFT JOIN medstock.autorizaciones_traslado a ON a.traslado_id = t.id
      LEFT JOIN medstock.expediciones_traslado e ON e.traslado_id = t.id
      WHERE t.id = ${id}::uuid AND ${sede} IN (t.sede_origen,t.sede_destino)
        AND EXISTS (${permiso(sql, identidad, sede, ["responsable_sede", "auditor", "farmacia", "almacenero"])})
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

async function bloquearTraslado(sql: Sql, id: string) {
  await sql`SELECT pg_advisory_xact_lock(hashtextextended(${"traslado/" + id.toLowerCase()}, 0))`;
}

const rolesCustodia = ["farmacia", "almacenero"];

export function expedirTraslado(conexion: Conexion, identidad: Identidad, sede: string, id: string, clave: string) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    await bloquearTraslado(tx, id);
    const [actor] = await permiso(tx, identidad, sede, rolesCustodia);
    if (!actor) return null;
    const [traslado] = await tx<{ ubicacion: string; autorizado: boolean }[]>`
      SELECT t.ubicacion_origen AS ubicacion, a.traslado_id IS NOT NULL AS autorizado
      FROM medstock.traslados t LEFT JOIN medstock.autorizaciones_traslado a ON a.traslado_id = t.id
      WHERE t.id = ${id}::uuid AND t.sede_origen = ${sede}
    `;
    if (!traslado) return null;
    const [anterior] = await tx<{ coincide: boolean }[]>`
      SELECT clave = ${clave}::uuid AND actor_id = ${actor.id} AS coincide FROM medstock.expediciones_traslado WHERE traslado_id = ${id}::uuid
    `;
    if (anterior) {
      if (!anterior.coincide) throw new ErrorInventario("TRASLADO_YA_EXPEDIDO", 409);
      return { id, repetida: true };
    }
    if (!traslado.autorizado) throw new ErrorInventario("TRASLADO_NO_AUTORIZADO", 409);
    const lineas = await tx<{ productoId: string; unidades: number; activo: boolean }[]>`
      SELECT l.producto_id AS "productoId", l.unidades, p.activo FROM medstock.lineas_traslado l
      JOIN medstock.productos p ON p.id = l.producto_id WHERE l.traslado_id = ${id}::uuid ORDER BY l.producto_id
    `;
    await bloquearStock(tx, sede, traslado.ubicacion, lineas.map(l => l.productoId));
    const lotes = [];
    for (const [i, l] of lineas.entries()) {
      if (!l.activo) throw new ErrorInventario("PRODUCTO_NO_DISPONIBLE", 409);
      const seleccion = await asignar(tx, sede, traslado.ubicacion,
        { lineaId: i + 1, productoId: l.productoId, pendiente: l.unidades, origen: traslado.ubicacion }, l.unidades);
      if (seleccion.disponible !== l.unidades) throw new ErrorInventario("STOCK_INSUFICIENTE", 409);
      lotes.push(...seleccion.lotes.map(k => ({ traslado_id: id, producto_id: l.productoId, lote: k.lote, unidades: k.unidades })));
    }
    await tx`INSERT INTO medstock.expediciones_traslado (traslado_id,actor_id,clave) VALUES (${id}::uuid,${actor.id},${clave}::uuid)`;
    await tx`INSERT INTO medstock.lotes_expedidos ${tx(lotes)}`;
    return { id, repetida: false };
  }));
}

export function recibirTraslado(
  conexion: Conexion, identidad: Identidad, sede: string, id: string, clave: string, datos: ReturnType<typeof recepcionTraslado>,
) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    await bloquearTraslado(tx, id);
    const [actor] = await permiso(tx, identidad, sede, rolesCustodia);
    if (!actor) return null;
    const [traslado] = await tx<{ ubicacion: string; activa: boolean; expedido: boolean }[]>`
      SELECT t.ubicacion_destino AS ubicacion, u.activa, e.traslado_id IS NOT NULL AS expedido
      FROM medstock.traslados t LEFT JOIN medstock.expediciones_traslado e ON e.traslado_id = t.id
      JOIN medstock.ubicaciones u ON u.sede_id=t.sede_destino AND u.id=t.ubicacion_destino
      WHERE t.id = ${id}::uuid AND t.sede_destino = ${sede}
    `;
    if (!traslado) return null;
    const contenido = tx.json(datos);
    const [anterior] = await tx<{ id: string; coincide: boolean }[]>`
      SELECT id, contenido = ${contenido} AND actor_id = ${actor.id} AS coincide
      FROM medstock.recepciones_traslado WHERE traslado_id = ${id}::uuid AND clave = ${clave}::uuid
    `;
    if (anterior) {
      if (!anterior.coincide) throw new ErrorInventario("CLAVE_REUTILIZADA", 409);
      return { id: anterior.id, repetida: true };
    }
    if (!traslado.expedido) throw new ErrorInventario("TRASLADO_NO_EXPEDIDO", 409);
    if (!traslado.activa) throw new ErrorInventario("UBICACION_INVALIDA", 409);
    await bloquearStock(tx, sede, traslado.ubicacion, datos.lineas.map(l => l.productoId));
    const pendientes = await tx<{ producto_id: string; lote: string; en_transito: number; elegible: boolean }[]>`
      SELECT x.producto_id,x.lote,x.en_transito,p.activo AND
        k.vence > (statement_timestamp() AT TIME ZONE s.zona_horaria)::date AS elegible
      FROM medstock.transito_traslados x JOIN medstock.productos p ON p.id=x.producto_id
      JOIN medstock.lotes k ON k.producto_id=x.producto_id AND k.codigo=x.lote
      JOIN medstock.sedes s ON s.id=${sede}
      WHERE x.traslado_id = ${id}::uuid
    `;
    const porLote = new Map(pendientes.map(l => [JSON.stringify([l.producto_id,l.lote]),l]));
    for (const linea of datos.lineas) {
      const pendiente = porLote.get(JSON.stringify([linea.productoId,linea.lote]));
      if (!pendiente || linea.aceptadas + linea.danadas > pendiente.en_transito) {
        throw new ErrorInventario("TRANSITO_INSUFICIENTE", 409);
      }
      if (linea.aceptadas && !pendiente.elegible) throw new ErrorInventario("LOTE_NO_ELEGIBLE", 409);
    }
    const [nueva] = await tx<{ id: string }[]>`
      INSERT INTO medstock.recepciones_traslado (traslado_id,actor_id,clave,contenido)
      VALUES (${id}::uuid,${actor.id},${clave}::uuid,${contenido}) RETURNING id
    `;
    await tx`INSERT INTO medstock.lotes_recibidos_traslado ${tx(datos.lineas.map(l => ({
      recepcion_id: nueva.id, traslado_id: id, producto_id: l.productoId, lote:l.lote,
      aceptadas:l.aceptadas, danadas:l.danadas, observacion:l.observacion,
    })))}`;
    return { id:nueva.id, repetida:false };
  }));
}
