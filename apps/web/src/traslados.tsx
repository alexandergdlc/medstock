import { useRef, useState, type FormEvent } from "react";

type Lote = {
  productoId: string; lote: string; expedidas: number;
  aceptadas: number; danadas: number; ajustadas: number; enTransito: number;
};
type Propuesta = { productoId: string; lote: string; unidades: number; motivo: string; evidencia: string };
type Faltante = Propuesta & { id: string; solicitanteId: string; aprobadorId: string | null; aprobadoEn: string | null };
type Traslado = {
  id: string; estado: string; sedeOrigenId: string; sedeDestinoId: string;
  ubicacionOrigenId: string; ubicacionDestinoId: string;
  lineas: { productoId: string; unidades: number }[]; transito: Lote[]; faltantes: Faltante[];
};
type Recepcion = { productoId: string; lote: string; aceptadas: number; danadas: number; observacion: string | null };
type Intento = { id: string; clave: string } & (
  { operacion: "expedicion" } | { operacion: "recepciones"; lineas: Recepcion[] } |
  { operacion: "faltantes"; propuesta: Propuesta } | { operacion: "aprobar"; faltante: string }
);
const acciones = {
  expedicion: "Expedición registrada.", recepciones: "Recepción registrada.",
  faltantes: "Faltante registrado y pendiente de aprobación.", aprobar: "Ajuste de tránsito aprobado.",
};

const estados: Record<string, string> = {
  solicitado: "Solicitado", autorizado: "Autorizado", en_transito: "En tránsito", recibido: "Recibido", conciliado: "Conciliado con ajuste",
};
const errores: Record<string, string> = {
  STOCK_INSUFICIENTE: "El stock libre no alcanza para expedir el total autorizado.",
  TRANSITO_INSUFICIENTE: "El saldo en tránsito cambió. Actualiza el traslado y revisa las cantidades.",
  LOTE_NO_ELEGIBLE: "Uno de los lotes ya no puede ingresar como utilizable. Revisa su condición.",
  FALTANTE_REQUIERE_OTRO_APROBADOR: "La aprobación corresponde a otro responsable autorizado.",
  TRASLADO_YA_EXPEDIDO: "La expedición ya está registrada. Actualiza el traslado.",
};

class ErrorTraslado extends Error {
  constructor(readonly estado: number, mensaje: string) { super(mensaje); }
}

export function Traslados({ sede, token, actor, operador, aprobador, actualizarStock }: {
  sede: string; token: string; actor: string; operador: boolean; aprobador: boolean; actualizarStock: () => void;
}) {
  const base = "/api/sedes/" + encodeURIComponent(sede) + "/traslados/";
  const llave = "medstock.traslado/" + actor + "/" + sede;
  const [intento, setIntento] = useState<Intento | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(llave) ?? "null"); } catch { return null; }
  });
  const [referencia, setReferencia] = useState(intento?.id ?? "");
  const [detalle, setDetalle] = useState<Traslado | null>(null);
  const [revision, setRevision] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const enCurso = useRef(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const pendientes = detalle?.transito.filter(l => l.enTransito > 0) ?? [];

  async function pedir(id: string, operacion?: Intento) {
    const headers = new Headers({ Authorization: "Bearer " + token });
    if (operacion) headers.set("Idempotency-Key", operacion.clave);
    const cuerpo = operacion?.operacion === "recepciones" ? { lineas: operacion.lineas }
      : operacion?.operacion === "faltantes" ? operacion.propuesta : undefined;
    if (cuerpo) headers.set("Content-Type", "application/json");
    const segmento = operacion?.operacion === "aprobar" ? "faltantes/" + operacion.faltante + "/aprobacion" : operacion?.operacion;
    const respuesta = await fetch(base + encodeURIComponent(id) + (segmento ? "/" + segmento : ""), {
      method: operacion ? "POST" : "GET", headers, signal: AbortSignal.timeout(15000),
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    if (respuesta.ok) return respuesta.json();
    const fallo = await respuesta.json().catch(() => null);
    throw new ErrorTraslado(respuesta.status, errores[fallo?.codigo] ?? (
      respuesta.status === 401 ? "Vuelve a iniciar sesión." :
      respuesta.status === 403 ? "El traslado no está disponible para esta sede o tu cuenta no tiene permiso." :
      "No se pudo completar la operación del traslado."));
  }

  async function ejecutar(accion: () => Promise<void>) {
    if (enCurso.current) return;
    enCurso.current = true;
    setOcupado(true);
    setError("");
    setAviso("");
    try { await accion(); }
    catch (fallo) { setError(fallo instanceof ErrorTraslado ? fallo.message : "No se recibió una respuesta de MedStock."); }
    finally { enCurso.current = false; setOcupado(false); }
  }

  async function consultar(id: string) {
    setDetalle(await pedir(id));
    setReferencia(id);
    setRevision(n => n + 1);
  }

  function limpiarIntento() {
    sessionStorage.removeItem(llave);
    setIntento(null);
  }

  async function registrar(operacion: Intento) {
    sessionStorage.setItem(llave, JSON.stringify(operacion));
    setIntento(operacion);
    try {
      await pedir(operacion.id, operacion);
    } catch (fallo) {
      if (fallo instanceof ErrorTraslado && [400, 409, 422].includes(fallo.estado)) limpiarIntento();
      throw fallo;
    }
    limpiarIntento();
    if (operacion.operacion === "expedicion" || operacion.operacion === "recepciones") actualizarStock();
    setDetalle(null);
    setAviso(acciones[operacion.operacion]);
    await consultar(operacion.id);
  }

  function recibir(evento: FormEvent<HTMLFormElement>, id: string) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const lineas = pendientes.map(({ productoId, lote }, i) => ({
      productoId, lote, aceptadas: Number(datos.get("aceptadas-" + i)),
      danadas: Number(datos.get("danadas-" + i)),
      observacion: String(datos.get("observacion-" + i) ?? "").trim() || null,
    }));
    if (lineas.some((l, i) => l.aceptadas + l.danadas > pendientes[i].enTransito || (l.danadas > 0 && !l.observacion))) {
      setError("Respeta el saldo de cada lote e indica una observación cuando haya unidades dañadas.");
      return;
    }
    const recibidas = lineas.filter(l => l.aceptadas + l.danadas > 0);
    if (!recibidas.length || recibidas.length > 100) {
      setError("Indica cantidades para recibir entre 1 y 100 lotes por operación.");
      return;
    }
    void ejecutar(() => registrar({ id, operacion: "recepciones", clave: crypto.randomUUID(), lineas: recibidas }));
  }

  return <section className="inventario" aria-labelledby="titulo-traslados">
    <h2 id="titulo-traslados">Traslados</h2>
    <form className="form-inventario" onSubmit={e => {
      e.preventDefault();
      void ejecutar(async () => { setDetalle(null); await consultar(referencia.trim().toLowerCase()); });
    }}>
      <fieldset disabled={ocupado}>
        <label>Referencia del traslado
          <input required value={referencia} maxLength={36} pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
            onChange={e => setReferencia(e.target.value)} />
        </label>
        <button type="submit">Consultar traslado</button>
      </fieldset>
    </form>
    {ocupado && <p role="status">Procesando traslado…</p>}
    {aviso && <p role="status">{aviso}</p>}
    {error && <p role="alert">{error}</p>}
    {intento && <p>Hay una operación por confirmar para {intento.id}.{" "}
      <button type="button" disabled={ocupado || (intento.operacion === "aprobar" ? !aprobador : !operador && !aprobador)} onClick={() => void ejecutar(() => registrar(intento))}>
        Reintentar la misma operación
      </button>
    </p>}
    {detalle && <article>
      <h3>{estados[detalle.estado] ?? detalle.estado}</h3>
      <p>Referencia <strong>{detalle.id}</strong></p>
      <dl>
        <dt>Origen</dt><dd>{detalle.sedeOrigenId} / {detalle.ubicacionOrigenId}</dd>
        <dt>Destino</dt><dd>{detalle.sedeDestinoId} / {detalle.ubicacionDestinoId}</dd>
      </dl>
      {detalle.transito.length ? <>
        <p><strong>{pendientes.reduce((total, l) => total + l.enTransito, 0)}</strong> unidades en tránsito</p>
        <div className="tabla-inventario" role="region" aria-label="Tránsito por lote" tabIndex={0}>
          <table><thead><tr>{["Producto", "Lote", "Expedidas", "Aceptadas", "Dañadas", "Faltantes aprobadas", "En tránsito"].map(t =>
            <th scope="col" key={t}>{t}</th>)}</tr></thead>
            <tbody>{detalle.transito.map(l => <tr key={JSON.stringify([l.productoId, l.lote])}>
              <td>{l.productoId}</td><th scope="row">{l.lote}</th><td>{l.expedidas}</td>
              <td>{l.aceptadas}</td><td>{l.danadas}</td><td>{l.ajustadas ?? 0}</td><td><strong>{l.enTransito}</strong></td>
            </tr>)}</tbody>
          </table>
        </div>
      </> : <ul>{detalle.lineas.map(l => <li key={l.productoId}>{l.productoId} · {l.unidades} unidades</li>)}</ul>}
      {operador && !intento && detalle.estado === "autorizado" && sede === detalle.sedeOrigenId &&
        <button type="button" disabled={ocupado} onClick={() => void ejecutar(() => registrar({
          id: detalle.id, operacion: "expedicion", clave: crypto.randomUUID(),
        }))}>Expedir total autorizado</button>}
      {operador && !intento && pendientes.length > 0 && sede === detalle.sedeDestinoId &&
        <form key={revision} className="form-inventario" onSubmit={e => recibir(e, detalle.id)}>
          <h4>Recibir por lote</h4>
          <p>Las unidades dañadas ingresan en cuarentena. Las unidades sin registrar siguen en tránsito.</p>
          {pendientes.map((l, i) => <fieldset key={JSON.stringify([l.productoId, l.lote])} disabled={ocupado}>
            <legend>{l.productoId} · lote {l.lote} · {l.enTransito} en tránsito</legend>
            <div className="campos-inventario">
              <label>Aceptadas<input name={"aceptadas-" + i} type="number" defaultValue={0} min={0} max={Math.min(l.enTransito, 1_000_000)} step={1} required /></label>
              <label>Dañadas<input name={"danadas-" + i} type="number" defaultValue={0} min={0} max={Math.min(l.enTransito, 1_000_000)} step={1} required /></label>
              <label>Observación de daños<input name={"observacion-" + i} maxLength={240} /></label>
            </div>
          </fieldset>)}
          <button type="submit" disabled={ocupado}>Registrar recepción</button>
        </form>}
      {sede === detalle.sedeDestinoId && (operador || aprobador) && !intento && pendientes.length > 0 &&
        <details>
          <summary>Registrar faltante por lote</summary>
          {pendientes.map(l => <form key={JSON.stringify([l.productoId, l.lote, revision])} className="form-inventario" onSubmit={e => {
            e.preventDefault();
            const datos = new FormData(e.currentTarget);
            const motivo = String(datos.get("motivo")).trim();
            const evidencia = String(datos.get("evidencia")).trim();
            if (!motivo || !evidencia) {
              setError("Indica un motivo y una referencia de evidencia.");
              return;
            }
            void ejecutar(() => registrar({
              id: detalle.id, operacion: "faltantes", clave: crypto.randomUUID(),
              propuesta: { productoId: l.productoId, lote: l.lote, unidades: Number(datos.get("unidades")), motivo, evidencia },
            }));
          }}>
            <fieldset disabled={ocupado}>
              <legend>{l.productoId} · lote {l.lote}</legend>
              <div className="campos-inventario">
                <label>Unidades faltantes<input name="unidades" type="number" min={1} max={Math.min(l.enTransito, 1_000_000)} step={1} required /></label>
                <label>Motivo<input name="motivo" maxLength={240} required /></label>
                <label>Referencia de evidencia<input name="evidencia" maxLength={240} required /></label>
              </div>
              <button type="submit">Registrar faltante</button>
            </fieldset>
          </form>)}
        </details>}
      {!!detalle.faltantes?.length && <section aria-label="Constancias de faltantes">
        <h4>Constancias de faltantes</h4>
        {detalle.faltantes.map(f => {
          const vigente = pendientes.some(l => l.productoId === f.productoId && l.lote === f.lote && l.enTransito >= f.unidades);
          return <div key={f.id}>
            <p><strong>{f.productoId} · lote {f.lote} · {f.unidades} unidades</strong></p>
            <p>{f.motivo} · Evidencia {f.evidencia}</p>
            <p>Constancia {f.id} · Registrada por {f.solicitanteId}</p>
            <p>{f.aprobadorId ? "Aprobada por " + f.aprobadorId : vigente ? "Pendiente de aprobación" : "Saldo insuficiente para aprobar"}</p>
            {aprobador && sede === detalle.sedeDestinoId && !intento && !f.aprobadorId && vigente && f.solicitanteId !== actor &&
              <button type="button" disabled={ocupado} onClick={() => void ejecutar(() => registrar({
                id: detalle.id, operacion: "aprobar", clave: crypto.randomUUID(), faltante: f.id,
              }))}>Aprobar ajuste de {f.unidades} unidades del lote {f.lote}</button>}
          </div>;
        })}
      </section>}
    </article>}
  </section>;
}
