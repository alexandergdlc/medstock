import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";

const roles: Record<string, string> = {
  administrador: "Administrador", gestor_catalogo: "Gestor de catálogo",
  responsable_sede: "Responsable de sede", almacenero: "Almacenero",
  solicitante: "Solicitante", farmacia: "Farmacia",
  responsable_farmaceutico: "Responsable farmacéutico", auditor: "Auditor",
};

type AccesoMedStock = { actorId: string; asignaciones: { sedeId: string; rol: string }[] };
type Ubicacion = { id: string; nombre: string };

async function consultar<T>(ruta: string, token: string, signal: AbortSignal): Promise<T> {
  const respuesta = await fetch(ruta, { headers: { Authorization: "Bearer " + token }, signal }).catch(() => {
    throw new Error("MedStock no está disponible. Inténtalo de nuevo.");
  });
  if (respuesta.status === 401) throw new Error("La sesión ya no es válida. Vuelve a iniciar sesión.");
  if (respuesta.status === 403) throw new Error("Tu cuenta no tiene permiso para este acceso.");
  if (!respuesta.ok) throw new Error("MedStock no está disponible. Inténtalo de nuevo.");
  return respuesta.json() as Promise<T>;
}

export function Acceso({ autenticar }: {
  autenticar(email: string, password: string): Promise<string>;
}) {
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    setError("");
    setEnviando(true);
    try {
      setError(await autenticar(String(datos.get("correo")).trim(), String(datos.get("clave"))));
    } catch {
      setError("El servicio de inicio de sesión no está disponible.");
    } finally {
      const campo = formulario.elements.namedItem("clave");
      if (campo instanceof HTMLInputElement) campo.value = "";
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={(evento) => void enviar(evento)}>
      <label htmlFor="correo">Correo de trabajo</label>
      <input id="correo" name="correo" type="email" autoComplete="username" required />
      <label htmlFor="clave">Contraseña</label>
      <input id="clave" name="clave" type="password" autoComplete="current-password" required />
      {error && <p role="alert">{error}</p>}
      <button className="principal" type="submit" disabled={enviando}>
        {enviando ? "Iniciando sesión…" : "Ingresar"}
      </button>
    </form>
  );
}

export function SesionActiva({ sesion, cerrando }: { sesion: Session; cerrando: boolean }) {
  const token = sesion.access_token;
  const [acceso, setAcceso] = useState<AccesoMedStock | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [sede, setSede] = useState("");
  const [ubicaciones, setUbicaciones] = useState<Ubicacion[] | null>(null);
  const [errorUbicaciones, setErrorUbicaciones] = useState("");

  useEffect(() => {
    if (cerrando) return;
    const control = new AbortController();
    setError("");
    setAcceso(null);
    consultar<AccesoMedStock>("/api/sesion", token, control.signal).then(
      (datos) => { if (!control.signal.aborted) setAcceso(datos); },
      (fallo: Error) => { if (!control.signal.aborted) setError(fallo.message); },
    );
    return () => control.abort();
  }, [token, cerrando, revision]);

  const sedeActiva = acceso?.asignaciones.some((a) => a.sedeId === sede) ? sede : "";
  useEffect(() => {
    setUbicaciones(null);
    setErrorUbicaciones("");
    if (!sedeActiva || cerrando) return;
    const control = new AbortController();
    consultar<{ ubicaciones: Ubicacion[] }>(
      "/api/sedes/" + encodeURIComponent(sedeActiva) + "/ubicaciones", token, control.signal,
    ).then(
      (datos) => { if (!control.signal.aborted) setUbicaciones(datos.ubicaciones); },
      (fallo: Error) => { if (!control.signal.aborted) setErrorUbicaciones(fallo.message); },
    );
    return () => control.abort();
  }, [sedeActiva, token, cerrando]);

  if (cerrando) return <p className="panel" role="status">Cerrando el acceso…</p>;

  return (
    <section className="panel" aria-labelledby="mi-acceso">
      <h1 id="mi-acceso">Mi acceso</h1>
      {error
        ? <><p role="alert">{error}</p><button type="button" onClick={() => setRevision(revision + 1)}>Reintentar</button></>
        : !acceso
          ? <p role="status">Verificando permisos…</p>
          : <>
              <p>Trabajador <strong>{acceso.actorId}</strong></p>
              <h2>Sedes y roles</h2>
              {acceso.asignaciones.length === 0
                ? <p>Tu cuenta aún no tiene una sede asignada.</p>
                : <>
                    <ul className="asignaciones">{acceso.asignaciones.map(({ sedeId, rol }) =>
                      <li key={sedeId + "/" + rol}><strong>{sedeId}</strong><span>{roles[rol] ?? rol}</span></li>)}</ul>
                    <label htmlFor="sede">Consultar ubicaciones de una sede</label>
                    <select id="sede" value={sedeActiva} onChange={(evento) => setSede(evento.target.value)}>
                      <option value="">Selecciona una sede</option>
                      {[...new Set(acceso.asignaciones.map((a) => a.sedeId))].map((id) =>
                        <option key={id} value={id}>{id}</option>)}
                    </select>
                  </>}
              {sedeActiva && (errorUbicaciones
                ? <p role="alert">{errorUbicaciones}</p>
                : !ubicaciones ? <p role="status">Consultando ubicaciones…</p>
                  : ubicaciones.length ? <ul>{ubicaciones.map((u) => <li key={u.id}>{u.nombre}</li>)}</ul>
                    : <p>Esta sede no tiene ubicaciones activas.</p>)}
            </>}
    </section>
  );
}
