import { conConexion, type Conexion } from "../acceso/repositorio.ts";

export function reservarCupoAyuda(conexion: Conexion) {
  return conConexion(conexion, async sql => {
    const r = await sql`
      UPDATE medstock.cuota_ayuda
      SET dia=(statement_timestamp() AT TIME ZONE 'UTC')::date,
        iniciadas=CASE WHEN dia=(statement_timestamp() AT TIME ZONE 'UTC')::date THEN iniciadas+1 ELSE 1 END,
        siguiente=statement_timestamp()+interval '60 seconds'
      WHERE id AND siguiente<=statement_timestamp()
        AND (dia<(statement_timestamp() AT TIME ZONE 'UTC')::date OR
          (dia=(statement_timestamp() AT TIME ZONE 'UTC')::date AND iniciadas<24))
      RETURNING iniciadas
    `;
    return r.length === 1;
  });
}
