import type { Sql } from "postgres";
import { conConexion, type Conexion } from "../acceso/repositorio.ts";
import type { Identidad } from "../acceso/sesion.ts";
import { conflicto } from "../despachos/repositorio.ts";
import { ambito } from "../inventario/repositorio.ts";
import { bloquearProductoSede, bloquearStock } from "../inventario/bloqueo.ts";
import { ErrorInventario } from "../inventario/entrada.ts";
import type { controlLote, decidirControl, loteControl, operacionControl } from "./entrada.ts";

const responsables = ["responsable_sede", "responsable_farmaceutico"];
const operadores = ["almacenero", "farmacia", ...responsables];
const farmaceuticos = ["responsable_farmaceutico"];

async function bloquearOperacion(tx: Sql, id: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${"control/" + id.toLowerCase()},0))`;
}

export function registrarControl(conexion: Conexion, identidad: Identidad, sede: string, clave: string, d: ReturnType<typeof controlLote>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    await bloquearOperacion(tx, clave);
    await bloquearProductoSede(tx, sede, [d.producto]);
    const [a] = await ambito(tx, identidad, sede, farmaceuticos);
    if (!a) return null;
    const [previo] = await tx<{id: string; coincide: boolean}[]>`
      SELECT id, actor_id=${a.actor} AND producto_id=${d.producto} AND lote=${d.lote}
        AND accion=${d.accion} AND motivo=${d.motivo} AND evidencia=${d.evidencia} AS coincide
      FROM medstock.controles_lote WHERE sede_id=${sede} AND clave=${clave}::uuid
    `;
    if (previo) {
      if (!previo.coincide) conflicto("CLAVE_REUTILIZADA");
      return {id: previo.id, repetida: true};
    }
    const [lote] = await tx<{vigente: boolean; accion: string | null}[]>`
      SELECT p.activo AND medstock.vence_operativo(${sede},l.producto_id,l.codigo,l.vence)>(statement_timestamp() AT TIME ZONE ${a.zona_horaria})::date AS vigente,
        (SELECT b.accion FROM medstock.lotes_bloqueados b WHERE b.sede_id=${sede}
          AND b.producto_id=l.producto_id AND b.lote=l.codigo) AS accion
      FROM medstock.lotes l JOIN medstock.productos p ON p.id=l.producto_id
      WHERE l.producto_id=${d.producto} AND l.codigo=${d.lote}
    `;
    if (!lote) conflicto("LOTE_NO_ENCONTRADO");
    if (d.accion === "liberar" && (!lote.vigente || !lote.accion)) conflicto("LOTE_NO_LIBERABLE");
    if (lote.accion === d.accion || (lote.accion === "retirar" && d.accion === "bloquear")) conflicto("CONTROL_YA_VIGENTE");
    const [e] = await tx<{id: string}[]>`
      INSERT INTO medstock.controles_lote(sede_id,producto_id,lote,actor_id,clave,accion,motivo,evidencia)
      VALUES (${sede},${d.producto},${d.lote},${a.actor},${clave}::uuid,${d.accion},${d.motivo},${d.evidencia}) RETURNING id
    `;
    return {id: e.id, repetida: false};
  }));
}

export function consultarControl(conexion: Conexion, identidad: Identidad, sede: string, d: ReturnType<typeof loteControl>) {
  return conConexion(conexion, async sql => {
    if (!(await ambito(sql, identidad, sede, [...operadores, "auditor"])).length) return null;
    const [detalle] = await sql`
      SELECT
        (SELECT coalesce(json_agg(c ORDER BY c.orden DESC),'[]'::json) FROM (
          SELECT orden,id,accion,motivo,evidencia,actor_id,registrada_en FROM medstock.controles_lote
          WHERE sede_id=${sede} AND producto_id=${d.producto} AND lote=${d.lote} ORDER BY orden DESC LIMIT 50
        ) c) AS controles,
        (SELECT coalesce(json_agg(l),'[]'::json) FROM (
          SELECT ubicacion_id,condicion,cantidad FROM medstock.saldo_lotes
          WHERE sede_id=${sede} AND producto_id=${d.producto} AND lote=${d.lote} AND cantidad>0 ORDER BY ubicacion_id,condicion
        ) l) AS saldos,
        (SELECT coalesce(json_agg(x),'[]'::json) FROM (
          SELECT t.id,t.sede_origen,t.sede_destino,v.en_transito
          FROM medstock.transito_traslados v JOIN medstock.traslados t ON t.id=v.traslado_id
          WHERE ${sede} IN(t.sede_origen,t.sede_destino) AND v.producto_id=${d.producto} AND v.lote=${d.lote} AND v.en_transito>0
          ORDER BY t.id
        ) x) AS transito,
        (SELECT coalesce(json_agg(x),'[]'::json) FROM (
          SELECT d.id,s.linea_id,s.unidades,d.confirmado_en FROM medstock.salidas_lote s
          JOIN medstock.despachos d ON d.id=s.despacho_id
          WHERE d.sede_id=${sede} AND s.producto_id=${d.producto} AND s.lote=${d.lote}
          ORDER BY d.confirmado_en DESC,d.id,s.linea_id
        ) x) AS despachos,
        (SELECT coalesce(json_agg(o),'[]'::json) FROM (
          SELECT o.id,o.tipo,o.condicion,o.ubicacion_id,o.diferencia,o.contado,o.saldo_corte,o.actor_id,
            o.motivo,o.evidencia,o.creada_en,p.decision,p.motivo AS motivo_decision,p.actor_id AS decisor,
            e.ejecutada_en,e.actor_id AS ejecutor
          FROM medstock.operaciones_control o LEFT JOIN medstock.decisiones_control p ON p.operacion_id=o.id
          LEFT JOIN medstock.ejecuciones_control e ON e.operacion_id=o.id
          WHERE o.sede_id=${sede} AND o.producto_id=${d.producto} AND o.lote=${d.lote}
          ORDER BY o.creada_en DESC,o.id
        ) o) AS operaciones
    `;
    return detalle;
  });
}

type ClaveSaldo = { ubicacion: string; producto: string; lote: string; condicion: string };

async function consultarSaldo(tx: Sql, sede: string, d: ClaveSaldo) {
  const [l] = await tx<{ saldo: string; utilizable: boolean }[]>`
    SELECT coalesce(v.cantidad,0)::text AS saldo,p.activo
      AND medstock.vence_operativo(s.id,k.producto_id,k.codigo,k.vence) > (statement_timestamp() AT TIME ZONE s.zona_horaria)::date
      AND NOT EXISTS (SELECT 1 FROM medstock.lotes_bloqueados b WHERE b.sede_id=s.id
        AND b.producto_id=k.producto_id AND b.lote=k.codigo) AS utilizable
    FROM medstock.lotes k JOIN medstock.productos p ON p.id=k.producto_id
    JOIN medstock.sedes s ON s.id=${sede} AND s.activa
    JOIN medstock.ubicaciones u ON u.sede_id=s.id AND u.id=${d.ubicacion} AND u.activa
    LEFT JOIN medstock.saldo_lotes v ON v.sede_id=s.id AND v.ubicacion_id=u.id AND v.producto_id=k.producto_id
      AND v.lote=k.codigo AND v.condicion=${d.condicion}
    WHERE k.producto_id=${d.producto} AND k.codigo=${d.lote}
  `;
  if (!l) conflicto("UBICACION_O_LOTE_INVALIDO");
  return l;
}

export function proponerControl(conexion: Conexion, identidad: Identidad, sede: string, clave: string, d: ReturnType<typeof operacionControl>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    await bloquearOperacion(tx, clave);
    await bloquearStock(tx, sede, d.ubicacion, [d.producto]);
    const [a] = await ambito(tx, identidad, sede, operadores);
    if (!a) return null;
    const [previa] = await tx<{id: string; coincide: boolean}[]>`
      SELECT id,actor_id=${a.actor} AND tipo=${d.tipo} AND ubicacion_id=${d.ubicacion} AND producto_id=${d.producto}
        AND lote=${d.lote} AND condicion=${d.condicion} AND motivo=${d.motivo} AND evidencia=${d.evidencia}
        AND CASE tipo WHEN 'conteo' THEN contado WHEN 'baja' THEN -diferencia ELSE diferencia END = ${d.cantidad} AS coincide
      FROM medstock.operaciones_control WHERE sede_id=${sede} AND clave=${clave}::uuid
    `;
    if (previa) {
      if (!previa.coincide) conflicto("CLAVE_REUTILIZADA");
      return {id: previa.id, repetida: true};
    }
    const {saldo} = await consultarSaldo(tx, sede, d);
    const diferencia = d.tipo === "conteo" ? d.cantidad - Number(saldo) : d.tipo === "baja" ? -d.cantidad : d.cantidad;
    if (Math.abs(diferencia) > 1_000_000) conflicto("DIFERENCIA_FUERA_DE_RANGO");
    const [o] = await tx<{id: string}[]>`
      INSERT INTO medstock.operaciones_control(sede_id,ubicacion_id,producto_id,lote,condicion,tipo,
        diferencia,contado,saldo_corte,actor_id,clave,motivo,evidencia)
      VALUES (${sede},${d.ubicacion},${d.producto},${d.lote},${d.condicion},${d.tipo},
        ${diferencia},${d.tipo === "conteo" ? d.cantidad : null},${saldo},${a.actor},${clave}::uuid,${d.motivo},${d.evidencia})
      RETURNING id
    `;
    return {id: o.id, repetida: false};
  }));
}

async function bloquearAuditoria(tx: Sql, sede: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${"auditoria-control/" + sede},0))`;
}

export function decidirOperacion(conexion: Conexion, identidad: Identidad, sede: string, id: string, d: ReturnType<typeof decidirControl>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    await bloquearOperacion(tx, id);
    await bloquearAuditoria(tx, sede);
    const [a] = await ambito(tx, identidad, sede, responsables);
    if (!a) return null;
    const [o] = await tx<{actor_id: string; diferencia: number}[]>`
      SELECT actor_id,diferencia FROM medstock.operaciones_control WHERE id=${id}::uuid AND sede_id=${sede}
    `;
    if (!o) return null;
    if (o.actor_id === a.actor) throw new ErrorInventario("REQUIERE_OTRO_APROBADOR",403);
    const [p] = await tx<{coincide: boolean}[]>`
      SELECT actor_id=${a.actor} AND decision=${d.decision} AND motivo=${d.motivo} AS coincide
      FROM medstock.decisiones_control WHERE operacion_id=${id}::uuid
    `;
    if (p && !p.coincide) conflicto("DECISION_YA_REGISTRADA");
    if (p) return {id,repetida:true};
    if (!o.diferencia && d.decision === "aprobar") conflicto("CONTEO_SIN_DIFERENCIA");
    await tx`INSERT INTO medstock.decisiones_control(operacion_id,proponente_id,actor_id,emisor,sujeto,decision,motivo)
      VALUES (${id}::uuid,${o.actor_id},${a.actor},${identidad.emisor},${identidad.sujeto}::uuid,${d.decision},${d.motivo})`;
    return {id,repetida:false};
  }));
}

export function ejecutarOperacion(conexion: Conexion, identidad: Identidad, sede: string, id: string) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    await bloquearOperacion(tx, id);
    const [o] = await tx<(ClaveSaldo & {tipo:string; diferencia:number; saldo_corte:string; decision:string|null;
      decisor:string|null; emisor:string; sujeto:string; decidida_en:string; ejecutada:boolean})[]>`
      SELECT ubicacion_id AS ubicacion,producto_id AS producto,lote,condicion,tipo,diferencia,saldo_corte::text,
        d.decision,d.actor_id AS decisor,d.emisor,d.sujeto,d.decidida_en::text,e.operacion_id IS NOT NULL AS ejecutada
      FROM medstock.operaciones_control o LEFT JOIN medstock.decisiones_control d ON d.operacion_id=o.id
      LEFT JOIN medstock.ejecuciones_control e ON e.operacion_id=o.id WHERE o.id=${id}::uuid AND o.sede_id=${sede}
    `;
    if (!o) return null;
    await bloquearStock(tx, sede, o.ubicacion, [o.producto]);
    await bloquearAuditoria(tx, sede);
    const [a] = await ambito(tx, identidad, sede, operadores);
    if (!a) return null;
    if (o.ejecutada) return {id,repetida:true};
    if (o.decision !== "aprobar") conflicto("APROBACION_REQUERIDA");
    const [aprobador] = await ambito(tx, {emisor:o.emisor,sujeto:o.sujeto}, sede, responsables);
    const [revocada] = await tx`
      SELECT 1 FROM medstock.eventos_control
      WHERE sede_id=${sede} AND fecha>${o.decidida_en}::timestamptz
        AND tipo IN ('asignaciones_sede/UPDATE','asignaciones_sede/DELETE')
        AND datos->>'trabajador_id'=${o.decisor} AND datos->>'rol' IN ${tx(responsables)}
        AND (tipo='asignaciones_sede/DELETE' OR datos->>'activa'='false')
      LIMIT 1
    `;
    if (aprobador?.actor !== o.decisor || revocada) conflicto("APROBACION_NO_VIGENTE");
    const saldo = await consultarSaldo(tx, sede, o);
    if (o.tipo === "conteo" && saldo.saldo !== o.saldo_corte) conflicto("CORTE_DESACTUALIZADO");
    if (o.condicion === "utilizable" && o.diferencia>0 && !saldo.utilizable) conflicto("LOTE_NO_ELEGIBLE");
    const [r] = await tx<{ protegidas:string }[]>`
      SELECT (CASE WHEN ${o.condicion}='utilizable' THEN (
        SELECT coalesce(sum(v.remanente),0) FROM medstock.remanentes_reserva v
        JOIN medstock.reservas r ON r.id=v.reserva_id
        WHERE r.sede_id=${sede} AND r.ubicacion_id=${o.ubicacion} AND v.producto_id=${o.producto} AND v.lote=${o.lote}
          AND statement_timestamp()<r.vence_en AND NOT EXISTS (SELECT 1 FROM medstock.cierres_reserva c WHERE c.reserva_id=r.id)
      ) ELSE (
        SELECT coalesce(sum(r.unidades - (SELECT coalesce(sum(e.unidades),0)
          FROM medstock.evaluaciones_devolucion e WHERE e.devolucion_id=r.id AND e.decision<>'mantener')),0)
        FROM medstock.devoluciones r JOIN medstock.despachos d ON d.id=r.despacho_id
        JOIN medstock.salidas_lote s USING(despacho_id,linea_id,lote)
        WHERE d.sede_id=${sede} AND d.ubicacion_id=${o.ubicacion} AND s.producto_id=${o.producto} AND r.lote=${o.lote}
      ) END)::text AS protegidas
    `;
    if (o.diferencia<0 && BigInt(saldo.saldo) + BigInt(o.diferencia) < BigInt(r.protegidas)) conflicto("SALDO_INSUFICIENTE");
    await tx`INSERT INTO medstock.ejecuciones_control(operacion_id,actor_id) VALUES (${id}::uuid,${a.actor})`;
    return {id,repetida:false};
  }));
}

export function consultarAuditoriaControl(conexion: Conexion, identidad: Identidad, sede: string,
  f: ReturnType<typeof import("./entrada.ts").filtrosAuditoria>) {
  return conConexion(conexion, sql => sql.begin("isolation level repeatable read read only", async transaccion => {
    const tx = transaccion as unknown as Sql;
    const [a] = await ambito(tx, identidad, sede, ["auditor"]);
    if (!a) return null;
    const [cierre] = await tx<{secuencia: string; huella: string}[]>`
      SELECT secuencia::text,huella FROM medstock.eventos_control WHERE sede_id=${sede} ORDER BY secuencia DESC LIMIT 1
    `;
    const [anomala] = await tx<{secuencia: string}[]>`
      WITH cadena AS (
        SELECT *,row_number() OVER (ORDER BY secuencia) AS esperada,
          lag(huella,1,repeat('0',64)) OVER (ORDER BY secuencia) AS enlace
        FROM medstock.eventos_control WHERE sede_id=${sede}
      )
      SELECT least(secuencia,esperada)::text AS secuencia FROM cadena
      WHERE secuencia<>esperada OR anterior<>enlace
        OR huella<>medstock.huella_control(sede_id,secuencia,tipo,fecha,datos,anterior)
      ORDER BY esperada LIMIT 1
    `;
    const [referencia] = f.secuencia && f.secuencia !== "0" ? await tx<{huella:string}[]>`
      SELECT huella FROM medstock.eventos_control WHERE sede_id=${sede} AND secuencia=${f.secuencia}::bigint
    ` : [];
    const huellaEsperada = f.secuencia === "0" ? "0".repeat(64) : referencia?.huella;
    let primeraAnomalia = anomala?.secuencia ?? null;
    if (f.secuencia !== null && f.cierre !== huellaEsperada) {
      const siguiente = BigInt(cierre?.secuencia ?? 0) + 1n;
      const esperada = BigInt(f.secuencia);
      const divergencia = esperada > siguiente ? siguiente : esperada;
      if (!primeraAnomalia || divergencia < BigInt(primeraAnomalia)) primeraAnomalia = divergencia.toString();
    }
    const eventos = await tx<{secuencia: string}[]>`
      SELECT e.secuencia::text,e.tipo,e.fecha,e.datos,e.anterior,e.huella
      FROM medstock.eventos_control e
      LEFT JOIN medstock.operaciones_control o ON o.id=(e.datos->>'operacion_id')::uuid
      WHERE e.sede_id=${sede}
        AND (${f.cursor}::bigint IS NULL OR e.secuencia<${f.cursor}::bigint)
        AND (${f.desde}::date IS NULL OR (e.fecha AT TIME ZONE ${a.zona_horaria})::date>=${f.desde}::date)
        AND (${f.hasta}::date IS NULL OR (e.fecha AT TIME ZONE ${a.zona_horaria})::date<=${f.hasta}::date)
        AND (${f.actor}::text IS NULL OR coalesce(e.datos->>'actor_id',e.datos->>'trabajador_id')=${f.actor})
        AND (${f.tipo}::text IS NULL OR e.tipo=${f.tipo})
        AND (${f.documento}::text IS NULL OR ${f.documento} IN(e.datos->>'id',e.datos->>'operacion_id'))
        AND (${f.lote}::text IS NULL OR coalesce(e.datos->>'lote',o.lote)=${f.lote})
      ORDER BY e.secuencia DESC LIMIT 51
    `;
    return {sede, cierre: cierre ?? {secuencia:"0",huella:"0".repeat(64)},
      referencia: f.cierre ? {secuencia:f.secuencia,huella:f.cierre} : null,
      resultado: primeraAnomalia !== null ? "anomalia" : f.cierre ? "verificada_hasta_referencia" : "sin_referencia_independiente",
      primeraAnomalia, eventos: eventos.slice(0,50), siguiente: eventos.length > 50 ? eventos[49].secuencia : null};
  }));
}
