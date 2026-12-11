import type { Sql } from "postgres";
import { conConexion, type Conexion } from "../acceso/repositorio.ts";
import type { Identidad } from "../acceso/sesion.ts";
import { asignar, conflicto } from "../despachos/repositorio.ts";
import { ambito } from "../inventario/repositorio.ts";
import { bloquearProductoSede } from "../inventario/bloqueo.ts";
import type { decidirRedistribucion, redistribucion } from "./entrada.ts";

type Plan = ReturnType<typeof redistribucion>;
const responsables = ["responsable_sede"];
export async function bloquearSedes(sql: Sql, destino: string, origen: string, producto: string) {
  for (const sede of [destino,origen].sort()) await bloquearProductoSede(sql,sede,[producto]);
}

export async function evaluarOrigen(sql: Sql, destino: string, p: Pick<Plan,
  "producto"|"lote"|"origen"|"ubicacionOrigen"|"ubicacionDestino"|"unidades"|"dias">) {
  const [vigencia] = await sql<{vence:string; valido:boolean}[]>`
    SELECT medstock.vence_operativo(k.sede_id,l.producto_id,l.codigo,l.vence)::text AS vence,
      medstock.vence_operativo(k.sede_id,l.producto_id,l.codigo,l.vence)>
        (statement_timestamp() AT TIME ZONE s.zona_horaria)::date+${p.dias}::int
      AND NOT EXISTS (SELECT 1 FROM medstock.lotes_bloqueados b
        WHERE b.sede_id=k.sede_id AND b.producto_id=l.producto_id AND b.lote=l.codigo) AS valido
    FROM medstock.lotes l JOIN medstock.ubicaciones k ON k.sede_id=${destino} AND k.id=${p.ubicacionDestino} AND k.activa
    JOIN medstock.sedes s ON s.id=k.sede_id AND s.activa
    WHERE l.producto_id=${p.producto} AND l.codigo=${p.lote}
  `;
  if (!vigencia?.valido) conflicto("DESTINO_O_VENCIMIENTO_NO_ELEGIBLE");
  const [origen] = await sql<{libre:string; plazo:boolean}[]>`
    SELECT greatest(coalesce(sum(v.cantidad),0) - (SELECT coalesce(sum(remanente),0)
        FROM medstock.compromisos_vigentes r WHERE r.sede_id=s.id AND r.ubicacion_id=${p.ubicacionOrigen}
          AND r.producto_id=k.producto_id AND r.lote=k.codigo),0)::text AS libre,
      medstock.vence_operativo(s.id,k.producto_id,k.codigo,k.vence)>
        (statement_timestamp() AT TIME ZONE s.zona_horaria)::date+${p.dias}::int AS plazo
    FROM medstock.lotes k JOIN medstock.productos pr ON pr.id=k.producto_id AND pr.activo
    JOIN medstock.sedes s ON s.id=${p.origen} AND s.activa
    JOIN medstock.ubicaciones u ON u.sede_id=s.id AND u.id=${p.ubicacionOrigen} AND u.activa
    LEFT JOIN medstock.saldo_lotes v ON v.producto_id=k.producto_id AND v.lote=k.codigo
      AND v.sede_id=s.id AND v.ubicacion_id=u.id AND v.condicion='utilizable'
    WHERE k.producto_id=${p.producto} AND k.codigo=${p.lote}
    GROUP BY s.id,k.producto_id,k.codigo
  `;
  if (!origen?.plazo) conflicto("ORIGEN_O_VENCIMIENTO_NO_ELEGIBLE");
  const seleccion = await asignar(sql,p.origen,p.ubicacionOrigen,
    {lineaId:1,productoId:p.producto,pendiente:p.unidades,origen:p.ubicacionOrigen},p.unidades);
  if (seleccion.disponible!==p.unidades || seleccion.lotes.length!==1 || seleccion.lotes[0].lote!==p.lote) {
    conflicto("LOTE_NO_CUBRE_FEFO");
  }
  return {libre:origen.libre,venceOrigen:seleccion.lotes[0].vence,venceDestino:vigencia.vence};
}

async function demandaDestino(sql: Sql, sede: string, producto: string) {
  const [r] = await sql<{pendientes:string}[]>`
    SELECT coalesce(sum(greatest(q.solicitadas-coalesce(d.entregadas,0)-coalesce(a.rechazadas,0),0)),0)::text AS pendientes
    FROM medstock.solicitudes s JOIN medstock.lineas_solicitud q ON q.solicitud_id=s.id AND q.producto_id=${producto}
    LEFT JOIN LATERAL (SELECT sum(unidades) AS entregadas FROM medstock.salidas_lote WHERE solicitud_id=s.id AND linea_id=q.id) d ON true
    LEFT JOIN LATERAL (SELECT sum(rechazadas) AS rechazadas FROM medstock.lineas_autorizacion WHERE solicitud_id=s.id AND linea_id=q.id) a ON true
    WHERE s.sede_id=${sede}
  `;
  return r.pendientes;
}

export function proponerRedistribucion(conexion: Conexion, identidad: Identidad, sede: string, clave: string, p: Plan) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx=transaccion as unknown as Sql;
    if (sede===p.origen) conflicto("ORIGEN_IGUAL_A_DESTINO");
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${"redistribucion/clave/"+clave.toLowerCase()},0))`;
    await bloquearSedes(tx,sede,p.origen,p.producto);
    const [actor]=await ambito(tx,identidad,sede,responsables);
    if (!actor || !(await ambito(tx,identidad,p.origen,responsables)).length) return null;
    const [previa]=await tx<{id:string; coincide:boolean}[]>`
      SELECT id,proponente_id=${actor.actor} AND datos_corte->'entrada'=${tx.json(p)} AS coincide
      FROM medstock.propuestas_redistribucion WHERE sede_destino=${sede} AND clave=${clave}::uuid
    `;
    if (previa) {
      if (!previa.coincide) conflicto("CLAVE_REUTILIZADA");
      return {id:previa.id,repetida:true};
    }
    const origen=await evaluarOrigen(tx,sede,p);
    const pendientes=await demandaDestino(tx,sede,p.producto);
    if (BigInt(pendientes)<BigInt(p.unidades)) conflicto("DEMANDA_INSUFICIENTE");
    const [corte]=await tx<{instante:string}[]>`SELECT statement_timestamp()::text AS instante`;
    const [r]=await tx<{id:string}[]>`
      INSERT INTO medstock.propuestas_redistribucion(sede_destino,ubicacion_destino,sede_origen,ubicacion_origen,producto_id,
        lote,unidades,capacidad,dias_transporte,conservacion,fundamento,datos_corte,proponente_id,clave)
      VALUES(${sede},${p.ubicacionDestino},${p.origen},${p.ubicacionOrigen},${p.producto},${p.lote},${p.unidades},${p.capacidad},
        ${p.dias},${p.conservacion},${p.fundamento},${tx.json({entrada:p,pendientes,...origen,...corte})},${actor.actor},${clave}::uuid)
      RETURNING id
    `;
    return {id:r.id,repetida:false};
  }));
}

export function leerRedistribuciones(conexion: Conexion, identidad: Identidad, sede: string, producto: string) {
  return conConexion(conexion, async sql => {
    if (!(await ambito(sql,identidad,sede,responsables)).length) return null;
    const items=await sql`
      SELECT p.id,p.sede_origen,p.ubicacion_origen,p.ubicacion_destino,p.lote,p.unidades,p.capacidad,p.dias_transporte,p.conservacion,
        p.fundamento,p.registrada_en,p.datos_corte-'entrada' AS corte,d.motivo AS decision,d.actor_id AS decisor,d.traslado_id
      FROM medstock.propuestas_redistribucion p LEFT JOIN medstock.decisiones_redistribucion d ON d.propuesta_id=p.id
      WHERE p.sede_destino=${sede} AND p.producto_id=${producto} AND EXISTS (
        SELECT 1 FROM medstock.identidades i JOIN medstock.trabajadores t ON t.id=i.trabajador_id AND t.activo
        JOIN medstock.asignaciones_sede a ON a.trabajador_id=t.id AND a.activa AND a.rol='responsable_sede'
        JOIN medstock.sedes s ON s.id=a.sede_id AND s.activa
        WHERE i.activa AND i.emisor=${identidad.emisor} AND i.sujeto=${identidad.sujeto}::uuid AND s.id=p.sede_origen
      )
      ORDER BY p.registrada_en DESC,p.id LIMIT 50
    `;
    return {items};
  });
}

export function revisarRedistribucion(conexion: Conexion, identidad: Identidad, sede: string, id: string,
  d: ReturnType<typeof decidirRedistribucion>) {
  return conConexion(conexion,sql=>sql.begin(async transaccion=>{
    const tx=transaccion as unknown as Sql;
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${"redistribucion/"+id.toLowerCase()},0))`;
    const [p]=await tx<Plan[]>`
      SELECT sede_origen AS origen,ubicacion_origen AS "ubicacionOrigen",ubicacion_destino AS "ubicacionDestino",
        producto_id AS producto,lote,unidades,capacidad,dias_transporte AS dias,conservacion,fundamento
      FROM medstock.propuestas_redistribucion WHERE id=${id}::uuid AND sede_destino=${sede}
    `;
    if (!p) return null;
    if(d.decision==="aceptar") await bloquearSedes(tx,sede,p.origen,p.producto);
    const [actor]=await ambito(tx,identidad,sede,responsables);
    if(!actor || !(await ambito(tx,identidad,p.origen,responsables)).length) return null;
    const [previa]=await tx<{actor_id:string; traslado_id:string|null; motivo:string}[]>`
      SELECT actor_id,traslado_id,motivo FROM medstock.decisiones_redistribucion WHERE propuesta_id=${id}::uuid
    `;
    if (previa) {
      if ((d.decision==="aceptar")!==Boolean(previa.traslado_id) || previa.actor_id!==actor.actor || previa.motivo!==d.motivo) {
        conflicto("DECISION_YA_REGISTRADA");
      }
      return {id,trasladoId:previa.traslado_id,repetida:true};
    }
    let trasladoId=null;
    if (d.decision==="aceptar") {
      await evaluarOrigen(tx,sede,p);
      if (BigInt(await demandaDestino(tx,sede,p.producto))<BigInt(p.unidades)) conflicto("DEMANDA_INSUFICIENTE");
      const contenido={sedeOrigen:p.origen,origen:p.ubicacionOrigen,destino:p.ubicacionDestino,
        lineas:[{productoId:p.producto,unidades:p.unidades}],propuestaRedistribucionId:id};
      const [traslado]=await tx<{id:string}[]>`
        INSERT INTO medstock.traslados(sede_origen,ubicacion_origen,sede_destino,ubicacion_destino,solicitante_id,clave,contenido)
        VALUES(${p.origen},${p.ubicacionOrigen},${sede},${p.ubicacionDestino},${actor.actor},gen_random_uuid(),${tx.json(contenido)}) RETURNING id
      `;
      trasladoId=traslado.id;
      await tx`INSERT INTO medstock.lineas_traslado(traslado_id,producto_id,unidades)
        VALUES(${trasladoId}::uuid,${p.producto},${p.unidades})`;
    }
    await tx`INSERT INTO medstock.decisiones_redistribucion(propuesta_id,actor_id,motivo,traslado_id)
      VALUES(${id}::uuid,${actor.actor},${d.motivo},${trasladoId}::uuid)`;
    return {id,trasladoId,repetida:false};
  }));
}
