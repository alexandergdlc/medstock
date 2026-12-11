import { useEffect, useState, type FormEvent } from "react";

type Guia = { id: string; titulo: string; version: string; enlace: string; pantalla: string; pasos: string[] };
type Catalogo = { guias: Guia[]; consulta: boolean };
type Respuesta = { modo: "ia"; fuente: Guia; destacado: number }
  | { modo: "estatica"; motivo: string; fuente: Guia }
  | { modo: "sin_fuente"; motivo: string };

export function Ayuda({ sede, token, roles }: {
  sede: string; token: string; roles: { id: string; nombre: string }[];
}) {
  const [abierta, setAbierta] = useState(false);
  const [preferido, setPreferido] = useState("");
  const rol = roles.find(r => r.id === preferido)?.id ?? roles[0]?.id;
  if (!rol) return null;

  return <section className="ayuda" aria-labelledby="titulo-ayuda">
    <h2 id="titulo-ayuda">Ayuda</h2>
    <button type="button" aria-expanded={abierta} aria-controls="contenido-ayuda"
      onClick={() => setAbierta(!abierta)}>{abierta ? "Cerrar ayuda" : "Abrir ayuda y guías"}</button>
    <div id="contenido-ayuda" hidden={!abierta}>
      {abierta && <>
        <label htmlFor="rol-ayuda">Rol de consulta</label>
        <select id="rol-ayuda" value={rol} onChange={evento => setPreferido(evento.target.value)}>
          {roles.map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}
        </select>
        <ConsultaAyuda key={rol} token={token}
          ruta={"/api/sedes/" + encodeURIComponent(sede) + "/ayuda"} rol={rol} />
      </>}
    </div>
  </section>;
}

function ConsultaAyuda({ token, ruta, rol }: { token: string; ruta: string; rol: string }) {
  const [catalogo, setCatalogo] = useState<Catalogo>();
  const [fallo, setFallo] = useState("");
  const [pregunta, setPregunta] = useState("");
  const [pantalla, setPantalla] = useState("");
  const [respuesta, setRespuesta] = useState<Respuesta>();
  const [ocupado, setOcupado] = useState(false);
  const [reporte, setReporte] = useState<"pendiente" | "enviado" | "fallo">();
  const [revision, setRevision] = useState(0);
  const ambito = "?rol=" + encodeURIComponent(rol);
  const headers = { Authorization: "Bearer " + token };

  useEffect(() => {
    const control = new AbortController();
    setCatalogo(undefined);
    setFallo("");
    setRespuesta(undefined);
    setPregunta("");
    setOcupado(false);
    fetch(ruta + ambito, { headers: { Authorization: "Bearer " + token }, signal: control.signal })
      .then(async r => {
        if (!r.ok) throw new Error("Acceso a guías no disponible.");
        const datos: Catalogo = await r.json();
        if (!control.signal.aborted) setCatalogo(datos);
      }).catch(() => {
        if (!control.signal.aborted) setFallo("No se pudieron cargar las guías para este rol.");
      });
    return () => control.abort();
  }, [ruta, ambito, token, revision]);

  async function consultar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!pregunta.trim() || ocupado) return;
    setOcupado(true);
    setFallo("");
    setRespuesta(undefined);
    setReporte(undefined);
    try {
      const r = await fetch(ruta + ambito, {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ pregunta: pregunta.trim(), pantalla }),
      });
      if (!r.ok) throw new Error("Consulta no disponible.");
      setRespuesta(await r.json());
      setPregunta("");
    } catch {
      setFallo("No se pudo consultar el asistente. Puedes seguir con las guías de este rol.");
    } finally {
      setOcupado(false);
    }
  }

  async function reportar(fuente: Guia) {
    setReporte("pendiente");
    try {
      const r = await fetch(ruta + "/reporte" + ambito, {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ guia: fuente.id, version: fuente.version }),
      });
      setReporte(r.ok ? "enviado" : "fallo");
    } catch {
      setReporte("fallo");
    }
  }

  if (!catalogo) return fallo
    ? <><p role="alert">{fallo}</p><button type="button" onClick={() => setRevision(n => n + 1)}>Reintentar guías</button></>
    : <p role="status">Cargando guías…</p>;

  const pantallas = [...new Set(catalogo.guias.map(g => g.pantalla))];
  return <>
    {catalogo.consulta && <form onSubmit={consultar}>
      <label htmlFor="pantalla-ayuda">Pantalla</label>
      <select id="pantalla-ayuda" value={pantalla} onChange={e => setPantalla(e.target.value)}>
        <option value="">Todas las pantallas de este rol</option>
        {pantallas.map(p => <option key={p}>{p}</option>)}
      </select>
      <label htmlFor="pregunta-ayuda">Pregunta sobre el uso de MedStock</label>
      <input id="pregunta-ayuda" value={pregunta} maxLength={320} aria-describedby="alcance-ayuda"
        required onChange={e => setPregunta(e.target.value)} />
      <p id="alcance-ayuda">Consulta procedimientos. Evita incluir datos de pacientes, credenciales o información de operaciones.</p>
      <button type="submit" disabled={ocupado || !pregunta.trim()}>Consultar ayuda</button>
    </form>}
    {ocupado && <p role="status">Consultando ayuda…</p>}
    {fallo && <p role="alert">{fallo}</p>}
    {respuesta && <div className="respuesta-ayuda" aria-live="polite">
      {respuesta.modo === "sin_fuente" ? <p>No hay una respuesta respaldada por las guías de este rol. Revisa las guías disponibles.</p>
        : <>
          <p><strong>{respuesta.modo === "ia" ? "Ayuda generada con IA" : "Consulta atendida con una guía estática"}</strong></p>
          <p>Fuente <a href={respuesta.fuente.enlace} onClick={() => {
            const destino = document.getElementById("guia-" + respuesta.fuente.id);
            if (destino instanceof HTMLDetailsElement) destino.open = true;
          }}>{respuesta.fuente.titulo} · v{respuesta.fuente.version}</a></p>
          <ol>{respuesta.fuente.pasos.map((paso, i) => <li key={paso}>
            {respuesta.modo === "ia" && i + 1 === respuesta.destacado ? <strong>{paso}</strong> : paso}
          </li>)}</ol>
          {respuesta.modo === "ia" && (reporte === "enviado"
            ? <p role="status">Reporte enviado.</p>
            : <button type="button" disabled={reporte === "pendiente"}
                onClick={() => void reportar(respuesta.fuente)}>Reportar respuesta incorrecta</button>)}
          {reporte === "fallo" && <p role="alert">No se pudo enviar el reporte. Puedes reintentar.</p>}
        </>}
    </div>}
    <h3>Guías de este rol</h3>
    {catalogo.guias.map(guia => <details id={"guia-" + guia.id} key={guia.id}>
      <summary>{guia.titulo}</summary>
      <p>{guia.pantalla} · v{guia.version}</p>
      <ol>{guia.pasos.map(paso => <li key={paso}>{paso}</li>)}</ol>
    </details>)}
  </>;
}
