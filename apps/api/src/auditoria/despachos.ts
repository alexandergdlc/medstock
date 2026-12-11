import { conConexion, type Conexion } from "../acceso/repositorio.ts";
import type { Identidad } from "../acceso/sesion.ts";

export function leerAuditoriaDespacho(conexion: Conexion, identidad: Identidad, sede: string, despacho: string) {
  return conConexion(conexion, async sql => {
    const [evento] = await sql`
      SELECT 'DESPACHO_CONFIRMADO' AS tipo, d.id AS "despachoId", d.id AS "numeroConstancia",
        d.solicitud_id AS "solicitudId", d.sede_id AS "sedeId", d.ubicacion_id AS "ubicacionOrigenId",
        d.actor_id AS "actorId", d.confirmado_en AS "confirmadoEn",
        CASE WHEN d.contenido->>'consentimientoParcialId' IS NULL THEN 'ENTREGA_COMPLETA'
             ELSE 'ENTREGA_PARCIAL_ACEPTADA' END AS motivo,
        (SELECT coalesce(json_agg(json_build_object(
          'lineaId', x.linea_id, 'productoId', x.producto_id, 'lote', x.lote,
          'vence', coalesce((SELECT k->>'vence' FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(d.constancia->'lineas')='array' THEN d.constancia->'lineas' ELSE '[]'::jsonb END
          ) c CROSS JOIN LATERAL jsonb_array_elements(c->'lotes') k
            WHERE c->>'lineaId'=x.linea_id::text AND k->>'lote'=x.lote LIMIT 1),
            to_char(l.vence,'YYYY-MM-DD')), 'unidades', x.unidades
        ) ORDER BY x.linea_id, l.vence, x.lote), '[]'::json)
        FROM medstock.salidas_lote x
        JOIN medstock.lotes l ON l.producto_id = x.producto_id AND l.codigo = x.lote
        WHERE x.despacho_id = d.id) AS lotes
      FROM medstock.despachos d
      JOIN medstock.sedes sd ON sd.id = d.sede_id AND sd.activa
      WHERE d.id = ${despacho}::uuid AND d.sede_id = ${sede}
        AND EXISTS (
          SELECT 1 FROM medstock.identidades i
          JOIN medstock.trabajadores t ON t.id = i.trabajador_id AND t.activo
          JOIN medstock.asignaciones_sede a ON a.trabajador_id = t.id AND a.activa
          WHERE i.emisor = ${identidad.emisor} AND i.sujeto = ${identidad.sujeto}::uuid AND i.activa
            AND a.sede_id = d.sede_id AND a.rol IN ('auditor', 'farmacia')
        )
    `;
    return evento ?? null;
  });
}
