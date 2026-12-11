import type { Sql } from "postgres";
import { conConexion, type Conexion } from "../acceso/repositorio.ts";
import type { Identidad } from "../acceso/sesion.ts";
import { conflicto } from "../despachos/repositorio.ts";
import { ambito } from "../inventario/repositorio.ts";
import { bloquearProductoSede } from "../inventario/bloqueo.ts";
import type { filtrosInforme, interpretacion, politica } from "./entrada.ts";

const lectura = ["farmacia","almacenero","responsable_sede","responsable_farmaceutico","auditor"];

export function informe(conexion: Conexion, identidad: Identidad, f: ReturnType<typeof filtrosInforme>) {
  return conConexion(conexion, sql => sql.begin("isolation level repeatable read read only", async transaccion => {
    const tx = transaccion as unknown as Sql;
    for (const sede of f.sedes) if (!(await ambito(tx,identidad,sede,lectura)).length) return null;
    const [corte] = await tx<{fecha: string}[]>`SELECT transaction_timestamp()::text AS fecha`;
    const politicas = await tx`
      SELECT s.id AS sede,s.zona_horaria AS zona,(${corte.fecha}::timestamptz AT TIME ZONE s.zona_horaria)::date::text AS dia,
        coalesce(p.version,0) AS version,p.minimo,coalesce(p.alerta_mayor,90) AS mayor,coalesce(p.alerta_media,60) AS media,
        coalesce(p.alerta_menor,30) AS menor,coalesce(p.ventana,30) AS ventana,coalesce(p.cobertura_baja,7) AS baja,
        coalesce(p.cobertura_alta,60) AS alta,coalesce(p.regla_mes,'pendiente') AS regla,p.vigente_desde,p.actor_id,p.evidencia
      FROM medstock.sedes s LEFT JOIN LATERAL (
        SELECT * FROM medstock.politicas_planeamiento p WHERE p.sede_id=s.id AND p.producto_id=${f.producto}
        ORDER BY p.version DESC LIMIT 1
      ) p ON true WHERE s.id IN ${tx(f.sedes)} ORDER BY s.id
    `;
    const lotes = await tx`
      SELECT v.sede_id AS sede,v.ubicacion_id AS ubicacion,v.lote,v.condicion,v.cantidad::text,
        coalesce(k.vence_rotulo,to_char(k.vence,'YYYY-MM-DD')) AS rotulo,
        CASE WHEN k.vence_rotulo IS NULL THEN 'dia' ELSE 'mes' END AS precision,
        f.vence::text AS vence,(f.vence-f.hoy) AS dias, b.accion AS bloqueo,
        v.primera_recepcion::text AS primer_ingreso,
        COALESCE(c.comprometido,0)::text AS comprometido,
        CASE WHEN v.condicion='utilizable' AND p.activo AND u.activa AND f.vence>f.hoy AND b.accion IS NULL
          THEN greatest(v.cantidad-c.comprometido,0)::text ELSE '0' END AS libre
      FROM medstock.saldo_lotes v JOIN medstock.sedes s ON s.id=v.sede_id
      JOIN medstock.ubicaciones u ON u.sede_id=v.sede_id AND u.id=v.ubicacion_id
      JOIN medstock.lotes k ON k.producto_id=v.producto_id AND k.codigo=v.lote
      JOIN medstock.productos p ON p.id=v.producto_id
      LEFT JOIN medstock.lotes_bloqueados b ON b.sede_id=v.sede_id AND b.producto_id=v.producto_id AND b.lote=v.lote
      CROSS JOIN LATERAL (SELECT medstock.vence_operativo(v.sede_id,k.producto_id,k.codigo,k.vence) AS vence,
        (${corte.fecha}::timestamptz AT TIME ZONE s.zona_horaria)::date AS hoy) f
      CROSS JOIN LATERAL (SELECT coalesce(sum(r.remanente),0) AS comprometido FROM medstock.compromisos_vigentes r
        WHERE r.sede_id=v.sede_id AND r.ubicacion_id=v.ubicacion_id AND r.producto_id=v.producto_id AND r.lote=v.lote
          AND v.condicion='utilizable') c
      WHERE v.sede_id IN ${tx(f.sedes)} AND v.producto_id=${f.producto} AND v.cantidad>0
        AND (${f.ubicacion}::text IS NULL OR v.ubicacion_id=${f.ubicacion})
      ORDER BY v.sede_id,v.ubicacion_id,v.lote,v.condicion
    `;
    const transito = await tx`
      SELECT t.id,CASE WHEN t.sede_origen IN ${tx(f.sedes)} THEN t.sede_origen END AS origen,
        CASE WHEN t.sede_destino IN ${tx(f.sedes)} THEN t.sede_destino END AS destino,x.lote,x.en_transito AS unidades
      FROM medstock.transito_traslados x JOIN medstock.traslados t ON t.id=x.traslado_id
      WHERE x.producto_id=${f.producto} AND x.en_transito>0
        AND ((t.sede_origen IN ${tx(f.sedes)} AND (${f.ubicacion}::text IS NULL OR t.ubicacion_origen=${f.ubicacion}))
          OR (t.sede_destino IN ${tx(f.sedes)} AND (${f.ubicacion}::text IS NULL OR t.ubicacion_destino=${f.ubicacion})))
      ORDER BY t.id,x.lote
    `;
    const actividad = await tx`
      WITH ambitos AS (
        SELECT u.sede_id,u.id AS ubicacion,s.zona_horaria,(${corte.fecha}::timestamptz AT TIME ZONE s.zona_horaria)::date AS dia,
          coalesce(p.ventana,30) AS ventana
        FROM medstock.ubicaciones u JOIN medstock.sedes s ON s.id=u.sede_id
        LEFT JOIN LATERAL (SELECT ventana FROM medstock.politicas_planeamiento p WHERE p.sede_id=s.id
          AND p.producto_id=${f.producto} ORDER BY version DESC LIMIT 1) p ON true
        WHERE u.sede_id IN ${tx(f.sedes)} AND (${f.ubicacion}::text IS NULL OR u.id=${f.ubicacion})
      ), consumo AS (
        SELECT a.sede_id,a.ubicacion,
          coalesce(sum(-m.unidades) FILTER (WHERE m.tipo='salida_final' AND m.fecha>=((a.dia-a.ventana)::timestamp AT TIME ZONE a.zona_horaria)
            AND m.fecha<(a.dia::timestamp AT TIME ZONE a.zona_horaria)),0) AS salidas,
          min(m.fecha) FILTER (WHERE m.tipo IN ('recepcion','salida_final','recepcion_traslado')) AS observado_desde
        FROM ambitos a LEFT JOIN medstock.movimientos_planeamiento m ON m.sede_id=a.sede_id AND m.ubicacion_id=a.ubicacion
          AND m.producto_id=${f.producto} GROUP BY a.sede_id,a.ubicacion
      ), demanda AS (
        SELECT a.sede_id,a.ubicacion,
          coalesce(sum(l.autorizadas),0) AS autorizadas
        FROM ambitos a JOIN medstock.autorizaciones d ON d.sede_id=a.sede_id AND d.ubicacion_origen_id=a.ubicacion
          AND d.creada_en>=((a.dia-a.ventana)::timestamp AT TIME ZONE a.zona_horaria)
          AND d.creada_en<(a.dia::timestamp AT TIME ZONE a.zona_horaria)
        JOIN medstock.lineas_autorizacion l ON l.autorizacion_id=d.id
        JOIN medstock.lineas_solicitud q ON q.solicitud_id=l.solicitud_id AND q.id=l.linea_id AND q.producto_id=${f.producto}
        GROUP BY a.sede_id,a.ubicacion
      )
      SELECT a.sede_id AS sede,a.ubicacion,c.salidas::text,
        coalesce(d.autorizadas,0)::text AS autorizadas,
        coalesce(c.observado_desde<=((a.dia-a.ventana)::timestamp AT TIME ZONE a.zona_horaria),false) AS historial
      FROM ambitos a JOIN consumo c USING(sede_id,ubicacion) LEFT JOIN demanda d USING(sede_id,ubicacion)
      ORDER BY a.sede_id,a.ubicacion
    `;
    const demanda = await tx`
      SELECT s.id AS sede,coalesce(sum(q.solicitadas),0)::text AS solicitadas,
        coalesce(sum(greatest(q.solicitadas - coalesce(x.entregadas,0) - coalesce(z.rechazadas,0),0)),0)::text AS pendientes
      FROM medstock.sedes s LEFT JOIN LATERAL (
        SELECT ventana FROM medstock.politicas_planeamiento p WHERE p.sede_id=s.id AND p.producto_id=${f.producto}
        ORDER BY version DESC LIMIT 1
      ) p ON true
      JOIN medstock.solicitudes r ON r.sede_id=s.id
        AND r.creada_en>=(((${corte.fecha}::timestamptz AT TIME ZONE s.zona_horaria)::date-coalesce(p.ventana,30))::timestamp AT TIME ZONE s.zona_horaria)
        AND r.creada_en<(((${corte.fecha}::timestamptz AT TIME ZONE s.zona_horaria)::date)::timestamp AT TIME ZONE s.zona_horaria)
      JOIN medstock.lineas_solicitud q ON q.solicitud_id=r.id AND q.producto_id=${f.producto}
      LEFT JOIN LATERAL (SELECT sum(unidades) AS entregadas FROM medstock.salidas_lote WHERE solicitud_id=r.id AND linea_id=q.id) x ON true
      LEFT JOIN LATERAL (SELECT sum(rechazadas) AS rechazadas FROM medstock.lineas_autorizacion WHERE solicitud_id=r.id AND linea_id=q.id) z ON true
      WHERE s.id IN ${tx(f.sedes)} GROUP BY s.id ORDER BY s.id
    `;
    const movimientos = await tx`
      SELECT m.tipo,m.documento,m.sede_id AS sede,m.ubicacion_id AS ubicacion,m.lote,m.condicion,
        m.unidades::text,m.fecha::text,m.motivo
      FROM medstock.movimientos_planeamiento m JOIN medstock.sedes s ON s.id=m.sede_id
      LEFT JOIN LATERAL (SELECT ventana FROM medstock.politicas_planeamiento p WHERE p.sede_id=s.id
        AND p.producto_id=${f.producto} ORDER BY version DESC LIMIT 1) p ON true
      WHERE m.sede_id IN ${tx(f.sedes)} AND m.producto_id=${f.producto}
        AND (${f.ubicacion}::text IS NULL OR m.ubicacion_id=${f.ubicacion})
        AND m.fecha>=(((${corte.fecha}::timestamptz AT TIME ZONE s.zona_horaria)::date-coalesce(p.ventana,30))::timestamp AT TIME ZONE s.zona_horaria)
        AND m.fecha<=${corte.fecha}::timestamptz
      ORDER BY m.fecha DESC,m.documento,m.lote,m.condicion LIMIT 501
    `;
    const bajas = await tx`
      SELECT o.sede_id AS sede,o.ubicacion_id AS ubicacion,o.motivo,sum(-o.diferencia)::text AS unidades
      FROM medstock.operaciones_control o JOIN medstock.ejecuciones_control e ON e.operacion_id=o.id
      JOIN medstock.sedes s ON s.id=o.sede_id
      LEFT JOIN LATERAL (SELECT ventana FROM medstock.politicas_planeamiento p WHERE p.sede_id=s.id
        AND p.producto_id=${f.producto} ORDER BY version DESC LIMIT 1) p ON true
      WHERE o.tipo='baja' AND o.sede_id IN ${tx(f.sedes)} AND o.producto_id=${f.producto}
        AND (${f.ubicacion}::text IS NULL OR o.ubicacion_id=${f.ubicacion})
        AND e.ejecutada_en>=(((${corte.fecha}::timestamptz AT TIME ZONE s.zona_horaria)::date-coalesce(p.ventana,30))::timestamp AT TIME ZONE s.zona_horaria)
      GROUP BY o.sede_id,o.ubicacion_id,o.motivo ORDER BY o.sede_id,o.ubicacion_id,o.motivo
    `;
    return {corte:corte.fecha,filtros:f,politicas,lotes,transito,actividad,demanda,bajas,movimientos:movimientos.slice(0,500),movimientosLimitados:movimientos.length>500};
  }));
}

export function publicarPolitica(conexion: Conexion, identidad: Identidad, sede: string, clave: string, d: ReturnType<typeof politica>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx=transaccion as unknown as Sql;
    await bloquearProductoSede(tx,sede,[d.producto]);
    const [a]=await ambito(tx,identidad,sede,["responsable_farmaceutico"]);
    if (!a) return null;
    const [existe]=await tx`SELECT 1 FROM medstock.productos WHERE id=${d.producto} AND activo`;
    if (!existe) conflicto("PRODUCTO_NO_DISPONIBLE");
    const [previa]=await tx<{version:number; coincide:boolean}[]>`
      SELECT version,actor_id=${a.actor} AND producto_id=${d.producto} AND minimo IS NOT DISTINCT FROM ${d.minimo}
        AND alerta_mayor=${d.mayor} AND alerta_media=${d.media} AND alerta_menor=${d.menor}
        AND ventana=${d.ventana} AND cobertura_baja=${d.baja} AND cobertura_alta=${d.alta}
        AND regla_mes=${d.regla} AND evidencia=${d.evidencia} AS coincide
      FROM medstock.politicas_planeamiento WHERE sede_id=${sede} AND clave=${clave}::uuid
    `;
    if (previa) {
      if (!previa.coincide) conflicto("CLAVE_REUTILIZADA");
      return {version:previa.version,repetida:true};
    }
    const [n]=await tx<{version:number}[]>`
      INSERT INTO medstock.politicas_planeamiento(sede_id,producto_id,version,minimo,alerta_mayor,alerta_media,alerta_menor,
        ventana,cobertura_baja,cobertura_alta,regla_mes,zona,actor_id,evidencia,clave)
      SELECT ${sede},${d.producto},coalesce(max(version),0)+1,${d.minimo},${d.mayor},${d.media},${d.menor},${d.ventana},
        ${d.baja},${d.alta},${d.regla},${a.zona_horaria},${a.actor},${d.evidencia},${clave}::uuid
      FROM medstock.politicas_planeamiento WHERE sede_id=${sede} AND producto_id=${d.producto}
      RETURNING version
    `;
    return {version:n.version,repetida:false};
  }));
}

export function revisarLote(conexion: Conexion, identidad: Identidad, sede: string, d: ReturnType<typeof interpretacion>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx=transaccion as unknown as Sql;
    await bloquearProductoSede(tx,sede,[d.producto]);
    const [a]=await ambito(tx,identidad,sede,["responsable_farmaceutico"]);
    if (!a) return null;
    const [previa]=await tx<{vence:string; coincide:boolean}[]>`
      SELECT vence::text,actor_id=${a.actor} AND evidencia=${d.evidencia} AS coincide FROM medstock.interpretaciones_lote
      WHERE sede_id=${sede} AND producto_id=${d.producto} AND lote=${d.lote} AND version=${d.version}
    `;
    if (previa) {
      if (!previa.coincide) conflicto("LOTE_YA_INTERPRETADO_EN_ESTA_VERSION");
      return {vence:previa.vence,repetida:true};
    }
    const [n]=await tx<{vence:string}[]>`
      WITH p AS (SELECT version,regla_mes FROM medstock.politicas_planeamiento
        WHERE sede_id=${sede} AND producto_id=${d.producto} ORDER BY version DESC LIMIT 1)
      INSERT INTO medstock.interpretaciones_lote(sede_id,producto_id,lote,version,vence,actor_id,evidencia)
      SELECT ${sede},k.producto_id,k.codigo,p.version,
        CASE p.regla_mes WHEN 'inicio' THEN m.dia ELSE (m.dia+interval '1 month - 1 day')::date END,
        ${a.actor},${d.evidencia}
      FROM p CROSS JOIN medstock.lotes k
      CROSS JOIN LATERAL (SELECT to_date(k.vence_rotulo||'/01','MM/YYYY/DD') AS dia) m
      WHERE p.version=${d.version} AND p.regla_mes<>'pendiente' AND k.producto_id=${d.producto} AND k.codigo=${d.lote}
        AND k.vence_rotulo IS NOT NULL AND EXISTS (SELECT 1 FROM medstock.saldo_lotes s
          WHERE s.sede_id=${sede} AND s.producto_id=k.producto_id AND s.lote=k.codigo AND s.cantidad>0)
      RETURNING vence::text
    `;
    if (!n) conflicto("INTERPRETACION_NO_APLICABLE");
    return {vence:n.vence,repetida:false};
  }));
}
