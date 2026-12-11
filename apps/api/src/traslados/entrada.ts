import { ErrorInventario } from "../inventario/entrada.ts";
import { entero, objeto } from "../despachos/entrada.ts";

function codigo(valor: unknown) {
  if (typeof valor !== "string" || !/^[a-z0-9-]{1,64}$/.test(valor)) {
    throw new ErrorInventario("IDENTIFICADOR_INVALIDO");
  }
  return valor;
}

export function solicitudTraslado(valor: unknown, sedeDestino: string) {
  const datos = objeto(valor);
  const sedeOrigen = codigo(datos.sedeOrigenId);
  const origen = codigo(datos.ubicacionOrigenId);
  const destino = codigo(datos.ubicacionDestinoId);
  if (sedeOrigen === sedeDestino && origen === destino) throw new ErrorInventario("ORIGEN_IGUAL_A_DESTINO");
  if (!Array.isArray(datos.lineas) || datos.lineas.length < 1 || datos.lineas.length > 25) {
    throw new ErrorInventario("LINEAS_INVALIDAS");
  }
  const lineas = datos.lineas.map(valor => {
    const l = objeto(valor);
    return { productoId: codigo(l.productoId), unidades: entero(l.unidades, 1_000_000) };
  }).sort((a, b) => a.productoId.localeCompare(b.productoId));
  if (new Set(lineas.map(l => l.productoId)).size !== lineas.length) throw new ErrorInventario("LINEA_DUPLICADA");
  return { sedeOrigen, origen, destino, lineas };
}

  const textoValidado = (n: unknown, max: number) => {
    if (typeof n !== "string" || !n.trim() || n.trim().length > max || /[\u0000-\u001f\u007f]/.test(n)) {
      throw new ErrorInventario("TEXTO_INVALIDO");
    }
    return n.trim();
  };

export function recepcionTraslado(valor: unknown) {
  const datos = objeto(valor);
  if (!Array.isArray(datos.lineas) || datos.lineas.length < 1 || datos.lineas.length > 100) {
    throw new ErrorInventario("LINEAS_INVALIDAS");
  }
  const lineas = datos.lineas.map(valor => {
    const l = objeto(valor);
    const cantidad = (n: unknown) => n === 0 ? 0 : entero(n, 1_000_000);
    const aceptadas = cantidad(l.aceptadas);
    const danadas = cantidad(l.danadas);
    if (!aceptadas && !danadas) throw new ErrorInventario("CANTIDAD_INVALIDA");
    return { productoId: codigo(l.productoId), lote: textoValidado(l.lote, 80), aceptadas, danadas,
      observacion: l.observacion == null && !danadas ? null : textoValidado(l.observacion, 240) };
  }).sort((a, b) => a.productoId.localeCompare(b.productoId) || a.lote.localeCompare(b.lote));
  if (new Set(lineas.map(l => JSON.stringify([l.productoId,l.lote]))).size !== lineas.length) {
    throw new ErrorInventario("LINEA_DUPLICADA");
  }
  return { lineas };
}

export function faltanteTraslado(valor: unknown) {
  const datos = objeto(valor);
  return {
    productoId: codigo(datos.productoId),
    lote: textoValidado(datos.lote, 80),
    unidades: entero(datos.unidades, 1_000_000),
    motivo: textoValidado(datos.motivo, 240),
    evidencia: textoValidado(datos.evidencia, 240),
  };
}
