import { entero, lineas, objeto, texto } from "../despachos/entrada.ts";
import { ErrorInventario } from "../inventario/entrada.ts";

export function reserva(valor: unknown) {
  const datos = objeto(valor);
  return { versionSolicitud: entero(datos.versionSolicitud, 2_147_483_646), lineas: lineas(datos, "unidadesReservar") };
}

export function cierre(valor: unknown) {
  const datos = objeto(valor);
  if (datos.tipo !== "cancelada" && datos.tipo !== "invalidada") throw new ErrorInventario("TIPO_INVALIDO");
  return { tipo: datos.tipo, motivo: texto(datos.motivo, 240) } as const;
}
