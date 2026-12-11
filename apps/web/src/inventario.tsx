import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

const vistas = ["Existencias", "Catálogo", "Recepción"] as const;
type Vista = typeof vistas[number];
type Producto = {
  id: string; descripcion: string; tipo: string; unidadBase: string; fabricante: string;
  presentaciones: { id: string; factor: number }[];
};
type Saldo = {
  cursor: string; ubicacionId: string; descripcion: string; lote: string;
  vence: string; condicion: string; cantidad: string; elegible?: string; comprometido?: string; disponible: string;
};
type Pagina<T> = { items: T[]; siguiente: string | null };
type Ubicacion = { id: string; nombre: string };
type Linea = {
  productoId: string; presentacionId: string; lote: string; vence: string; cantidad: number; condicion: string;
};
const vacia = { productoId: "", presentacionId: "", lote: "", vence: "", cantidad: 1, condicion: "utilizable" };
const condiciones: Record<string, string> = { utilizable: "Utilizable", cuarentena: "Cuarentena" };

async function solicitar<T>(ruta: string, token: string, opciones: RequestInit = {}): Promise<T> {
  const cabeceras = new Headers(opciones.headers);
  cabeceras.set("Authorization", "Bearer " + token);
  if (opciones.body) cabeceras.set("Content-Type", "application/json");
  const respuesta = await fetch(ruta, { ...opciones, headers: cabeceras });
  if (respuesta.ok) return respuesta.json() as Promise<T>;
  const datos = await respuesta.json().catch(() => null);
  const mensajes: Record<string, string> = {
    PRODUCTO_EXISTENTE: "Ya existe un producto con ese código.",
    PRESENTACION_NO_DISPONIBLE: "La presentación ya no está disponible. Actualiza el catálogo.",
    VENCIMIENTO_CONTRADICTORIO: "Ese lote ya tiene otra fecha de vencimiento.",
    LINEA_DUPLICADA: "Combina las líneas con el mismo producto, lote y condición.",
    UBICACION_INVALIDA: "La ubicación ya no está disponible en esta sede.",
    CLAVE_REUTILIZADA: "Esa clave ya corresponde a otra recepción.",
  };
  throw new Error(respuesta.status === 401 ? "Vuelve a iniciar sesión."
    : respuesta.status === 403 ? "Tu cuenta no tiene permiso en esta sede."
    : mensajes[datos?.codigo] ?? (respuesta.status < 500
      ? "Revisa los datos ingresados." : "MedStock no está disponible. Inténtalo de nuevo."));
}

const id = { required: true, maxLength: 64, pattern: "[a-z0-9\\-]+" };
const entero = { required: true, type: "number", min: 1, max: 1_000_000, step: 1 };

export function Inventario({ sede, token, roles, ubicaciones }: {
  sede: string; token: string; roles: string[]; ubicaciones: Ubicacion[];
}) {
  const gestor = roles.includes("gestor_catalogo");
  const recibe = roles.some(rol => rol === "almacenero" || rol === "farmacia");
  const consulta = roles.some(rol => ["responsable_sede", "almacenero", "solicitante", "farmacia", "responsable_farmaceutico", "auditor"].includes(rol));
  const disponibles = vistas.filter(v => v === "Existencias" ? consulta : v === "Recepción" ? recibe : gestor || consulta);
  const [preferencia, elegir] = useState<Vista>("Existencias");
  const vista = disponibles.includes(preferencia) ? preferencia : disponibles[0];
  const [productos, setProductos] = useState<Producto[]>([]);
  const [saldos, setSaldos] = useState<Saldo[]>([]);
  const [siguiente, setSiguiente] = useState<string | null>(null);
  const [revision, actualizar] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [errorEnvio, setErrorEnvio] = useState("");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [alta, setAlta] = useState(false);
  const [proximaLinea, setProximaLinea] = useState(1);
  const [lineas, setLineas] = useState([{ id: 0, ...vacia }]);
  const intento = useRef<{ cuerpo: string; clave: string } | null>(null);
  const base = "/api/sedes/" + encodeURIComponent(sede);
  const recurso = vista === "Existencias" ? "/existencias" : "/catalogo";

  async function cargar(cursor: string | null, signal: AbortSignal) {
    setCargando(true);
    setError("");
    try {
      const ruta = base + recurso + (cursor ? "?cursor=" + encodeURIComponent(cursor) : "");
      if (vista === "Existencias") {
        const pagina = await solicitar<Pagina<Saldo>>(ruta, token, { signal });
        if (signal.aborted) return;
        setSaldos(anteriores => cursor ? [...anteriores, ...pagina.items] : pagina.items);
        setSiguiente(pagina.siguiente);
      } else {
        const pagina = await solicitar<Pagina<Producto>>(ruta, token, { signal });
        if (signal.aborted) return;
        setProductos(anteriores => cursor ? [...anteriores, ...pagina.items] : pagina.items);
        setSiguiente(pagina.siguiente);
      }
    } catch (fallo) {
      if (!signal.aborted) setError(fallo instanceof Error ? fallo.message : "No se pudo cargar el inventario.");
    } finally {
      if (!signal.aborted) setCargando(false);
    }
  }

  const control = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!vista) return;
    const peticion = new AbortController();
    control.current = peticion;
    setSiguiente(null);
    setSaldos([]);
    // Mantiene las opciones ya cargadas al confirmar una recepción.
    if (vista !== "Recepción") setProductos([]);
    void cargar(null, peticion.signal);
    return () => peticion.abort();
  }, [vista, base, token, revision]);

  function cambiarLinea(clave: number, cambios: Partial<Linea>) {
    setLineas(actuales => actuales.map(l => l.id === clave ? { ...l, ...cambios } : l));
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    const campo = (nombre: string) => String(datos.get(nombre)).trim();
    const recepcion = vista === "Recepción";
    const cuerpo = JSON.stringify(recepcion ? {
      ubicacionId: campo("ubicacion"), procedencia: campo("procedencia"), documento: campo("documento"),
      lineas: lineas.map(({ id: _id, ...linea }) => linea),
    } : {
      id: campo("id"), descripcion: campo("descripcion"), fabricante: campo("fabricante"),
      tipo: campo("tipo"), unidadBase: campo("unidad"),
      presentacion: { id: campo("presentacion"), factor: Number(campo("factor")) },
    });
    if (recepcion && intento.current?.cuerpo !== cuerpo) {
      intento.current = { cuerpo, clave: crypto.randomUUID() };
    }
    setEnviando(true);
    setErrorEnvio("");
    setAviso("");
    try {
      const resultado = await solicitar<{ id: string }>(base + (recepcion ? "/recepciones" : "/catalogo"), token, {
        method: "POST", body: cuerpo,
        headers: recepcion && intento.current ? { "Idempotency-Key": intento.current.clave } : {},
      });
      formulario.reset();
      if (recepcion) {
        setLineas([{ id: 0, ...vacia }]);
        intento.current = null;
        setAviso("Recepción confirmada. Referencia " + resultado.id);
      } else {
        setAlta(false);
        setAviso("Producto registrado.");
        actualizar(n => n + 1);
      }
    } catch (fallo) {
      setErrorEnvio(fallo instanceof Error ? fallo.message : "No se pudo guardar.");
    } finally {
      setEnviando(false);
    }
  }

  if (!vista) return <p>Tu rol en esta sede no tiene acceso al inventario.</p>;
  const filas = vista === "Existencias" ? saldos : productos;
  return <section className="inventario" aria-labelledby="titulo-inventario">
    <h2 id="titulo-inventario">Inventario de {sede}</h2>
    <nav className="vistas-inventario" aria-label="Operaciones de inventario">
      {disponibles.map(v => <button key={v} type="button" disabled={enviando} aria-pressed={vista === v}
        onClick={() => { elegir(v); setAviso(""); setErrorEnvio(""); }}>{v}</button>)}
    </nav>
    <div className="cabecera-inventario">
      <h3>{vista}</h3>
      {vista === "Catálogo" && gestor && <button type="button" aria-expanded={alta} disabled={enviando}
        onClick={() => setAlta(!alta)}>{alta ? "Cerrar formulario" : "Registrar producto"}</button>}
    </div>
    {aviso && <p role="status">{aviso}</p>}
    {errorEnvio && <p role="alert">{errorEnvio}</p>}
    {vista === "Catálogo" && gestor && alta && <form className="form-inventario" onSubmit={guardar}>
      <fieldset disabled={enviando}><legend>Nuevo producto</legend>
        <div className="campos-inventario">
          <label>Código<input name="id" {...id} /></label>
          <label>Tipo<select name="tipo"><option value="medicamento">Medicamento</option><option value="insumo">Insumo</option></select></label>
          <label>Descripción<input name="descripcion" required maxLength={160} /></label>
          <label>Fabricante<input name="fabricante" required maxLength={120} /></label>
          <label>Unidad base<input name="unidad" required maxLength={40} /></label>
          <label>Código de presentación<input name="presentacion" {...id} /></label>
          <label>Unidades base por presentación<input name="factor" {...entero} /></label>
        </div>
        <button type="submit">{enviando ? "Registrando…" : "Guardar producto"}</button>
      </fieldset>
    </form>}
    {error && <p role="alert">{error} <button type="button" onClick={() => actualizar(n => n + 1)}>Reintentar consulta</button></p>}
    {cargando && <p role="status">Cargando {vista === "Recepción" ? "catálogo" : vista.toLowerCase()}…</p>}
    {!cargando && !error && !filas.length && <p>{vista === "Existencias" ? "Aún no hay existencias en esta sede." : "Aún no hay productos en el catálogo."}</p>}
    {vista !== "Recepción" && filas.length > 0 && <div className="tabla-inventario" tabIndex={0} role="region" aria-label={vista}>
      {vista === "Catálogo" ? <table>
        <thead><tr><th>Producto</th><th>Tipo</th><th>Fabricante</th><th>Unidad base</th><th>Presentaciones</th></tr></thead>
        <tbody>{productos.map(p => <tr key={p.id}><th scope="row">{p.descripcion}<small>{p.id}</small></th>
          <td>{p.tipo === "medicamento" ? "Medicamento" : "Insumo"}</td><td>{p.fabricante}</td><td>{p.unidadBase}</td>
          <td>{p.presentaciones.map(pr => pr.id + " × " + pr.factor).join(", ")}</td></tr>)}</tbody>
      </table> : <table>
        <thead><tr><th>Producto</th><th>Ubicación</th><th>Lote</th><th>Vencimiento</th><th>Condición</th><th>Total</th><th>Elegible</th><th>Comprometido</th><th>Libre</th></tr></thead>
        <tbody>{saldos.map(s => <tr key={s.cursor}><th scope="row">{s.descripcion}</th>
          <td>{ubicaciones.find(u => u.id === s.ubicacionId)?.nombre ?? s.ubicacionId}</td><td>{s.lote}</td>
          <td>{s.vence}</td><td>{condiciones[s.condicion] ?? s.condicion}</td><td>{s.cantidad}</td><td>{s.elegible ?? s.disponible}</td><td>{s.comprometido ?? "0"}</td><td>{s.disponible}</td></tr>)}</tbody>
      </table>}
    </div>}
    {siguiente && <button className="mas-inventario" type="button" disabled={cargando || enviando}
      onClick={() => { if (control.current) void cargar(siguiente, control.current.signal); }}>Cargar más {vista === "Existencias" ? "existencias" : "productos"}</button>}
    {vista === "Recepción" && (!ubicaciones.length ? <p>Se necesita una ubicación activa para recibir.</p> : <form className="form-inventario" onSubmit={guardar}>
      <fieldset disabled={enviando}><legend>Datos de recepción</legend>
        <div className="campos-inventario">
          <label><span id="etiqueta-ubicacion">Ubicación</span><select aria-labelledby="etiqueta-ubicacion" name="ubicacion" defaultValue="" required><option value="">Selecciona una ubicación</option>
            {ubicaciones.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}</select></label>
          <label>Procedencia<input name="procedencia" required maxLength={120} /></label>
          <label>Documento<input name="documento" required maxLength={80} /></label>
        </div>
      </fieldset>
      {lineas.map((l, indice) => {
        const presentaciones = productos.find(p => p.id === l.productoId)?.presentaciones ?? [];
        return <fieldset key={l.id} disabled={enviando}><legend>Línea {indice + 1}</legend>
          <div className="campos-inventario">
            <label><span id={"etiqueta-producto-" + l.id}>Producto</span><select aria-labelledby={"etiqueta-producto-" + l.id} value={l.productoId} required onChange={e => cambiarLinea(l.id, { productoId: e.target.value, presentacionId: "" })}>
              <option value="">Selecciona un producto</option>
              {productos.map(p => <option key={p.id} value={p.id}>{p.descripcion} ({p.id})</option>)}</select></label>
            <label><span id={"etiqueta-presentacion-" + l.id}>Presentación</span><select aria-labelledby={"etiqueta-presentacion-" + l.id} value={l.presentacionId} required onChange={e => cambiarLinea(l.id, { presentacionId: e.target.value })}>
              <option value="">Selecciona una presentación</option>
              {presentaciones.map(p => <option key={p.id} value={p.id}>{p.id} × {p.factor}</option>)}</select></label>
            <label>Lote<input value={l.lote} required maxLength={80} onChange={e => cambiarLinea(l.id, { lote: e.target.value })} /></label>
            <label>Vencimiento (AAAA-MM-DD o MM/AAAA)<input value={l.vence} required maxLength={10}
              pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{2}/[0-9]{4}" onChange={e => cambiarLinea(l.id, { vence: e.target.value })} /></label>
            <label>Cantidad de presentaciones<input {...entero} value={l.cantidad || ""} onChange={e => cambiarLinea(l.id, { cantidad: e.target.valueAsNumber })} /></label>
            <label>Condición<select value={l.condicion} onChange={e => cambiarLinea(l.id, { condicion: e.target.value })}>
              {Object.entries(condiciones).map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}</select></label>
          </div>
          {lineas.length > 1 && <button type="button" onClick={() => setLineas(lineas.filter(linea => linea.id !== l.id))}>Quitar línea {indice + 1}</button>}
        </fieldset>;
      })}
      <div className="acciones-inventario">
        <button type="button" disabled={enviando || lineas.length >= 25} onClick={() => {
          setLineas([...lineas, { id: proximaLinea, ...vacia }]);
          setProximaLinea(proximaLinea + 1);
        }}>Agregar línea</button>
        <button type="submit" className="confirmar-inventario" disabled={enviando || !productos.length}>
          {enviando ? "Confirmando…" : "Confirmar recepción"}
        </button>
      </div>
    </form>)}
  </section>;
}
