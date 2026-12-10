import { useState } from "react";
import type { FormEvent } from "react";

type Evento = {
  numeroConstancia: string; solicitudId: string; sedeId: string; ubicacionOrigenId: string;
  actorId: string; confirmadoEn: string; motivo: string;
  lotes: { lineaId: number; productoId: string; lote: string; vence: string; unidades: number }[];
};

export function AuditoriaDespachos({ sede, token, ubicaciones }: {
  sede: string; token: string; ubicaciones: { id: string; nombre: string }[];
}) {
  const [evento, setEvento] = useState<Evento | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  async function consultar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const id = String(new FormData(e.currentTarget).get("constancia")).trim();
    setCargando(true);
    setEvento(null);
    setError("");
    try {
      const ruta = "/api/sedes/" + encodeURIComponent(sede) + "/despachos/" + encodeURIComponent(id) + "/auditoria";
      const respuesta = await fetch(ruta, {
        headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(15000),
      });
      if (respuesta.ok) setEvento(await respuesta.json() as Evento);
      else setError(respuesta.status === 403 ? "La constancia no está disponible para tu cuenta en esta sede."
        : respuesta.status === 401 ? "Vuelve a iniciar sesión para consultar la auditoría."
        : respuesta.status === 404 ? "Revisa el número de constancia." : "No se pudo consultar la auditoría.");
    } catch {
      setError("No se pudo consultar la auditoría.");
    } finally {
      setCargando(false);
    }
  }

  return <section className="inventario" aria-labelledby="titulo-auditoria">
    <h2 id="titulo-auditoria">Auditoría de despachos</h2>
    <form className="form-inventario" onSubmit={consultar}>
      <fieldset disabled={cargando}><legend>Buscar en {sede}</legend>
        <label htmlFor="auditoria-constancia">Número de constancia</label>
        <input id="auditoria-constancia" name="constancia" maxLength={36} required />
        <button type="submit">{cargando ? "Consultando auditoría…" : "Consultar auditoría"}</button>
      </fieldset>
    </form>
    {error && <p role="alert">{error}</p>}
    {evento && <article aria-labelledby="auditoria-evento">
      <h3 id="auditoria-evento">Despacho confirmado</h3>
      <dl className="detalle-auditoria">
        <div><dt>Constancia</dt><dd>{evento.numeroConstancia}</dd></div>
        <div><dt>Solicitud</dt><dd>{evento.solicitudId}</dd></div>
        <div><dt>Ubicación de origen</dt><dd>{ubicaciones.find(u => u.id === evento.ubicacionOrigenId)?.nombre ?? evento.ubicacionOrigenId}</dd></div>
        <div><dt>Responsable</dt><dd>{evento.actorId}</dd></div>
        <div><dt>Confirmado el</dt><dd><time dateTime={evento.confirmadoEn}>{new Intl.DateTimeFormat("es-PE",
          { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" }).format(new Date(evento.confirmadoEn))} (Lima)</time></dd></div>
        <div><dt>Motivo</dt><dd>{evento.motivo === "ENTREGA_PARCIAL_ACEPTADA" ? "Entrega parcial aceptada" : "Entrega completa"}</dd></div>
      </dl>
      <div className="tabla-inventario" role="region" aria-label="Lotes despachados" tabIndex={0}>
        <table><thead><tr><th>Línea</th><th>Producto</th><th>Lote</th><th>Vencimiento</th><th>Unidades</th></tr></thead>
          <tbody>{evento.lotes.map(l => <tr key={l.lineaId + "/" + l.lote}><td>{l.lineaId}</td>
            <th scope="row">{l.productoId}</th><td>{l.lote}</td><td>{l.vence}</td><td>{l.unidades}</td></tr>)}</tbody>
        </table>
      </div>
    </article>}
  </section>;
}
