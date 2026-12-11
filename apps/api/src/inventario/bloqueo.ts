import type { Sql } from "postgres";

export async function bloquearProductoSede(sql: Sql, sede: string, productos: string[]) {
  for (const producto of [...new Set(productos)].sort()) {
    const ambito = JSON.stringify(["control-lote", sede, producto]);
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${ambito}, 0))`;
  }
}

export async function bloquearStock(sql: Sql, sede: string, ubicacion: string, productos: string[]) {
  await bloquearProductoSede(sql, sede, productos);
  for (const producto of [...new Set(productos)].sort()) {
    const ambito = JSON.stringify(["inventario", sede, ubicacion, producto]);
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${ambito}, 0))`;
  }
}
