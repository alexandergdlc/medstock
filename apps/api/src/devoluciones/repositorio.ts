import type { Sql } from "postgres";
import { conConexion, type Conexion } from "../acceso/repositorio.ts";
import type { Identidad } from "../acceso/sesion.ts";
import { ambito, conflicto } from "../despachos/repositorio.ts";
import { bloquearStock } from "../inventario/bloqueo.ts";
import type { devolucion, evaluacion } from "./entrada.ts";

async function despacho(sql: Sql, identidad: Identidad, sede: string, id: string, roles: string[]) {
  const [d] = await sql<{solicitud_id: string; ubicacion_id: string}[]>`
    SELECT solicitud_id, ubicacion_id FROM medstock.despachos WHERE sede_id = ${sede} AND id = ${id}::uuid
  `;
  if (!d) return null;
  const acceso = await ambito(sql, identidad, sede, d.solicitud_id, false, roles);
  return acceso ? {actor: acceso.actor, ubicacion: d.ubicacion_id} : null;
}

async function bloquear(sql: Sql, id: string) {
  await sql`SELECT pg_advisory_xact_lock(hashtextextended(${"devolucion/" + id.toLowerCase()}, 0))`;
}

export function consultarDevoluciones(conexion: Conexion, identidad: Identidad, sede: string, id: string) {
  return conConexion(conexion, async sql => {
    const d = await despacho(sql, identidad, sede, id, ["farmacia", "responsable_farmaceutico", "auditor"]);
    if (!d) return null;
    const [detalle] = await sql`
      SELECT ${d.ubicacion}::text AS ubicacion,
        (SELECT coalesce(json_agg(json_build_object(
          'lineaId',s.linea_id,'productoId',s.producto_id,'lote',s.lote,'entregadas',s.unidades,
          'retornables',s.unidades-(SELECT coalesce(sum(r.unidades),0) FROM medstock.devoluciones r
            WHERE r.despacho_id=s.despacho_id AND r.linea_id=s.linea_id AND r.lote=s.lote))
          ORDER BY s.linea_id,s.lote),'[]'::json)
          FROM medstock.salidas_lote s WHERE s.despacho_id=${id}::uuid) AS salidas,
        (SELECT coalesce(json_agg(json_build_object('id',r.id,'lineaId',r.linea_id,'lote',r.lote,'unidades',r.unidades,
          'origen',r.origen,'causa',r.causa,'evidencia',r.evidencia,'actorId',r.actor_id,'registradaEn',r.registrada_en,
          'evaluaciones',(SELECT coalesce(json_agg(json_build_object('id',e.id,'decision',e.decision,'unidades',e.unidades,
            'motivo',e.motivo,'evidencia',e.evidencia,'causa',e.causa,'actorId',e.actor_id,'evaluadaEn',e.evaluada_en)
            ORDER BY e.evaluada_en,e.id),'[]'::json) FROM medstock.evaluaciones_devolucion e WHERE e.devolucion_id=r.id))
          ORDER BY r.registrada_en,r.id),'[]'::json)
          FROM medstock.devoluciones r WHERE r.despacho_id=${id}::uuid) AS devoluciones
    `;
    return detalle;
  });
}

export function registrarDevolucion(conexion: Conexion, identidad: Identidad, sede: string, id: string,
  clave: string, datos: ReturnType<typeof devolucion>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    await bloquear(tx, id);
    const d = await despacho(tx, identidad, sede, id, ["farmacia"]);
    if (!d) return null;
    const [previa] = await tx<{id: string; coincide: boolean}[]>`
      SELECT id, actor_id=${d.actor} AND linea_id=${datos.lineaId} AND lote=${datos.lote} AND unidades=${datos.unidades}
        AND origen=${datos.origen} AND causa IS NOT DISTINCT FROM ${datos.causa}
        AND evidencia IS NOT DISTINCT FROM ${datos.evidencia} AS coincide
      FROM medstock.devoluciones WHERE despacho_id=${id}::uuid AND clave=${clave}::uuid
    `;
    if (previa) {
      if (!previa.coincide) conflicto("CLAVE_REUTILIZADA");
      return { id: previa.id, repetida: true };
    }
    const [salida] = await tx<{producto_id: string; retornables: number; activa: boolean}[]>`
      SELECT s.producto_id, u.activa,
        (s.unidades - (SELECT coalesce(sum(r.unidades),0) FROM medstock.devoluciones r
          WHERE r.despacho_id=s.despacho_id AND r.linea_id=s.linea_id AND r.lote=s.lote))::int AS retornables
      FROM medstock.salidas_lote s JOIN medstock.ubicaciones u ON u.sede_id=${sede} AND u.id=${d.ubicacion}
      WHERE s.despacho_id=${id}::uuid AND s.linea_id=${datos.lineaId} AND s.lote=${datos.lote}
    `;
    if (!salida || salida.retornables < datos.unidades) conflicto("SALDO_RETORNABLE_INSUFICIENTE");
    if (!salida.activa) conflicto("UBICACION_INVALIDA");
    await bloquearStock(tx, sede, d.ubicacion, [salida.producto_id]);
    const [nueva] = await tx<{id: string}[]>`
      INSERT INTO medstock.devoluciones (despacho_id,linea_id,lote,actor_id,clave,unidades,origen,causa,evidencia)
      VALUES (${id}::uuid,${datos.lineaId},${datos.lote},${d.actor},${clave}::uuid,${datos.unidades},
        ${datos.origen},${datos.causa},${datos.evidencia}) RETURNING id
    `;
    return { id: nueva.id, repetida: false };
  }));
}

export function evaluarDevolucion(conexion: Conexion, identidad: Identidad, sede: string, id: string, retorno: string,
  clave: string, datos: ReturnType<typeof evaluacion>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    await bloquear(tx, id);
    const d = await despacho(tx, identidad, sede, id, ["responsable_farmaceutico"]);
    if (!d) return null;
    const [linea] = await tx<{producto_id: string; lote: string; causa: string | null; pendientes: number}[]>`
      SELECT s.producto_id, r.lote, r.causa, (r.unidades - (SELECT coalesce(sum(e.unidades),0)
        FROM medstock.evaluaciones_devolucion e WHERE e.devolucion_id=r.id AND e.decision<>'mantener'))::int AS pendientes
      FROM medstock.devoluciones r JOIN medstock.salidas_lote s USING (despacho_id,linea_id,lote)
      WHERE r.id=${retorno}::uuid AND r.despacho_id=${id}::uuid
    `;
    if (!linea) return null;
    const [previa] = await tx<{id: string; coincide: boolean}[]>`
      SELECT id, actor_id=${d.actor} AND decision=${datos.decision} AND unidades=${datos.unidades}
        AND motivo=${datos.motivo} AND evidencia=${datos.evidencia} AND causa IS NOT DISTINCT FROM ${datos.causa} AS coincide
      FROM medstock.evaluaciones_devolucion WHERE devolucion_id=${retorno}::uuid AND clave=${clave}::uuid
    `;
    if (previa) {
      if (!previa.coincide) conflicto("CLAVE_REUTILIZADA");
      return { id: previa.id, repetida: true };
    }
    if (linea.pendientes < datos.unidades) conflicto("SALDO_EVALUABLE_INSUFICIENTE");
    if (datos.decision === "liberar") {
      if (!linea.causa && !datos.causa) conflicto("CAUSA_RETORNO_REQUERIDA");
      await bloquearStock(tx, sede, d.ubicacion, [linea.producto_id]);
      const [lote] = await tx`
        SELECT 1 FROM medstock.lotes k JOIN medstock.productos p ON p.id=k.producto_id AND p.activo
        JOIN medstock.sedes s ON s.id=${sede} AND s.activa
        JOIN medstock.ubicaciones u ON u.sede_id=s.id AND u.id=${d.ubicacion} AND u.activa
        WHERE k.producto_id=${linea.producto_id} AND k.codigo=${linea.lote}
          AND NOT EXISTS (SELECT 1 FROM medstock.lotes_bloqueados b WHERE b.sede_id=s.id AND b.producto_id=k.producto_id AND b.lote=k.codigo)
          AND medstock.vence_operativo(s.id,k.producto_id,k.codigo,k.vence) > (statement_timestamp() AT TIME ZONE s.zona_horaria)::date
      `;
      if (!lote) conflicto("LOTE_NO_ELEGIBLE");
    }
    const [nueva] = await tx<{id: string}[]>`
      INSERT INTO medstock.evaluaciones_devolucion (devolucion_id,actor_id,clave,unidades,decision,motivo,evidencia,causa)
      VALUES (${retorno}::uuid,${d.actor},${clave}::uuid,${datos.unidades},${datos.decision},${datos.motivo},
        ${datos.evidencia},${datos.causa}) RETURNING id
    `;
    return { id: nueva.id, repetida: false };
  }));
}
