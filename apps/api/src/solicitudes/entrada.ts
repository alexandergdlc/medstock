import { ErrorInventario } from "../inventario/entrada.ts";

function objeto(valor: unknown): Record<string, unknown> {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) throw new ErrorInventario("DATOS_INVALIDOS");
  return valor as Record<string, unknown>;
}

function codigo(valor: unknown) {
  if (typeof valor !== "string" || !/^[a-z0-9-]{1,64}$/.test(valor)) throw new ErrorInventario("IDENTIFICADOR_INVALIDO");
  return valor;
}

function entero(valor: unknown, minimo: number, maximo = 1_000_000) {
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < minimo || valor > maximo) {
    throw new ErrorInventario("CANTIDAD_INVALIDA");
  }
  return valor;
}

function lineas<T>(valor: unknown, convertir: (fila: Record<string, unknown>) => T, clave: (fila: T) => unknown) {
  if (!Array.isArray(valor) || valor.length < 1 || valor.length > 25) throw new ErrorInventario("LINEAS_INVALIDAS");
  const filas = valor.map(fila => convertir(objeto(fila)));
  if (new Set(filas.map(clave)).size !== filas.length) throw new ErrorInventario("LINEA_DUPLICADA");
  return filas;
}

export function solicitud(valor: unknown) {
  const datos = objeto(valor);
  return {
    servicioDestinoId: codigo(datos.servicioDestinoId),
    lineas: lineas(datos.lineas, fila => ({
      productoId: codigo(fila.productoId),
      unidadesSolicitadas: entero(fila.unidadesSolicitadas, 1),
    }), fila => fila.productoId),
  };
}

export function autorizacion(valor: unknown) {
  const datos = objeto(valor);
  return {
    versionSolicitud: entero(datos.versionSolicitud, 1, 2_147_483_646),
    ubicacionOrigenId: codigo(datos.ubicacionOrigenId),
    lineas: lineas(datos.lineas, fila => {
      const autorizadas = entero(fila.unidadesAAutorizar, 0);
      const rechazadas = entero(fila.unidadesARechazar, 0);
      if (autorizadas + rechazadas === 0) throw new ErrorInventario("DECISION_VACIA");
      const motivo = typeof fila.motivoRechazo === "string" ? fila.motivoRechazo.trim() : "";
      if (rechazadas > 0 && (!motivo || motivo.length > 240 || /[\u0000-\u001f\u007f]/.test(motivo))) {
        throw new ErrorInventario("MOTIVO_REQUERIDO");
      }
      return { lineaId: entero(fila.lineaId, 1, 25), autorizadas, rechazadas, motivo: rechazadas ? motivo : null };
    }, fila => fila.lineaId),
  };
}
