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
