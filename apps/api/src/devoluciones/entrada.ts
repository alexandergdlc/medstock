import { entero, objeto, texto } from "../despachos/entrada.ts";
import { ErrorInventario } from "../inventario/entrada.ts";

function opcional(valor: unknown) {
  return valor == null || (typeof valor === "string" && !valor.trim()) ? null : texto(valor, 240);
}

export function devolucion(valor: unknown) {
  const d = objeto(valor);
  return {
    lineaId: entero(d.lineaId, 25), lote: texto(d.lote, 80), unidades: entero(d.unidades, 1_000_000),
    origen: texto(d.origen, 240), causa: opcional(d.causa), evidencia: opcional(d.evidencia),
  };
}

export function evaluacion(valor: unknown) {
  const d = objeto(valor);
  if (d.decision !== "liberar" && d.decision !== "rechazar" && d.decision !== "mantener") {
    throw new ErrorInventario("DECISION_INVALIDA");
  }
  return {
    decision: d.decision, unidades: entero(d.unidades, 1_000_000),
    motivo: texto(d.motivo, 240), evidencia: texto(d.evidencia, 240), causa: opcional(d.causa),
  };
}
