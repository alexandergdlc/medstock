import postgres from "postgres";

import type { Identidad } from "./sesion.ts";

export type Acceso = { actorId: string; asignaciones: { sedeId: string; rol: string }[] };
export type Ubicacion = { id: string; nombre: string };

export type ConexionHyperdrive = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
};

export type Conexion = string | ConexionHyperdrive | undefined;

export async function conConexion<T>(
  conexion: Conexion,
  consulta: (sql: ReturnType<typeof postgres>) => Promise<T>,
): Promise<T> {
  if (!conexion) throw new Error("Conexión sin configurar");
  const opciones = { max: 1, connect_timeout: 5, fetch_types: false };
  const sql = typeof conexion === "string"
    ? postgres(conexion, opciones)
    : postgres({
      ...opciones,
      host: conexion.host,
      port: conexion.port,
      user: conexion.user,
      password: conexion.password,
      database: conexion.database,
    });
  try {
    return await consulta(sql);
  } finally {
    await sql.end({ timeout: 1 });
  }
}

export function leerAcceso(conexion: Conexion, identidad: Identidad) {
  return conConexion(conexion, async (sql): Promise<Acceso | null> => {
    const [acceso] = await sql<Acceso[]>`
      SELECT t.id AS "actorId",
        COALESCE((
          SELECT json_agg(json_build_object('sedeId', a.sede_id, 'rol', a.rol)
                          ORDER BY a.sede_id, a.rol)
          FROM medstock.asignaciones_sede AS a
          JOIN medstock.sedes AS s ON s.id = a.sede_id AND s.activa
          WHERE a.trabajador_id = t.id AND a.activa
        ), '[]'::json) AS asignaciones
      FROM medstock.identidades AS i
      JOIN medstock.trabajadores AS t ON t.id = i.trabajador_id AND t.activo
      WHERE i.emisor = ${identidad.emisor} AND i.sujeto = ${identidad.sujeto}::uuid
        AND i.activa
    `;
    return acceso ?? null;
  });
}

// Alcance del listado de ubicaciones. Otras operaciones deben evaluar su permiso propio.
const rolesDeUbicaciones = [
  "administrador", "responsable_sede", "almacenero",
  "farmacia", "responsable_farmaceutico", "auditor",
];

export function leerUbicaciones(
  conexion: Conexion, identidad: Identidad, sede: string,
) {
  return conConexion(conexion, async (sql): Promise<Ubicacion[] | null> => {
    const [resultado] = await sql<{ ubicaciones: Ubicacion[] }[]>`
      SELECT COALESCE((
        SELECT json_agg(json_build_object('id', u.id, 'nombre', u.nombre) ORDER BY u.id)
        FROM medstock.ubicaciones AS u
        WHERE u.sede_id = s.id AND u.activa
      ), '[]'::json) AS ubicaciones
      FROM medstock.sedes AS s
      WHERE s.id = ${sede} AND s.activa AND EXISTS (
        SELECT 1
        FROM medstock.identidades AS i
        JOIN medstock.trabajadores AS t ON t.id = i.trabajador_id AND t.activo
        JOIN medstock.asignaciones_sede AS a ON a.trabajador_id = t.id
        WHERE i.emisor = ${identidad.emisor} AND i.sujeto = ${identidad.sujeto}::uuid
          AND i.activa AND a.activa AND a.sede_id = s.id
          AND a.rol IN ${sql(rolesDeUbicaciones)}
      )
    `;
    return resultado?.ubicaciones ?? null;
  });
}
