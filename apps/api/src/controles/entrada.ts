import { entero, objeto, texto } from "../despachos/entrada.ts";
import { ErrorInventario } from "../inventario/entrada.ts";

function elegir<T extends string>(valor: unknown, valores: readonly T[]): T {
  if (typeof valor !== "string" || !valores.some(v => v === valor)) throw new ErrorInventario("DATOS_INVALIDOS");
  return valor as T;
}

export function loteControl(d: Record<string, unknown>) {
  return { producto: texto(d.productoId, 64), lote: texto(d.lote, 80) };
}

export function controlLote(valor: unknown) {
  const d = objeto(valor);
  return { ...loteControl(d), accion: elegir(d.accion, ["bloquear","liberar","retirar"] as const),
    motivo: texto(d.motivo, 240), evidencia: texto(d.evidencia, 240) };
}

export function operacionControl(valor: unknown) {
  const d = objeto(valor);
  const tipo = elegir(d.tipo, ["conteo","ajuste","baja"] as const);
  const condicion = elegir(d.condicion, ["utilizable","cuarentena"] as const);
  if (tipo === "baja" && condicion !== "cuarentena") throw new ErrorInventario("BAJA_REQUIERE_CUARENTENA");
  const cantidad = tipo === "conteo" && d.unidades === 0 ? 0 :
    (tipo === "ajuste" && typeof d.unidades === "number" && d.unidades < 0 ? -1 : 1) *
    entero(tipo === "ajuste" && typeof d.unidades === "number" ? Math.abs(d.unidades) : d.unidades, 1_000_000);
  return { ...loteControl(d), tipo, condicion, cantidad, ubicacion: texto(d.ubicacionId, 64),
    motivo: texto(d.motivo, 240), evidencia: texto(d.evidencia, 240) };
}

export function decidirControl(valor: unknown) {
  const d = objeto(valor);
  return { decision: elegir(d.decision, ["aprobar","rechazar"] as const), motivo: texto(d.motivo, 240) };
}

export function filtrosAuditoria(q: URLSearchParams) {
  const fecha = (nombre: string) => {
    const v = q.get(nombre);
    if (!v) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)) ||
      new Date(v).toISOString().slice(0,10) !== v) throw new ErrorInventario("FECHA_INVALIDA");
    return v;
  };
  const cierre = q.get("cierre");
  const secuencia = q.get("secuencia");
  const cursor = q.get("antesDe");
  if (Boolean(cierre) !== Boolean(secuencia) || (cierre && !/^[a-f0-9]{64}$/.test(cierre)) ||
    (secuencia && !/^(0|[1-9]\d{0,17})$/.test(secuencia)) || (cursor && !/^[1-9]\d{0,17}$/.test(cursor))) {
    throw new ErrorInventario("REFERENCIA_INVALIDA");
  }
  return { cierre, secuencia, cursor, desde: fecha("desde"), hasta: fecha("hasta"), actor: q.get("actor"),
    tipo: q.get("tipo"), documento: q.get("documento"), lote: q.get("lote") };
}
