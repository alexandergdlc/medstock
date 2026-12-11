import { useRef, useState, type FormEvent } from "react";

type Salida = { lineaId: number; productoId: string; lote: string; entregadas: number; retornables: number };
type Evaluacion = { id: string; decision: "liberar" | "rechazar" | "mantener"; unidades: number; actorId: string; motivo: string; evidencia: string; causa: string | null };
type Retorno = { id: string; lineaId: number; lote: string; unidades: number; origen: string; actorId: string;
  causa: string | null; evidencia: string | null; evaluaciones: Evaluacion[] };
type Detalle = { ubicacion: string; salidas: Salida[]; devoluciones: Retorno[] };
type Operacion = { despacho: string; retorno?: string; clave: string; cuerpo: Record<string, string | number> };

const decisiones = { liberar: "Liberar como utilizable", rechazar: "Rechazar y conservar en cuarentena", mantener: "Mantener en evaluación" };
const errores: Record<string, string> = {
  SALDO_RETORNABLE_INSUFICIENTE: "El saldo retornable cambió. Consulta de nuevo el despacho.",
  SALDO_EVALUABLE_INSUFICIENTE: "El saldo por evaluar cambió. Consulta de nuevo el despacho.",
  LOTE_NO_ELEGIBLE: "El lote o su ubicación ya no son elegibles para liberar unidades.",
  CAUSA_RETORNO_REQUERIDA: "Registra una causa de devolución antes de liberar unidades.",
  ACCESO_DENEGADO: "El despacho o la operación están fuera de tus permisos en esta sede.",
  TEXTO_INVALIDO: "Revisa los campos de texto y completa los obligatorios.",
};

class ErrorDevolucion extends Error {
  constructor(readonly estado: number, mensaje: string) { super(mensaje); }
}

export function Devoluciones({ sede, actor, token, farmacia, responsable, actualizarStock }: {
  sede: string; actor: string; token: string; farmacia: boolean; responsable: boolean; actualizarStock: () => void;
}) {
  const llave = "medstock.devoluciones/" + actor + "/" + sede;
  const [intento, setIntento] = useState<Operacion | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(llave) ?? "null"); } catch { return null; }
  });
  const [referencia, setReferencia] = useState(intento?.despacho ?? "");
  const [vista, setVista] = useState<{ id: string; detalle: Detalle } | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const enCurso = useRef(false);

  async function pedir(id: string, op?: Operacion) {
    const ruta = "/api/sedes/" + encodeURIComponent(sede) + "/despachos/" + encodeURIComponent(id) + "/devoluciones";
    const headers = new Headers({ Authorization: "Bearer " + token });
    if (op) {
      headers.set("Content-Type", "application/json");
      headers.set("Idempotency-Key", op.clave);
    }
    const respuesta = await fetch(ruta + (op?.retorno ? "/" + encodeURIComponent(op.retorno) + "/evaluaciones" : ""), {
      method: op ? "POST" : "GET", body: op ? JSON.stringify(op.cuerpo) : undefined,
      headers, signal: AbortSignal.timeout(15000),
    });
    if (respuesta.ok) return respuesta.json();
    const r = await respuesta.json().catch(() => null);
    throw new ErrorDevolucion(respuesta.status, errores[r?.codigo] ??
      (respuesta.status === 401 ? "Vuelve a iniciar sesión." : "No se pudo completar la operación."));
  }

  async function ejecutar(accion: () => Promise<void>) {
    if (enCurso.current) return;
    enCurso.current = true;
    setOcupado(true);
    setAviso("");
    setError("");
    try { await accion(); }
    catch (e) { setError(e instanceof ErrorDevolucion ? e.message : "No se recibió una respuesta de MedStock."); }
    finally { enCurso.current = false; setOcupado(false); }
  }

  async function consultar(id: string) {
    setVista({ id, detalle: await pedir(id) });
    setReferencia(id);
    setRevision(n => n + 1);
  }

  function limpiarIntento() {
    sessionStorage.removeItem(llave);
    setIntento(null);
  }

  async function registrar(op: Operacion) {
    sessionStorage.setItem(llave, JSON.stringify(op));
    setIntento(op);
    try { await pedir(op.despacho, op); }
    catch (e) {
      if (e instanceof ErrorDevolucion && [400, 409, 422].includes(e.estado)) limpiarIntento();
      throw e;
    }
    limpiarIntento();
    actualizarStock();
    setVista(null);
    setAviso(op.retorno ? "Evaluación registrada." : "Devolución ingresada en cuarentena.");
    await consultar(op.despacho);
  }

  function enviar(evento: FormEvent<HTMLFormElement>, despacho: string, salida?: Salida, retorno?: string) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const cuerpo: Operacion["cuerpo"] = {};
    datos.forEach((valor, campo) => {
      cuerpo[campo] = campo === "unidades" ? Number(valor) : String(valor).trim();
    });
    if (salida) Object.assign(cuerpo, { lineaId: salida.lineaId, lote: salida.lote });
    void ejecutar(() => registrar({ despacho, retorno, cuerpo, clave: crypto.randomUUID() }));
  }

  return <section className="inventario" aria-labelledby="titulo-devoluciones">
    <h2 id="titulo-devoluciones">Devoluciones</h2>
    <form className="form-inventario" onSubmit={e => {
      e.preventDefault();
      void ejecutar(async () => { setVista(null); await consultar(referencia.trim().toLowerCase()); });
    }}>
      <fieldset disabled={ocupado}>
        <label>Constancia del despacho
          <input required value={referencia} maxLength={36} pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
            onChange={e => setReferencia(e.target.value)} />
        </label>
        <button type="submit">Consultar devoluciones</button>
      </fieldset>
    </form>
    {ocupado && <p role="status">Procesando devolución…</p>}
    {aviso && <p role="status">{aviso}</p>}
    {error && <p role="alert">{error}</p>}
    {intento && <p>Operación por confirmar para el despacho {intento.despacho}.{" "}
      <button type="button" disabled={ocupado || !(intento.retorno ? responsable : farmacia)}
        onClick={() => void ejecutar(() => registrar(intento))}>Reintentar la misma operación</button>
    </p>}
    {vista && <article key={revision}>
      <h3>Despacho {vista.id}</h3>
      <p>Ubicación de cuarentena <strong>{vista.detalle.ubicacion}</strong></p>
      <h4>Lotes del despacho</h4>
      {vista.detalle.salidas.map(s => <details key={JSON.stringify([s.lineaId,s.lote])}>
        <summary>Línea {s.lineaId} · {s.productoId} · lote {s.lote} · {s.retornables} de {s.entregadas} retornables</summary>
        {farmacia && !intento && s.retornables > 0 && <form className="form-inventario" onSubmit={e => enviar(e,vista.id,s)}>
          <fieldset disabled={ocupado}><legend>Registrar devolución</legend>
            <div className="campos-inventario">
              <label>Unidades devueltas<input type="number" name="unidades" min={1} max={Math.min(s.retornables,1_000_000)} required /></label>
              <label>Origen del retorno<input name="origen" required maxLength={240} /></label>
              <label>Causa<input name="causa" maxLength={240} /></label>
              <label>Evidencia de conservación<input name="evidencia" maxLength={240} /></label>
            </div>
            <button type="submit">Recibir en cuarentena</button>
          </fieldset>
        </form>}
      </details>)}
      <h4>Devoluciones registradas</h4>
      {!vista.detalle.devoluciones.length && <p>Este despacho aún no tiene devoluciones.</p>}
      {vista.detalle.devoluciones.map(r => {
        const liberadas = r.evaluaciones.reduce((n,e) => n + (e.decision === "liberar" ? e.unidades : 0), 0);
        const rechazadas = r.evaluaciones.reduce((n,e) => n + (e.decision === "rechazar" ? e.unidades : 0), 0);
        const pendientes = r.unidades - liberadas - rechazadas;
        return <section className="despacho-panel" key={r.id} aria-label={"Devolución " + r.id}>
          <h5>Línea {r.lineaId} · lote {r.lote}</h5>
          <p>{r.unidades} recibidas · {liberadas} liberadas · {rechazadas} rechazadas en cuarentena · {pendientes} en evaluación</p>
          <p>Origen {r.origen} · Causa {r.causa ?? "por documentar"} · Evidencia {r.evidencia ?? "por documentar"}</p>
          <p>Constancia {r.id} · Recibida por {r.actorId}</p>
          {!!r.evaluaciones.length && <ul>{r.evaluaciones.map(e => <li key={e.id}>
            {decisiones[e.decision]} · {e.unidades} unidades · {e.actorId} · {e.motivo} · Evidencia {e.evidencia}{e.causa && " · Causa " + e.causa}
          </li>)}</ul>}
          {responsable && !intento && pendientes > 0 && <form className="form-inventario" onSubmit={e => enviar(e,vista.id,undefined,r.id)}>
            <fieldset disabled={ocupado}><legend>Evaluar unidades de esta devolución</legend>
              <div className="campos-inventario">
                <label>Unidades a evaluar<input type="number" name="unidades" min={1} max={pendientes} required /></label>
                <label>Decisión<select name="decision" defaultValue="" required>
                  <option value="" disabled>Selecciona la decisión</option>
                  {Object.entries(decisiones).map(([v,t]) => <option key={v} value={v}>{t}</option>)}
                </select></label>
                {!r.causa && <label>Causa de devolución<input name="causa" maxLength={240} /></label>}
                <label>Motivo de evaluación<input name="motivo" required maxLength={240} /></label>
                <label>Evidencia revisada<input name="evidencia" required maxLength={240} /></label>
              </div>
              <button type="submit">Registrar evaluación</button>
            </fieldset>
          </form>}
        </section>;
      })}
    </article>}
  </section>;
}
