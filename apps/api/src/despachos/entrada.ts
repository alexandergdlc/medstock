import { ErrorInventario, uuid } from "../inventario/entrada.ts";

export function objeto(valor: unknown): Record<string, unknown> {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) throw new ErrorInventario("DATOS_INVALIDOS");
  return valor as Record<string, unknown>;
}

export function entero(valor: unknown, maximo: number) {
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 1 || valor > maximo) {
    throw new ErrorInventario("CANTIDAD_INVALIDA");
  }
  return valor;
}

function id(valor: unknown) {
  if (typeof valor !== "string" || !uuid.test(valor)) throw new ErrorInventario("IDENTIFICADOR_INVALIDO");
  return valor.toLowerCase();
}

export function texto(valor: unknown, maximo: number) {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (!limpio || limpio.length > maximo || /[\u0000-\u001f\u007f]/.test(limpio)) throw new ErrorInventario("TEXTO_INVALIDO");
  return limpio;
}

export type Cantidad = { lineaId: number; unidades: number };

export function lineas(datos: Record<string, unknown>, campo: string): Cantidad[] {
  if (!Array.isArray(datos.lineas) || !datos.lineas.length || datos.lineas.length > 25) {
    throw new ErrorInventario("LINEAS_INVALIDAS");
  }
  const filas = datos.lineas.map(valor => {
    const linea = objeto(valor);
    return { lineaId: entero(linea.lineaId, 25), unidades: entero(linea[campo], 1_000_000) };
  });
  if (new Set(filas.map(f => f.lineaId)).size !== filas.length) throw new ErrorInventario("LINEA_DUPLICADA");
  return filas.sort((a, b) => a.lineaId - b.lineaId);
}

export function propuesta(valor: unknown) {
  const datos = objeto(valor);
  return { versionSolicitud: entero(datos.versionSolicitud, 2_147_483_646), reservaId: datos.reservaId == null ? null : id(datos.reservaId), lineas: lineas(datos, "unidadesSolicitadasParaSalida") };
}

export function consentimiento(valor: unknown) {
  const datos = objeto(valor);
  return { propuestaId: id(datos.propuestaId), aceptanteId: texto(datos.aceptanteId, 120),
    referencia: texto(datos.referenciaEvidencia, 240), lineas: lineas(datos, "unidadesAceptadas") };
}

export function confirmacion(valor: unknown) {
  const datos = objeto(valor);
  return { versionSolicitud: entero(datos.versionSolicitud, 2_147_483_646), propuestaId: id(datos.propuestaId),
    consentimientoParcialId: datos.consentimientoParcialId == null ? null : id(datos.consentimientoParcialId),
    lineas: lineas(datos, "unidadesEntregar") };
}
