const identificador = /^[a-z0-9-]{1,64}$/;
export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export class ErrorInventario extends Error {
  readonly codigo: string;
  readonly status: number;

  constructor(codigo: string, status = 400) {
    super(codigo);
    this.codigo = codigo;
    this.status = status;
  }
}

function objeto(valor: unknown): Record<string, unknown> {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) throw new ErrorInventario("DATOS_INVALIDOS");
  return valor as Record<string, unknown>;
}

function texto(valor: unknown, maximo: number) {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (!limpio || limpio.length > maximo || /[\u0000-\u001f\u007f]/.test(limpio)) throw new ErrorInventario("TEXTO_INVALIDO");
  return limpio;
}

function id(valor: unknown) {
  if (typeof valor !== "string" || !identificador.test(valor)) throw new ErrorInventario("IDENTIFICADOR_INVALIDO");
  return valor;
}

function cantidad(valor: unknown) {
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 1 || valor > 1_000_000) {
    throw new ErrorInventario("CANTIDAD_INVALIDA");
  }
  return valor;
}

function fecha(valor: unknown) {
  if (typeof valor === "string" && /^(0[1-9]|1[0-2])\/(?!0000)\d{4}$/.test(valor)) return valor;
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor) || valor.startsWith("0000")) {
    throw new ErrorInventario("VENCIMIENTO_INVALIDO");
  }
  const tiempo = Date.parse(valor);
  if (!Number.isFinite(tiempo) || new Date(tiempo).toISOString().slice(0, 10) !== valor) {
    throw new ErrorInventario("VENCIMIENTO_INVALIDO");
  }
  return valor;
}

export function producto(valor: unknown) {
  const p = objeto(valor);
  const tipo = p.tipo;
  if (tipo !== "medicamento" && tipo !== "insumo") throw new ErrorInventario("TIPO_INVALIDO");
  const presentacion = objeto(p.presentacion);
  return {
    id: id(p.id), tipo, descripcion: texto(p.descripcion, 160), unidadBase: texto(p.unidadBase, 40),
    fabricante: texto(p.fabricante, 120), presentacion: { id: id(presentacion.id), factor: cantidad(presentacion.factor) },
  };
}

export function recepcion(valor: unknown) {
  const r = objeto(valor);
  if (!Array.isArray(r.lineas) || r.lineas.length < 1 || r.lineas.length > 25) {
    throw new ErrorInventario("LINEAS_INVALIDAS");
  }
  const lineas = r.lineas.map((valor: unknown) => {
    const l = objeto(valor);
    const condicion = l.condicion;
    if (condicion !== "utilizable" && condicion !== "cuarentena") throw new ErrorInventario("CONDICION_INVALIDA");
    return {
      productoId: id(l.productoId), presentacionId: id(l.presentacionId), lote: texto(l.lote, 80),
      vence: fecha(l.vence), cantidad: cantidad(l.cantidad), condicion,
    };
  });
  const claves = lineas.map(l => JSON.stringify([l.productoId, l.lote, l.condicion]));
  if (new Set(claves).size !== claves.length) throw new ErrorInventario("LINEA_DUPLICADA");
  return { ubicacionId: id(r.ubicacionId), procedencia: texto(r.procedencia, 120), documento: texto(r.documento, 80), lineas };
}

export async function leerJson(request: Request): Promise<unknown> {
  const lector = request.body?.getReader();
  if (!lector) throw new ErrorInventario("DATOS_INVALIDOS");
  let bytes = 0;
  let textoJson = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for (;;) {
      const salida = await lector.read();
      if (salida.done) break;
      bytes += salida.value.byteLength;
      if (bytes > 24_576) {
        await lector.cancel();
        throw new ErrorInventario("CUERPO_DEMASIADO_GRANDE", 413);
      }
      textoJson += decoder.decode(salida.value, { stream: true });
    }
    return JSON.parse(textoJson + decoder.decode()) as unknown;
  } catch (error) {
    if (error instanceof ErrorInventario) throw error;
    throw new ErrorInventario("JSON_INVALIDO");
  } finally {
    lector.releaseLock();
  }
}
