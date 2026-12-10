import type { Sql } from "postgres";

export async function bloquearStock(sql: Sql, sede: string, ubicacion: string, productos: string[]) {
  for (const producto of [...new Set(productos)].sort()) {
    const ambito = JSON.stringify(["inventario", sede, ubicacion, producto]);
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${ambito}, 0))`;
  }
}
