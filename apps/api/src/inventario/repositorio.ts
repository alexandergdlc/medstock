import { bloquearStock } from "./bloqueo.ts";
import type { Sql } from "postgres";
import { conConexion, type Conexion } from "../acceso/repositorio.ts";
import type { Identidad } from "../acceso/sesion.ts";
import { ErrorInventario, type producto, type recepcion } from "./entrada.ts";

const rolesCatalogo = ["gestor_catalogo", "responsable_sede", "almacenero", "solicitante", "farmacia", "responsable_farmaceutico", "auditor"];
const rolesExistencias = ["responsable_sede", "almacenero", "solicitante", "farmacia", "responsable_farmaceutico", "auditor"];

export function ambito(sql: Sql, identidad: Identidad, sede: string, roles: string[]) {
  return sql<{ actor: string; zona_horaria: string }[]>`
    SELECT t.id AS actor, s.zona_horaria
    FROM medstock.identidades i
    JOIN medstock.trabajadores t ON t.id = i.trabajador_id AND t.activo
    JOIN medstock.sedes s ON s.id = ${sede} AND s.activa
    WHERE i.emisor = ${identidad.emisor} AND i.sujeto = ${identidad.sujeto}::uuid AND i.activa
      AND EXISTS (SELECT 1 FROM medstock.asignaciones_sede a WHERE a.trabajador_id = t.id
        AND a.sede_id = s.id AND a.activa AND a.rol IN ${sql(roles)})
  `;
}

type Fila = { cursor: string };
function pagina<T extends Fila>(filas: T[]) {
  const items = filas.slice(0, 50);
  return { items, siguiente: filas.length > 50 ? items[49].cursor : null };
}

export function listarCatalogo(conexion: Conexion, identidad: Identidad, sede: string, cursor: string) {
  return conConexion(conexion, async (sql) => {
    const [resultado] = await sql<{ filas: (Fila & { id: string })[] }[]>`
      WITH autorizacion AS (${ambito(sql, identidad, sede, rolesCatalogo)}), pagina AS (
        SELECT p.id AS cursor, p.id, p.tipo, p.descripcion, p.unidad_base AS "unidadBase", p.fabricante,
          (SELECT COALESCE(json_agg(json_build_object('id', pr.id, 'factor', pr.factor) ORDER BY pr.id), '[]'::json)
           FROM medstock.presentaciones pr WHERE pr.producto_id = p.id) AS presentaciones
        FROM medstock.productos p WHERE p.activo AND p.id > ${cursor} ORDER BY p.id LIMIT 51
      )
      SELECT (SELECT COALESCE(json_agg(pagina ORDER BY cursor), '[]'::json) FROM pagina) AS filas FROM autorizacion
    `;
    return resultado ? pagina(resultado.filas) : null;
  });
}

export function registrarProducto(conexion: Conexion, identidad: Identidad, sede: string, p: ReturnType<typeof producto>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    // postgres.js entrega un tag SQL transaccional; TransactionSql pierde sus firmas al aplicar Omit.
    const tx = transaccion as unknown as Sql;
    if (!(await ambito(tx, identidad, sede, ["gestor_catalogo"])).length) return null;
    const [insertado] = await tx<{ id: string }[]>`
      INSERT INTO medstock.productos (id, tipo, descripcion, unidad_base, fabricante)
      VALUES (${p.id}, ${p.tipo}, ${p.descripcion}, ${p.unidadBase}, ${p.fabricante})
      ON CONFLICT (id) DO NOTHING RETURNING id
    `;
    if (!insertado) throw new ErrorInventario("PRODUCTO_EXISTENTE", 409);
    await tx`INSERT INTO medstock.presentaciones (producto_id, id, factor) VALUES (${p.id}, ${p.presentacion.id}, ${p.presentacion.factor})`;
    return p;
  }));
}

export function confirmarRecepcion(conexion: Conexion, identidad: Identidad, sede: string, clave: string, r: ReturnType<typeof recepcion>) {
  return conConexion(conexion, sql => sql.begin(async transaccion => {
    const tx = transaccion as unknown as Sql;
    const [permiso] = await ambito(tx, identidad, sede, ["almacenero", "farmacia"]);
    if (!permiso) return null;
    const contenido = tx.json(r);
    const [anterior] = await tx<{ id: string; coincide: boolean }[]>`
      SELECT id, contenido = ${contenido} AS coincide FROM medstock.recepciones
      WHERE sede_id = ${sede} AND trabajador_id = ${permiso.actor} AND clave = ${clave}::uuid
    `;
    if (anterior) return resultadoPrevio(anterior);
    const [ubicacion] = await tx`SELECT id FROM medstock.ubicaciones WHERE sede_id = ${sede} AND id = ${r.ubicacionId} AND activa`;
    if (!ubicacion) throw new ErrorInventario("UBICACION_INVALIDA");
    const [nueva] = await tx<{ id: string }[]>`
      INSERT INTO medstock.recepciones (sede_id, ubicacion_id, trabajador_id, clave, contenido, procedencia, documento)
      VALUES (${sede}, ${r.ubicacionId}, ${permiso.actor}, ${clave}::uuid, ${contenido}, ${r.procedencia}, ${r.documento})
      ON CONFLICT (sede_id, trabajador_id, clave) DO NOTHING RETURNING id
    `;
    if (!nueva) {
      const [concurrente] = await tx<{ id: string; coincide: boolean }[]>`
        SELECT id, contenido = ${contenido} AS coincide FROM medstock.recepciones
        WHERE sede_id = ${sede} AND trabajador_id = ${permiso.actor} AND clave = ${clave}::uuid
      `;
      return resultadoPrevio(concurrente);
    }
    await bloquearStock(tx, sede, r.ubicacionId, r.lineas.map(linea => linea.productoId));
    const ordenadas = r.lineas.map((linea, indice) => ({ linea, numero: indice + 1 }))
      .sort((a, b) => a.linea.productoId.localeCompare(b.linea.productoId) || a.linea.lote.localeCompare(b.linea.lote));
    for (const { linea: l, numero } of ordenadas) {
      const [presentacion] = await tx<{ factor: number }[]>`
        SELECT pr.factor FROM medstock.presentaciones pr JOIN medstock.productos p ON p.id = pr.producto_id AND p.activo
        WHERE pr.producto_id = ${l.productoId} AND pr.id = ${l.presentacionId}
      `;
      if (!presentacion) throw new ErrorInventario("PRESENTACION_NO_DISPONIBLE");
      const mes = l.vence.includes("/");
      await tx`INSERT INTO medstock.lotes (producto_id, codigo, vence, vence_rotulo)
        VALUES (${l.productoId}, ${l.lote}, ${mes ? null : l.vence}::date, ${mes ? l.vence : null}) ON CONFLICT DO NOTHING`;
      const [lote] = await tx<{ coincide: boolean }[]>`
        SELECT coalesce(vence_rotulo,to_char(vence,'YYYY-MM-DD')) = ${l.vence} AS coincide FROM medstock.lotes WHERE producto_id = ${l.productoId} AND codigo = ${l.lote}
      `;
      if (!lote?.coincide) throw new ErrorInventario("VENCIMIENTO_CONTRADICTORIO", 409);
      await tx`INSERT INTO medstock.lineas_recepcion
        (recepcion_id, numero, producto_id, lote, presentacion_id, cantidad_presentaciones, factor_aplicado, condicion)
        VALUES (${nueva.id}, ${numero}, ${l.productoId}, ${l.lote}, ${l.presentacionId}, ${l.cantidad}, ${presentacion.factor}, ${l.condicion})`;
    }
    return { id: nueva.id, repetida: false };
  }));
}

function resultadoPrevio(anterior: { id: string; coincide: boolean }) {
  if (!anterior.coincide) throw new ErrorInventario("CLAVE_REUTILIZADA", 409);
  return { id: anterior.id, repetida: true };
}

export function consultarExistencias(conexion: Conexion, identidad: Identidad, sede: string, cursor: string) {
  return conConexion(conexion, async (sql) => {
    const [resultado] = await sql<{ filas: Fila[] }[]>`
      WITH autorizacion AS (${ambito(sql, identidad, sede, rolesExistencias)}), pagina_lotes AS (
        SELECT l.*, a.zona_horaria, clave.cursor
        FROM autorizacion a CROSS JOIN medstock.saldo_lotes l
        CROSS JOIN LATERAL (
          SELECT jsonb_build_array(l.ubicacion_id, l.producto_id, l.lote, l.condicion)::text AS cursor
        ) clave
        WHERE l.sede_id = ${sede} AND l.cantidad > 0 AND clave.cursor > ${cursor}
        ORDER BY clave.cursor LIMIT 51
      ), pagina AS (
        SELECT l.cursor,
          l.ubicacion_id AS "ubicacionId", l.producto_id AS "productoId", p.descripcion, l.lote,
          coalesce(to_char(medstock.vence_operativo(l.sede_id,k.producto_id,k.codigo,k.vence),'YYYY-MM-DD'),k.vence_rotulo) AS vence, l.condicion, l.cantidad::text AS cantidad,
          CASE WHEN p.activo AND u.activa AND l.condicion = 'utilizable'
                 AND medstock.vence_operativo(l.sede_id,k.producto_id,k.codigo,k.vence) > (statement_timestamp() AT TIME ZONE l.zona_horaria)::date
                 AND NOT EXISTS (SELECT 1 FROM medstock.lotes_bloqueados b WHERE b.sede_id=l.sede_id AND b.producto_id=l.producto_id AND b.lote=l.lote)
               THEN l.cantidad::text ELSE '0' END AS elegible,
          CASE WHEN l.condicion = 'utilizable' THEN c.total::text ELSE '0' END AS comprometido,
          CASE WHEN p.activo AND u.activa AND l.condicion = 'utilizable'
                 AND medstock.vence_operativo(l.sede_id,k.producto_id,k.codigo,k.vence) > (statement_timestamp() AT TIME ZONE l.zona_horaria)::date
                 AND NOT EXISTS (SELECT 1 FROM medstock.lotes_bloqueados b WHERE b.sede_id=l.sede_id AND b.producto_id=l.producto_id AND b.lote=l.lote)
               THEN greatest(l.cantidad - c.total, 0)::text ELSE '0' END AS disponible
        FROM pagina_lotes l
        JOIN medstock.lotes k ON k.producto_id = l.producto_id AND k.codigo = l.lote
        JOIN medstock.productos p ON p.id = l.producto_id
        JOIN medstock.ubicaciones u ON u.sede_id = l.sede_id AND u.id = l.ubicacion_id
        CROSS JOIN LATERAL (
          SELECT coalesce(sum(v.remanente),0) AS total FROM medstock.compromisos_vigentes v
          WHERE v.sede_id = l.sede_id AND v.ubicacion_id = l.ubicacion_id AND v.producto_id = l.producto_id AND v.lote = l.lote
        ) c
      )
      SELECT (SELECT COALESCE(json_agg(pagina ORDER BY cursor), '[]'::json) FROM pagina) AS filas FROM autorizacion
    `;
    return resultado ? pagina(resultado.filas) : null;
  });
}
