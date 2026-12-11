import { Reservas, type ReservaActiva } from "./reservas";
import { Despacho } from "./despacho";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

type Opcion = { id: string; nombre: string };
type Producto = { id: string; descripcion: string };
type Linea = {
  lineaId: number; productoId: string; solicitadas: number; autorizadas: number; rechazadas: number; porDecidir: number; entregadas: number; autorizadasPendientes: number;
};
type Solicitud = { id: string; version: number; solicitanteId?: string; lineas: Linea[] };
type Borrador = { id: number; productoId: string; unidadesSolicitadas: number };
const cantidades = { type: "number", min: 1, max: 1_000_000, step: 1, required: true };

async function enviar<T>(ruta: string, token: string, datos?: unknown, signal?: AbortSignal): Promise<T> {
  const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  const respuesta = await fetch(ruta, { headers, signal, method: datos ? "POST" : "GET", body: datos ? JSON.stringify(datos) : undefined });
  if (respuesta.ok) return respuesta.json() as Promise<T>;
  const error = await respuesta.json().catch(() => null);
  const mensajes: Record<string, string> = {
    VERSION_OBSOLETA: "La solicitud cambió. Consúltala de nuevo antes de autorizar.",
    MOTIVO_REQUERIDO: "Indica el motivo de cada rechazo.",
    SALDO_POR_DECIDIR_INSUFICIENTE: "Las cantidades superan el saldo por decidir.",
    LINEA_DUPLICADA: "Usa una sola línea por producto.",
    PRODUCTO_NO_DISPONIBLE: "Hay un producto que ya no está disponible.",
    DECISION_VACIA: "Ingresa una cantidad para autorizar o rechazar.",
    UBICACION_INVALIDA: "La ubicación elegida ya no está activa.",
  };
  throw new Error(mensajes[error?.codigo] ?? (respuesta.status === 403 ? "Tu cuenta no tiene acceso a esta solicitud o servicio."
    : respuesta.status === 401 ? "Vuelve a iniciar sesión." : respuesta.status < 500
      ? "Revisa los datos ingresados." : "No se pudo conectar con MedStock."));
}

export function Solicitudes({ sede, token, roles, ubicaciones, actor, actualizarStock }: {
  sede: string; token: string; roles: string[]; ubicaciones: Opcion[]; actor: string; actualizarStock: () => void;
}) {
  const solicita = roles.includes("solicitante");
  const autoriza = roles.some(rol => rol === "farmacia" || rol === "responsable_farmaceutico");
  const [servicios, setServicios] = useState<Opcion[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [cargando, setCargando] = useState(solicita);
  const [errorCatalogo, setErrorCatalogo] = useState("");
  const [revision, actualizar] = useState(0);
  const [nueva, setNueva] = useState(false);
  const [lineas, setLineas] = useState<Borrador[]>([{ id: 0, productoId: "", unidadesSolicitadas: 1 }]);
  const contador = useRef(1);
  const [referencia, setReferencia] = useState("");
  const [reservaElegida, elegirReserva] = useState<ReservaActiva | null>(null);
  const [actual, setActual] = useState<Solicitud | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const base = "/api/sedes/" + encodeURIComponent(sede);
  const ruta = base + "/solicitudes";

  useEffect(() => {
    if (!solicita) return;
    const control = new AbortController();
    setCargando(true);
    setErrorCatalogo("");
    async function preparar() {
      const lista = await enviar<{ servicios: Opcion[] }>(ruta, token, undefined, control.signal);
      const catalogo: Producto[] = [];
      if (lista.servicios.length) {
        let cursor: string | null = null;
        do {
          const pagina: { items: Producto[]; siguiente: string | null } = await enviar(
            base + "/catalogo" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""), token, undefined, control.signal,
          );
          catalogo.push(...pagina.items);
          cursor = pagina.siguiente;
        } while (cursor);
      }
      if (!control.signal.aborted) {
        setServicios(lista.servicios);
        setProductos(catalogo);
      }
    }
    void preparar().catch(fallo => {
      if (!control.signal.aborted) setErrorCatalogo(fallo.message);
    }).finally(() => {
      if (!control.signal.aborted) setCargando(false);
    });
    return () => control.abort();
  }, [solicita, ruta, base, token, revision]);

  async function operar(operacion: () => Promise<void>) {
    setOcupado(true);
    setError("");
    setAviso("");
    try { await operacion(); }
    catch (fallo) { setError(fallo instanceof Error ? fallo.message : "No se pudo completar la operación."); }
    finally { setOcupado(false); }
  }

  function crear(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const servicioDestinoId = datos.get("servicio");
    void operar(async () => {
      const creada = await enviar<Solicitud>(ruta, token, {
        servicioDestinoId, lineas: lineas.map(({ productoId, unidadesSolicitadas }) => ({ productoId, unidadesSolicitadas })),
      });
      setReferencia(creada.id);
      setActual(creada);
      setNueva(false);
      setLineas([{ id: 0, productoId: "", unidadesSolicitadas: 1 }]);
      setAviso("Solicitud registrada.");
    });
  }

  function consultar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const id = referencia.trim();
    setActual(null);
    elegirReserva(null);
    void operar(async () => setActual(await enviar<Solicitud>(ruta + "/" + encodeURIComponent(id), token)));
  }

  function decidir(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!actual) return;
    const datos = new FormData(evento.currentTarget);
    const pendientes = actual.lineas.filter(l => l.porDecidir);
    const decisiones = pendientes.map(l => ({
      lineaId: l.lineaId, unidadesAAutorizar: Number(datos.get("autorizar-" + l.lineaId)),
      unidadesARechazar: Number(datos.get("rechazar-" + l.lineaId)),
      motivoRechazo: String(datos.get("motivo-" + l.lineaId)).trim(),
    })).filter(l => l.unidadesAAutorizar || l.unidadesARechazar);
    void operar(async () => {
      if (!decisiones.length) throw new Error("Ingresa al menos una cantidad para decidir.");
      const resultado = await enviar<Solicitud>(ruta + "/" + actual.id + "/autorizaciones", token, {
        versionSolicitud: actual.version, ubicacionOrigenId: datos.get("origen"), lineas: decisiones,
      });
      setActual({ ...actual, version: resultado.version, lineas: resultado.lineas });
      setAviso("Autorización registrada.");
    });
  }

  function cambiar(id: number, cambios: Partial<Borrador>) {
    setLineas(actuales => actuales.map(l => l.id === id ? { ...l, ...cambios } : l));
  }

  function actualizarSolicitud(id: string) {
    actualizarStock();
    void enviar<Solicitud>(ruta + "/" + id, token).then(
      siguiente => setActual(vigente => vigente?.id === siguiente.id && vigente.version <= siguiente.version ? siguiente : vigente),
      () => setError("Actualiza el seguimiento para consultar los saldos vigentes."),
    );
  }

  if (!solicita && !autoriza) return null;
  return <section className="inventario solicitudes" aria-labelledby="titulo-solicitudes">
    <div className="cabecera-inventario">
      <h2 id="titulo-solicitudes">Solicitudes de {sede}</h2>
      {solicita && <button type="button" aria-expanded={nueva} disabled={ocupado}
        onClick={() => setNueva(!nueva)}>{nueva ? "Cerrar nueva solicitud" : "Nueva solicitud"}</button>}
    </div>
    {aviso && <p role="status">{aviso}</p>}
    {error && <p role="alert">{error}</p>}
    {nueva && cargando && <p role="status">Cargando servicios y productos…</p>}
    {nueva && errorCatalogo && <p role="alert">{errorCatalogo} <button type="button" onClick={() => actualizar(n => n + 1)}>Reintentar</button></p>}
    {nueva && !cargando && !errorCatalogo && (!servicios.length || !productos.length) &&
      <p>{!servicios.length ? "Tu cuenta no tiene servicios de destino asignados." : "El catálogo está vacío."}</p>}
    {nueva && !cargando && !errorCatalogo && servicios.length > 0 && productos.length > 0 &&
      <form className="form-inventario" onSubmit={crear}>
        <fieldset disabled={ocupado}><legend>Nueva solicitud</legend>
          <label htmlFor="solicitud-servicio">Servicio de destino</label>
          <select id="solicitud-servicio" name="servicio" defaultValue="" required>
            <option value="">Selecciona un servicio</option>
            {servicios.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
          {lineas.map((l, i) => <div className="campos-inventario linea-solicitud" key={l.id}>
            <div><label htmlFor={"solicitud-producto-" + l.id}>Producto {i + 1}</label>
              <select id={"solicitud-producto-" + l.id} value={l.productoId} required onChange={e => cambiar(l.id, { productoId: e.target.value })}>
                <option value="">Selecciona un producto</option>
                {productos.map(p => <option key={p.id} value={p.id}>{p.descripcion} ({p.id})</option>)}
              </select></div>
            <label>Unidades solicitadas {i + 1}<input {...cantidades} value={l.unidadesSolicitadas || ""}
              onChange={e => cambiar(l.id, { unidadesSolicitadas: e.target.valueAsNumber })} /></label>
            {lineas.length > 1 && <button type="button" onClick={() => setLineas(lineas.filter(f => f.id !== l.id))}>Quitar línea {i + 1}</button>}
          </div>)}
          <div className="acciones-inventario">
            <button type="button" disabled={lineas.length >= 25}
              onClick={() => setLineas([...lineas, { id: contador.current++, productoId: "", unidadesSolicitadas: 1 }])}>Agregar producto</button>
            <button className="confirmar-inventario" type="submit">Registrar solicitud</button>
          </div>
        </fieldset>
      </form>}
    <form className="form-inventario" onSubmit={consultar}>
      <fieldset disabled={ocupado}><legend>Seguimiento</legend>
        <label htmlFor="solicitud-referencia">Referencia de solicitud</label>
        <input id="solicitud-referencia" required value={referencia} maxLength={36} onChange={e => setReferencia(e.target.value)} />
        <button type="submit">Consultar solicitud</button>
      </fieldset>
    </form>
    {actual && <>
      <p className="referencia-solicitud">Referencia <strong>{actual.id}</strong> · Versión {actual.version}</p>
      <div className="tabla-inventario" tabIndex={0} role="region" aria-label="Cantidades por línea">
        <table><thead><tr><th>Producto</th><th>Solicitadas</th><th>Autorizadas</th><th>Rechazadas</th><th>Por decidir</th><th>Entregadas</th><th>Autorizadas pendientes</th></tr></thead>
          <tbody>{actual.lineas.map(l => <tr key={l.lineaId}>
            <th scope="row">{productos.find(p => p.id === l.productoId)?.descripcion ?? l.productoId}</th>
            <td>{l.solicitadas}</td><td>{l.autorizadas}</td><td>{l.rechazadas}</td><td>{l.porDecidir}</td><td>{l.entregadas}</td><td>{l.autorizadasPendientes}</td>
          </tr>)}</tbody></table>
      </div>
      {autoriza && actual.lineas.some(l => l.porDecidir > 0) && <form key={actual.id + ":" + actual.version} className="form-inventario decision-solicitud" onSubmit={decidir}>
        <fieldset disabled={ocupado}><legend>Decisión por línea</legend>
          <label htmlFor="solicitud-origen">Ubicación de origen</label>
          <select id="solicitud-origen" name="origen" required defaultValue="">
            <option value="">Selecciona una ubicación</option>
            {ubicaciones.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}
          </select>
          {actual.lineas.filter(l => l.porDecidir > 0).map(l => <fieldset key={l.lineaId} className="linea-solicitud">
            <legend>{l.productoId} · {l.porDecidir} por decidir</legend>
            <div className="campos-inventario">
              <label>Autorizar línea {l.lineaId}<input {...cantidades} name={"autorizar-" + l.lineaId}
                min={0} max={l.porDecidir} defaultValue={0} /></label>
              <label>Rechazar línea {l.lineaId}<input {...cantidades} name={"rechazar-" + l.lineaId}
                min={0} max={l.porDecidir} defaultValue={0} /></label>
              <label>Motivo de rechazo de línea {l.lineaId}<input name={"motivo-" + l.lineaId} maxLength={240} /></label>
            </div>
          </fieldset>)}
          <button className="confirmar-inventario" type="submit" disabled={!ubicaciones.length}>Guardar decisión</button>
        </fieldset>
      </form>}
      {autoriza && <Reservas key={actual.id} ruta={ruta + "/" + actual.id + "/reservas"} token={token}
        actor={actor} farmacia={roles.includes("farmacia")} responsable={roles.includes("responsable_farmaceutico")}
        solicitud={actual} elegida={reservaElegida} elegir={elegirReserva} actualizar={() => actualizarSolicitud(actual.id)} />}
      {roles.includes("farmacia") && <Despacho key={actual.id + "/" + (reservaElegida?.reservaId ?? "libre")}
        ruta={ruta + "/" + actual.id} token={token} actor={actor} solicitud={actual} ubicaciones={ubicaciones}
        reserva={reservaElegida} actualizar={() => actualizarSolicitud(actual.id)} />}
    </>}
  </section>;
}
