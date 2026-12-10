import type { ReservaActiva } from "./reservas";
import { useState } from "react";
import type { FormEvent } from "react";

type Pendiente = { lineaId: number; productoId: string; autorizadasPendientes: number };
type Lote = { lote: string; vence: string; unidades: number };
type Propuesta = {
  propuestaId: string; versionSolicitud: number; ubicacionOrigenId: string;
  lineas: { lineaId: number; productoId: string; pendiente: number; disponible: number; lotes: Lote[] }[];
};
type Constancia = {
  despachoId: string; numeroConstancia: string; versionSolicitud: number; ubicacionOrigenId: string;
  lineas: { lineaId: number; productoId: string; unidadesEntregadasEnDespacho: number; autorizadasPendientes: number; lotes: Lote[] }[];
};
type Cuerpo = {
  versionSolicitud: number; propuestaId: string; consentimientoParcialId?: string;
  lineas: { lineaId: number; unidadesEntregar: number }[];
};
type Intento = { clave: string; cuerpo: Cuerpo };

const mensajes: Record<string, string> = {
  VERSION_OBSOLETA: "La solicitud cambió. Actualízala antes de evaluar otra propuesta.",
  STOCK_INSUFICIENTE: "El stock cambió. Evalúa otra propuesta antes de despachar.",
  SALDO_AUTORIZADO_INSUFICIENTE: "La cantidad supera las unidades autorizadas pendientes.",
  CONSENTIMIENTO_REQUERIDO: "Registra la aceptación para las cantidades exactas del parcial.",
  ACEPTANTE_NO_HABILITADO: "El aceptante no está habilitado en el servicio de destino.",
  ORIGEN_AUTORIZADO_INCOMPATIBLE: "Las líneas seleccionadas requieren un mismo origen autorizado.",
  OPERACION_NO_ENCONTRADA: "Todavía no hay una constancia para esta clave. Puedes reintentar la misma confirmación.",
};

class FalloDespacho extends Error {
  readonly status: number;
  constructor(status: number, mensaje: string) {
    super(mensaje);
    this.status = status;
  }
}

async function pedir<T>(ruta: string, token: string, datos?: unknown, clave?: string): Promise<T> {
  const headers = new Headers({ Authorization: "Bearer " + token });
  if (datos) headers.set("Content-Type", "application/json");
  if (clave) headers.set("Idempotency-Key", clave);
  const respuesta = await fetch(ruta, {
    headers, method: datos ? "POST" : "GET", body: datos ? JSON.stringify(datos) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (respuesta.ok) return respuesta.json() as Promise<T>;
  const error = await respuesta.json().catch(() => null);
  throw new FalloDespacho(respuesta.status, mensajes[error?.codigo] ??
    (respuesta.status === 401 ? "Vuelve a iniciar sesión y recupera la operación con su clave."
      : respuesta.status === 403 ? "Tu cuenta no tiene acceso a esta operación."
      : "No se pudo completar la operación de despacho."));
}

function recuperarLocal(llave: string): Intento | null {
  try {
    const contenido = sessionStorage.getItem(llave);
    return contenido ? JSON.parse(contenido) as Intento : null;
  } catch {
    return null;
  }
}

export function Despacho({ ruta, token, actor, solicitud, ubicaciones, actualizar, reserva }: {
  ruta: string; token: string; actor: string;
  solicitud: { id: string; version: number; solicitanteId?: string; lineas: Pendiente[] };
  ubicaciones: { id: string; nombre: string }[];
  actualizar: () => void;
  reserva: ReservaActiva | null;
}) {
  const llave = "medstock.despacho/" + actor + ruta;
  const [intento, setIntento] = useState(() => recuperarLocal(llave));
  const [claveConsulta, setClaveConsulta] = useState(() => recuperarLocal(llave)?.clave ?? "");
  const [plan, setPlan] = useState<Propuesta | null>(null);
  const [constancia, setConstancia] = useState<Constancia | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [abierto, setAbierto] = useState(Boolean(intento));
  const reservadas = new Map<number, number>();
  for (const linea of reserva?.lineas ?? []) reservadas.set(linea.lineaId, (reservadas.get(linea.lineaId) ?? 0) + linea.vigentes);
  const pendientes = solicitud.lineas.map(l => ({
    ...l, maximo: reserva ? Math.min(l.autorizadasPendientes, reservadas.get(l.lineaId) ?? 0) : l.autorizadasPendientes,
  })).filter(l => l.maximo > 0);
  const nombre = (id: string) => ubicaciones.find(u => u.id === id)?.nombre ?? id;
  const planVigente = plan?.versionSolicitud === solicitud.version ? plan : null;

  async function operar(accion: () => Promise<void>) {
    setOcupado(true);
    setError("");
    try { await accion(); }
    catch (fallo) { setError(fallo instanceof FalloDespacho ? fallo.message : "No se pudo completar la comunicación con MedStock."); }
    finally { setOcupado(false); }
  }

  function evaluar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const lineas = pendientes.map(l => ({
      lineaId: l.lineaId, unidadesSolicitadasParaSalida: Number(datos.get("evaluar-" + l.lineaId)),
    })).filter(l => l.unidadesSolicitadasParaSalida > 0);
    setPlan(null);
    if (!lineas.length) {
      setError("Indica una cantidad para evaluar al menos una línea.");
      return;
    }
    void operar(async () => {
      setPlan(await pedir<Propuesta>(ruta + "/propuestas-despacho", token, { versionSolicitud: solicitud.version, reservaId: reserva?.reservaId, lineas }));
    });
  }

  function terminar(confirmada: Constancia, clave: string) {
    sessionStorage.removeItem(llave);
    setIntento(null);
    setClaveConsulta(clave);
    setPlan(null);
    setConstancia(confirmada);
    actualizar();
  }

  async function enviar(operacion: Intento) {
    try {
      const confirmada = await pedir<Constancia>(ruta + "/despachos", token, operacion.cuerpo, operacion.clave);
      terminar(confirmada, operacion.clave);
    } catch (fallo) {
      if (fallo instanceof FalloDespacho && (fallo.status === 400 || fallo.status === 409)) {
        sessionStorage.removeItem(llave);
        setIntento(null);
        setPlan(null);
        actualizar();
        throw fallo;
      }
      throw new FalloDespacho(503, "No se pudo confirmar el resultado. Consulta la constancia o reintenta con la misma clave.");
    }
  }

  function confirmar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!planVigente || intento) return;
    const datos = new FormData(evento.currentTarget);
    const lineas = planVigente.lineas.map(l => ({ lineaId: l.lineaId, unidadesEntregar: l.disponible }))
      .filter(l => l.unidadesEntregar > 0);
    if (!lineas.length) return;
    void operar(async () => {
      const cuerpo: Cuerpo = { versionSolicitud: planVigente.versionSolicitud, propuestaId: planVigente.propuestaId, lineas };
      if (planVigente.lineas.some(l => l.disponible !== l.pendiente)) {
        const { consentimientoParcialId } = await pedir<{ consentimientoParcialId: string }>(
          ruta + "/consentimientos-parciales", token, {
            propuestaId: cuerpo.propuestaId, aceptanteId: String(datos.get("aceptante")).trim(),
            referenciaEvidencia: String(datos.get("evidencia")).trim(),
            lineas: lineas.map(l => ({ lineaId: l.lineaId, unidadesAceptadas: l.unidadesEntregar })),
          },
        );
        cuerpo.consentimientoParcialId = consentimientoParcialId;
      }
      const operacion = { clave: crypto.randomUUID(), cuerpo };
      sessionStorage.setItem(llave, JSON.stringify(operacion));
      setIntento(operacion);
      setClaveConsulta(operacion.clave);
      await enviar(operacion);
    });
  }

  function consultar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const clave = claveConsulta.trim();
    void operar(async () => {
      const encontrada = await pedir<Constancia>(ruta + "/operaciones-despacho/" + encodeURIComponent(clave), token);
      if (intento && intento.clave !== clave) setConstancia(encontrada);
      else terminar(encontrada, clave);
    });
  }

  const parcial = planVigente?.lineas.some(l => l.disponible !== l.pendiente);
  return <section className="despacho-panel" aria-labelledby="titulo-despacho">
    <div className="cabecera-inventario">
      <h3 id="titulo-despacho">Despacho FEFO</h3>
      <button type="button" aria-expanded={abierto} disabled={ocupado} onClick={() => setAbierto(!abierto)}>
        {abierto ? "Cerrar despacho" : "Abrir despacho"}
      </button>
    </div>
    {abierto && <>
      {reserva && <p>Despacho desde la reserva <strong>{reserva.reservaId}</strong>.</p>}
      {error && <p role="alert">{error}</p>}
      {intento && <aside className="despacho-aviso">
        <p role="status">Confirmación por verificar. Conserva la clave <strong>{intento.clave}</strong>.</p>
        <button type="button" disabled={ocupado} onClick={() => void operar(() => enviar(intento))}>Reintentar la misma confirmación</button>
      </aside>}
      {!intento && pendientes.length > 0 && <form key={solicitud.version} className="form-inventario" onSubmit={evaluar}>
        <fieldset disabled={ocupado}><legend>Evaluar disponibilidad</legend>
          <div className="campos-inventario">{pendientes.map(l => <label key={l.lineaId}>
            {l.productoId} · {l.maximo} {reserva ? "reservadas" : "autorizadas pendientes"}
            <input name={"evaluar-" + l.lineaId} type="number" min={0} max={l.maximo}
              step={1} defaultValue={l.maximo} required />
          </label>)}</div>
          <button type="submit">Evaluar lotes</button>
        </fieldset>
      </form>}
      {!intento && !pendientes.length && <p>Esta solicitud ya no tiene unidades autorizadas pendientes.</p>}
      {!intento && planVigente && <form className="form-inventario" onSubmit={confirmar}>
        <fieldset disabled={ocupado}><legend>Revisión de la propuesta</legend>
          <p>Origen <strong>{nombre(planVigente.ubicacionOrigenId)}</strong></p>
          <div className="tabla-inventario" tabIndex={0} role="region" aria-label="Lotes propuestos">
            <table><thead><tr><th>Producto</th><th>Pendientes</th><th>Para entregar</th><th>Lotes en orden FEFO</th></tr></thead>
              <tbody>{planVigente.lineas.map(l => <tr key={l.lineaId}><th scope="row">{l.productoId}</th>
                <td>{l.pendiente}</td><td>{l.disponible}</td>
                <td>{l.lotes.length ? <ol>{l.lotes.map(k => <li key={k.lote}>{k.lote} · {k.vence} · {k.unidades} unidades</li>)}</ol> : "Sin stock elegible"}</td>
              </tr>)}</tbody></table>
          </div>
          {parcial && planVigente.lineas.some(l => l.disponible > 0) && <fieldset className="decision-solicitud">
            <legend>Aceptación de la entrega parcial</legend>
            <div className="campos-inventario">
              <label>ID del aceptante<input name="aceptante" maxLength={120} defaultValue={solicitud.solicitanteId} required /></label>
              <label>Referencia de la evidencia<input name="evidencia" maxLength={240} required /></label>
            </div>
          </fieldset>}
          <button className="confirmar-inventario" type="submit" disabled={!planVigente.lineas.some(l => l.disponible > 0)}>
            {parcial ? "Registrar aceptación y confirmar parcial" : "Confirmar despacho"}
          </button>
        </fieldset>
      </form>}
      {constancia && <div className="despacho-aviso" role="status">
        <h4>Constancia de despacho</h4>
        <p><strong>{constancia.numeroConstancia}</strong> · {nombre(constancia.ubicacionOrigenId)}</p>
        <ul>{constancia.lineas.map(l => <li key={l.lineaId}>{l.productoId}: {l.unidadesEntregadasEnDespacho} entregadas y {l.autorizadasPendientes} pendientes</li>)}</ul>
      </div>}
      <form className="form-inventario" onSubmit={consultar}>
        <fieldset disabled={ocupado}><legend>Recuperar constancia</legend>
          <label>Clave de operación<input value={claveConsulta} maxLength={36} required onChange={e => setClaveConsulta(e.target.value)} /></label>
          <button type="submit">Consultar constancia</button>
        </fieldset>
      </form>
    </>}
  </section>;
}
