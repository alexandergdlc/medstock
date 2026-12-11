import { bloquearSedes, evaluarOrigen } from "../planeamiento/redistribucion.ts";
import { asignar } from "../despachos/repositorio.ts";
import { bloquearStock } from "../inventario/bloqueo.ts";
import type { Sql } from "postgres";
import { conConexion, type Conexion } from "../acceso/repositorio.ts";
import type { Identidad } from "../acceso/sesion.ts";
import { ErrorInventario } from "../inventario/entrada.ts";
import type { faltanteTraslado, recepcionTraslado, solicitudTraslado } from "./entrada.ts";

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
            THEN 'en_transito'
            WHEN EXISTS (SELECT 1 FROM medstock.transito_traslados x WHERE x.traslado_id = t.id AND x.ajustadas > 0)
            THEN 'conciliado' ELSE 'recibido' END
          WHEN a.traslado_id IS NULL THEN 'solicitado' ELSE 'autorizado' END AS estado,
        (SELECT coalesce(json_agg(json_build_object('productoId',x.producto_id,'lote',x.lote,
          'expedidas',x.expedidas,'aceptadas',x.aceptadas,'danadas',x.danadas,'ajustadas',x.ajustadas,'enTransito',x.en_transito)
          ORDER BY x.producto_id,x.lote),'[]'::json) FROM medstock.transito_traslados x WHERE x.traslado_id = t.id) AS transito,
        (SELECT coalesce(json_agg(json_build_object(
          'id',f.id,'productoId',f.producto_id,'lote',f.lote,'unidades',f.unidades,'motivo',f.motivo,
          'evidencia',f.evidencia,'solicitanteId',f.solicitante_id,'solicitadaEn',f.solicitada_en,
          'aprobadorId',j.aprobador_id,'aprobadoEn',j.aprobado_en)
          ORDER BY f.solicitada_en,f.id),'[]'::json)
          FROM medstock.faltantes_traslado f LEFT JOIN medstock.ajustes_transito j ON j.faltante_id = f.id
          WHERE f.traslado_id = t.id) AS faltantes,
        a.actor_id AS "autorizadorId", a.autorizada_en AS "autorizadaEn",
        (SELECT json_agg(json_build_object('productoId',l.producto_id,'unidades',l.unidades) ORDER BY l.producto_id)
          FROM medstock.lineas_traslado l WHERE l.traslado_id = t.id) AS lineas
      FROM medstock.traslados t LEFT JOIN medstock.autorizaciones_traslado a ON a.traslado_id = t.id
      LEFT JOIN medstock.expediciones_traslado e ON e.traslado_id = t.id
      WHERE t.id = ${id}::uuid AND ${sede} IN (t.sede_origen,t.sede_destino)
        AND EXISTS (${permiso(sql, identidad, sede, ["responsable_sede", "responsable_farmaceutico", "auditor", "farmacia", "almacenero"])})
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
    const [plan] = await tx<{producto:string; lote:string; origen:string; destino:string; ubicacionOrigen:string;
      ubicacionDestino:string; unidades:number; dias:number}[]>`
      SELECT p.producto_id AS producto,p.lote,p.sede_origen AS origen,p.sede_destino AS destino,
        p.ubicacion_origen AS "ubicacionOrigen",p.ubicacion_destino AS "ubicacionDestino",p.unidades,p.dias_transporte AS dias
      FROM medstock.decisiones_redistribucion d JOIN medstock.propuestas_redistribucion p ON p.id=d.propuesta_id
      WHERE d.traslado_id=${id}::uuid
    `;
    if (plan) {
      await bloquearSedes(tx,plan.destino,plan.origen,plan.producto);
      await evaluarOrigen(tx,plan.destino,plan);
    }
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
        NOT EXISTS (SELECT 1 FROM medstock.lotes_bloqueados b WHERE b.sede_id=s.id AND b.producto_id=x.producto_id AND b.lote=x.lote) AND
        medstock.vence_operativo(s.id,k.producto_id,k.codigo,k.vence) > (statement_timestamp() AT TIME ZONE s.zona_horaria)::date AS elegible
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

const rolesAprobacion = ["responsable_sede", "responsable_farmaceutico"];

export function registrarFaltante(
  conexion: Conexion, identidad: Identidad, sede: string, id: string, clave: string, datos: ReturnType<typeof faltanteTraslado>,
) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    await bloquearTraslado(tx, id);
    const [actor] = await permiso(tx, identidad, sede, [...rolesCustodia, ...rolesAprobacion]);
    const [traslado] = await tx`SELECT id FROM medstock.traslados WHERE id = ${id}::uuid AND sede_destino = ${sede}`;
    if (!actor || !traslado) return null;
    const [previo] = await tx<{id: string; coincide: boolean}[]>`
      SELECT id, solicitante_id = ${actor.id} AND producto_id = ${datos.productoId} AND lote = ${datos.lote}
        AND unidades = ${datos.unidades} AND motivo = ${datos.motivo} AND evidencia = ${datos.evidencia} AS coincide
      FROM medstock.faltantes_traslado WHERE traslado_id = ${id}::uuid AND clave = ${clave}::uuid
    `;
    if (previo) {
      if (!previo.coincide) throw new ErrorInventario("CLAVE_REUTILIZADA", 409);
      return { id: previo.id, repetida: true };
    }
    const [saldo] = await tx<{en_transito: number}[]>`
      SELECT en_transito FROM medstock.transito_traslados
      WHERE traslado_id = ${id}::uuid AND producto_id = ${datos.productoId} AND lote = ${datos.lote}
    `;
    if (!saldo || saldo.en_transito < datos.unidades) throw new ErrorInventario("TRANSITO_INSUFICIENTE", 409);
    const [nuevo] = await tx<{id: string}[]>`
      INSERT INTO medstock.faltantes_traslado (traslado_id, producto_id, lote, sede_id, solicitante_id, clave, unidades, motivo, evidencia)
      VALUES (${id}::uuid,${datos.productoId},${datos.lote},${sede},${actor.id},${clave}::uuid,${datos.unidades},${datos.motivo},${datos.evidencia})
      RETURNING id
    `;
    return { id: nuevo.id, repetida: false };
  }));
}

export function aprobarFaltante(conexion: Conexion, identidad: Identidad, sede: string, id: string, faltante: string) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    await bloquearTraslado(tx, id);
    const [actor] = await permiso(tx, identidad, sede, rolesAprobacion);
    if (!actor) return null;
    const [propuesta] = await tx<{solicitante_id: string; unidades: number; en_transito: number; aprobada: boolean}[]>`
      SELECT f.solicitante_id, f.unidades, x.en_transito, a.faltante_id IS NOT NULL AS aprobada
      FROM medstock.faltantes_traslado f
      JOIN medstock.transito_traslados x USING (traslado_id, producto_id, lote)
      LEFT JOIN medstock.ajustes_transito a ON a.faltante_id = f.id
      WHERE f.traslado_id = ${id}::uuid AND f.id = ${faltante}::uuid AND f.sede_id = ${sede}
    `;
    if (!propuesta) return null;
    if (propuesta.solicitante_id === actor.id) throw new ErrorInventario("FALTANTE_REQUIERE_OTRO_APROBADOR", 403);
    if (propuesta.aprobada) return { id: faltante, repetida: true };
    if (propuesta.unidades > propuesta.en_transito) throw new ErrorInventario("TRANSITO_INSUFICIENTE", 409);
    await tx`
      INSERT INTO medstock.ajustes_transito (faltante_id, solicitante_id, aprobador_id)
      VALUES (${faltante}::uuid,${propuesta.solicitante_id},${actor.id})
    `;
    return { id: faltante, repetida: false };
  }));
}
