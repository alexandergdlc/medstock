import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

export type ReservaActiva = { reservaId: string; lineas: { lineaId: number; vigentes: number }[] };

type Resumen = { reservaId: string; creadaEn: string; venceEn: string; vigentes: number; cierre: string | null };
type Detalle = {
  reservaId: string; venceEn: string; estado: string;
  cierre: { motivo: string; liberadas: number } | null;
  lineas: { lineaId: number; productoId: string; lote: string; reservadasIniciales: number; consumidas: number; liberadas: number; vigentes: number }[];
};
type Contenido = { versionSolicitud: number; lineas: { lineaId: number; unidadesReservar: number }[] };
type Intento = { clave: string; contenido: Contenido };

const fechaLima = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" });
const estados: Record<string, string> = {
  vigente: "Vigente", cancelada: "Cancelada", consumida: "Consumida", expirada: "Vencida",
  invalidada: "Invalidada", no_elegible: "Sin lotes elegibles",
};
const errores: Record<string, string> = {
  VERSION_OBSOLETA: "La solicitud cambió. Actualiza el seguimiento antes de volver a reservar.",
  STOCK_INSUFICIENTE: "El stock libre no alcanza para la cantidad indicada.",
  SALDO_AUTORIZADO_COMPROMETIDO: "Parte del saldo autorizado ya está comprometido.",
  RESERVA_NO_VIGENTE: "La reserva ya no tiene un remanente que pueda liberarse.",
  POLITICA_RESERVA_NO_CONFIGURADA: "El plazo de reserva aún no está configurado en este entorno.",
};
class ErrorReserva extends Error {
  readonly estado: number;
  constructor(estado: number, mensaje: string) { super(mensaje); this.estado = estado; }
}

async function pedir<T>(ruta: string, token: string, cuerpo?: unknown, clave?: string, signal?: AbortSignal): Promise<T> {
  const headers = new Headers({ Authorization: "Bearer " + token });
  if (cuerpo) headers.set("Content-Type", "application/json");
  if (clave) headers.set("Idempotency-Key", clave);
  const r = await fetch(ruta, { method: cuerpo ? "POST" : "GET", body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: signal ?? AbortSignal.timeout(15000), headers });
  if (r.ok) return r.json() as Promise<T>;
  const fallo = await r.json().catch(() => null);
  throw new ErrorReserva(r.status, errores[fallo?.codigo] ?? (r.status === 403
    ? "Tu cuenta no puede acceder a esta reserva." : r.status === 401
      ? "Vuelve a iniciar sesión." : "No se pudo completar la operación de reserva."));
}

function leerIntento(llave: string): Intento | null {
  try {
    const datos = sessionStorage.getItem(llave);
    return datos ? JSON.parse(datos) as Intento : null;
  } catch { return null; }
}

export function Reservas({ ruta, token, actor, farmacia, responsable, solicitud, elegida, elegir, actualizar }: {
  ruta: string; token: string; actor: string; farmacia: boolean; responsable: boolean;
  solicitud: { version: number; lineas: { lineaId: number; productoId: string; autorizadasPendientes: number }[] };
  elegida: ReservaActiva | null;
  elegir: (reserva: ReservaActiva | null) => void;
  actualizar: () => void;
}) {
  const llave = "medstock.reserva/" + actor + ruta;
  const [intento, setIntento] = useState(() => leerIntento(llave));
  const [abierto, setAbierto] = useState(Boolean(intento));
  const [lista, setLista] = useState<Resumen[]>([]);
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const detalleVisible = useRef<string | null>(null);
  const [ref, setRef] = useState("");
  const [revision, recargar] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const pendientes = solicitud.lineas.filter(l => l.autorizadasPendientes > 0);

  useEffect(() => {
    if (!abierto) return;
    const control = new AbortController();
    setCargando(true);
    void pedir<{ items: Resumen[] }>(ruta, token, undefined, undefined, control.signal).then(
      r => { if (!control.signal.aborted) setLista(r.items); },
      e => { if (!control.signal.aborted) setError(e.message); },
    ).finally(() => { if (!control.signal.aborted) setCargando(false); });
    return () => control.abort();
  }, [abierto, ruta, token, revision, solicitud.version]);

  useEffect(() => {
    const id = detalleVisible.current;
    if (!abierto || !id) return;
    const control = new AbortController();
    void pedir<Detalle>(ruta + "/" + id, token, undefined, undefined, control.signal).then(
      d => { if (!control.signal.aborted && detalleVisible.current === id) aplicar(d); },
      e => { if (!control.signal.aborted) setError(e.message); },
    );
    return () => control.abort();
  }, [abierto, ruta, token, solicitud.version]);
  async function operar(accion: () => Promise<void>) {
    setOcupado(true);
    setError("");
    setAviso("");
    try { await accion(); }
    catch (fallo) { setError(fallo instanceof ErrorReserva ? fallo.message : "No se recibió una respuesta de MedStock."); }
    finally { setOcupado(false); }
  }

  function aplicar(d: Detalle) {
    detalleVisible.current = d.reservaId;
    setDetalle(d);
    setRef(d.reservaId);
    if (elegida?.reservaId === d.reservaId) elegir(d.estado === "vigente" ? d : null);
  }

  async function crear(operacion: Intento) {
    const d = await pedir<Detalle>(ruta, token, operacion.contenido, operacion.clave).catch(e => {
      if (e instanceof ErrorReserva && (e.estado === 400 || e.estado === 409)) {
        sessionStorage.removeItem(llave);
        setIntento(null);
      }
      throw e;
    });
    sessionStorage.removeItem(llave);
    setIntento(null);
    aplicar(d);
    setAviso("Reserva registrada.");
    recargar(n => n + 1);
    actualizar();
  }

  function reservar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    const lineas = pendientes.map(l => ({ lineaId: l.lineaId, unidadesReservar: Number(datos.get("reserva-" + l.lineaId)) }))
      .filter(l => l.unidadesReservar > 0);
    if (!lineas.length) { setError("Indica unidades para reservar en al menos una línea."); return; }
    void operar(async () => {
      const operacion = { clave: crypto.randomUUID(), contenido: { versionSolicitud: solicitud.version, lineas } };
      sessionStorage.setItem(llave, JSON.stringify(operacion));
      setIntento(operacion);
      await crear(operacion);
    });
  }

  function consultar(id: string) {
    detalleVisible.current = null;
    setDetalle(null);
    void operar(async () => aplicar(await pedir<Detalle>(ruta + "/" + encodeURIComponent(id), token)));
  }

  function cerrar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detalle) return;
    const datos = new FormData(e.currentTarget);
    const tipo = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    void operar(async () => {
      const d = await pedir<Detalle>(ruta + "/" + detalle.reservaId + "/cierre", token, { tipo, motivo: datos.get("motivo") });
      aplicar(d);
      setAviso("Remanente liberado.");
      recargar(n => n + 1);
      actualizar();
    });
  }

  return <section className="despacho-panel" aria-labelledby="titulo-reservas">
    <div className="cabecera-inventario">
      <h3 id="titulo-reservas">Reservas de la solicitud</h3>
      <button type="button" aria-expanded={abierto} disabled={ocupado}
        onClick={() => setAbierto(!abierto)}>{abierto ? "Cerrar reservas" : "Abrir reservas"}</button>
    </div>
    {abierto && <>
      {error && <p role="alert">{error}</p>}
      {aviso && <p role="status">{aviso}</p>}
      {elegida && <div className="despacho-aviso"><p>Reserva seleccionada para despachar <strong>{elegida.reservaId}</strong></p>
        <button type="button" onClick={() => elegir(null)}>Volver a stock libre</button></div>}
      {intento && <p role="status">Resultado de reserva por verificar. <button type="button" disabled={ocupado}
        onClick={() => void operar(() => crear(intento))}>Reintentar la misma reserva</button></p>}
      {farmacia && !intento && pendientes.length > 0 && <form className="form-inventario" key={solicitud.version} onSubmit={reservar}>
        <fieldset disabled={ocupado}><legend>Crear reserva finita</legend>
          <div className="campos-inventario">{pendientes.map(l => <label key={l.lineaId}>
            Reservar {l.productoId} · hasta {l.autorizadasPendientes} autorizadas pendientes
            <input type="number" name={"reserva-" + l.lineaId} min={0} max={l.autorizadasPendientes} step={1} required defaultValue={0} />
          </label>)}</div>
          <button type="submit">Crear reserva FEFO</button>
        </fieldset>
      </form>}
      <h4>Reservas recientes</h4>
      {cargando ? <p role="status">Cargando reservas…</p> : lista.length ? <div className="tabla-inventario" tabIndex={0} role="region" aria-label="Reservas recientes">
        <table><thead><tr><th>Reserva</th><th>Vence (Lima)</th><th>Vigentes</th></tr></thead>
          <tbody>{lista.map(r => <tr key={r.reservaId}><th scope="row">
            <button type="button" disabled={ocupado} onClick={() => consultar(r.reservaId)}>{r.reservaId}</button>
          </th><td>{fechaLima.format(new Date(r.venceEn))}</td><td>{r.vigentes}</td></tr>)}</tbody></table>
      </div> : <p>Esta solicitud no tiene reservas registradas.</p>}
      <form className="form-inventario decision-solicitud" onSubmit={e => { e.preventDefault(); consultar(ref.trim()); }}>
        <fieldset disabled={ocupado}><legend>Consultar una reserva</legend>
          <label>Referencia de reserva<input value={ref} required maxLength={36} onChange={e => setRef(e.target.value)} /></label>
          <button type="submit">Consultar reserva</button>
        </fieldset>
      </form>
      {detalle && <article aria-labelledby="detalle-reserva">
        <h4 id="detalle-reserva">{estados[detalle.estado] ?? detalle.estado} · {detalle.reservaId}</h4>
        <p>Vence {fechaLima.format(new Date(detalle.venceEn))} (Lima)</p>
        <div className="tabla-inventario" tabIndex={0} role="region" aria-label="Detalle de reserva">
          <table><thead><tr><th>Lote</th><th>Iniciales</th><th>Consumidas</th><th>Liberadas</th><th>Vigentes</th></tr></thead>
            <tbody>{detalle.lineas.map(l => <tr key={l.lineaId + "/" + l.lote}><th scope="row">{l.lote}</th>
              <td>{l.reservadasIniciales}</td><td>{l.consumidas}</td><td>{l.liberadas}</td><td>{l.vigentes}</td></tr>)}</tbody></table>
        </div>
        {detalle.cierre && <p>{detalle.cierre.liberadas} unidades liberadas · {detalle.cierre.motivo}</p>}
        {detalle.estado === "vigente" && farmacia && <p><button type="button" disabled={ocupado}
          onClick={() => elegir(detalle)}>Usar esta reserva para despachar</button></p>}
        {(detalle.estado === "vigente" || detalle.estado === "no_elegible") && (farmacia || responsable) &&
          <form className="form-inventario decision-solicitud" key={detalle.reservaId} onSubmit={cerrar}>
            <fieldset disabled={ocupado}><legend>Liberar remanente</legend>
              <label>Motivo de liberación<input name="motivo" maxLength={240} required /></label>
              <div className="acciones-inventario">
                {farmacia && <button type="submit" value="cancelada">Cancelar reserva</button>}
                {responsable && <button type="submit" value="invalidada">Invalidar reserva</button>}
              </div>
            </fieldset>
          </form>}
      </article>}
    </>}
  </section>;
}
