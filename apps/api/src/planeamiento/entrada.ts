import { entero, objeto, texto } from "../despachos/entrada.ts";
import { ErrorInventario } from "../inventario/entrada.ts";

function codigo(v: unknown) {
  if (typeof v !== "string" || !/^[a-z0-9-]{1,64}$/.test(v)) throw new ErrorInventario("IDENTIFICADOR_INVALIDO");
  return v;
}
export function filtrosInforme(q: URLSearchParams) {
  const sedes = Array.from(new Set(q.getAll("sede").map(codigo))).sort();
  if (!sedes.length || sedes.length > 25) throw new ErrorInventario("SEDES_INVALIDAS");
  return { sedes, producto: codigo(q.get("productoId")), ubicacion: q.get("ubicacionId") ? codigo(q.get("ubicacionId")) : null };
}
export function politica(valor: unknown) {
  const d = objeto(valor);
  const mayor = entero(d.alertaMayor, 730), media = entero(d.alertaMedia, 730), menor = entero(d.alertaMenor, 730);
  const ventana = entero(d.ventana, 365), baja = entero(d.coberturaBaja, 730), alta = entero(d.coberturaAlta, 730);
  if (menor >= media || media >= mayor || ventana < 7 || baja >= alta ||
    (d.reglaMes !== "pendiente" && d.reglaMes !== "inicio" && d.reglaMes !== "fin")) throw new ErrorInventario("POLITICA_INVALIDA");
  return { producto: codigo(d.productoId), mayor, media, menor, ventana, baja, alta,
    minimo: d.minimo == null ? null : d.minimo === 0 ? 0 : entero(d.minimo,1_000_000),
    regla: d.reglaMes, evidencia: texto(d.evidencia,240) };
}
export function interpretacion(valor: unknown) {
  const d = objeto(valor);
  return { producto: codigo(d.productoId), lote: texto(d.lote,80), version: entero(d.version,2_147_483_647),
    evidencia: texto(d.evidencia,240) };
}
export function redistribucion(valor: unknown) {
  const d = objeto(valor);
  const unidades = entero(d.unidades,1_000_000);
  const capacidad = entero(d.capacidad,1_000_000);
  if (unidades > capacidad) throw new ErrorInventario("CAPACIDAD_INSUFICIENTE");
  return { producto: codigo(d.productoId), lote: texto(d.lote,80), origen: codigo(d.sedeOrigenId),
    ubicacionOrigen: codigo(d.ubicacionOrigenId), ubicacionDestino: codigo(d.ubicacionDestinoId),
    unidades, capacidad, dias: d.diasTransporte === 0 ? 0 : entero(d.diasTransporte,365),
    conservacion: texto(d.conservacion,240), fundamento: texto(d.fundamento,240) };
}
export function decidirRedistribucion(valor: unknown) {
  const d = objeto(valor);
  if (d.decision !== "aceptar" && d.decision !== "descartar") throw new ErrorInventario("DECISION_INVALIDA");
  return { decision:d.decision, motivo:texto(d.motivo,240) };
}
