import { Ayuda } from "./ayuda";
import { Planeamiento } from "./planeamiento";
import { Controles } from "./controles";
import { Devoluciones } from "./devoluciones";
import { Traslados } from "./traslados";
import { AuditoriaDespachos } from "./auditoria";
import { Solicitudes } from "./solicitudes";
import { Inventario } from "./inventario";
import { useEffect, useState } from "react";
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

export function SesionActiva({ sesion, cerrando }: { sesion: Session; cerrando: boolean }) {
  const token = sesion.access_token;
  const [acceso, setAcceso] = useState<AccesoMedStock | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [stockRevision, setStockRevision] = useState(0);
  const [sede, setSede] = useState("");
  const [consultaUbicaciones, setUbicaciones] = useState<{ sede: string; items: Ubicacion[] } | null>(null);
  const [errorUbicaciones, setErrorUbicaciones] = useState("");

  useEffect(() => {
    if (cerrando) return;
    const control = new AbortController();
    setError("");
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
      (datos) => { if (!control.signal.aborted) setUbicaciones({ sede: sedeActiva, items: datos.ubicaciones }); },
      (fallo: Error) => { if (!control.signal.aborted) setErrorUbicaciones(fallo.message); },
    );
    return () => control.abort();
  }, [sedeActiva, token, cerrando]);

  const ubicaciones = consultaUbicaciones?.sede === sedeActiva ? consultaUbicaciones.items : null;
  const rolesSede = acceso?.asignaciones.filter(a => a.sedeId === sedeActiva).map(a => a.rol) ?? [];
  const responsable = rolesSede.includes("responsable_sede") || rolesSede.includes("responsable_farmaceutico");
  const operador = responsable || rolesSede.includes("almacenero") || rolesSede.includes("farmacia");
  if (cerrando) return <p className="panel" role="status">Cerrando el acceso…</p>;

  return (
    <section className="panel panel-operativo" aria-labelledby="mi-acceso">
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
                    <label htmlFor="sede">Sede de trabajo</label>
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
              {sedeActiva && <Ayuda key={JSON.stringify([sedeActiva, token])} sede={sedeActiva} token={token}
                roles={[...new Set(rolesSede)].map(id => ({ id, nombre: roles[id] ?? id }))} />}
              {sedeActiva && <Inventario key={sedeActiva + "/" + stockRevision} sede={sedeActiva} token={token}
                roles={acceso.asignaciones.filter(a => a.sedeId === sedeActiva).map(a => a.rol)}
                ubicaciones={ubicaciones ?? []} />}
              {sedeActiva && <Solicitudes key={"solicitudes-" + sedeActiva} sede={sedeActiva} token={token}
                actor={acceso.actorId} actualizarStock={() => setStockRevision(n => n + 1)}
                roles={acceso.asignaciones.filter(a => a.sedeId === sedeActiva).map(a => a.rol)}
                ubicaciones={ubicaciones ?? []} />}
              {sedeActiva && acceso.asignaciones.some(a => a.sedeId === sedeActiva &&
                ["responsable_sede", "responsable_farmaceutico", "auditor", "farmacia", "almacenero"].includes(a.rol)) &&
                <Traslados key={"traslados-" + sedeActiva} sede={sedeActiva} token={token} actor={acceso.actorId}
                  operador={acceso.asignaciones.some(a => a.sedeId === sedeActiva && ["farmacia", "almacenero"].includes(a.rol))}
                  aprobador={acceso.asignaciones.some(a => a.sedeId === sedeActiva && ["responsable_sede", "responsable_farmaceutico"].includes(a.rol))}
                  actualizarStock={() => setStockRevision(n => n + 1)} />}
              {sedeActiva && acceso.asignaciones.some(a => a.sedeId === sedeActiva &&
                ["farmacia", "responsable_farmaceutico", "auditor"].includes(a.rol)) &&
                <Devoluciones key={"devoluciones-" + sedeActiva} sede={sedeActiva} token={token} actor={acceso.actorId}
                  farmacia={acceso.asignaciones.some(a => a.sedeId === sedeActiva && a.rol === "farmacia")}
                  responsable={acceso.asignaciones.some(a => a.sedeId === sedeActiva && a.rol === "responsable_farmaceutico")}
                  actualizarStock={() => setStockRevision(n => n + 1)} />}
              {sedeActiva && (operador || rolesSede.includes("auditor")) &&
                <Planeamiento key={"planeamiento-"+sedeActiva} sede={sedeActiva} token={token} actor={acceso.actorId}
                  sedes={[...new Set(acceso.asignaciones.filter(a=>["farmacia","almacenero","responsable_sede","responsable_farmaceutico","auditor"].includes(a.rol)).map(a=>a.sedeId))]}
                  politica={rolesSede.includes("responsable_farmaceutico")} redistribuir={rolesSede.includes("responsable_sede")}
                  exportar={responsable || rolesSede.includes("auditor")} />}
              {sedeActiva && (operador || rolesSede.includes("auditor")) &&
                <Controles key={"controles-"+sedeActiva} sede={sedeActiva} token={token} actor={acceso.actorId}
                  operador={operador} responsable={responsable} farmaceutico={rolesSede.includes("responsable_farmaceutico")}
                  auditor={rolesSede.includes("auditor")} ubicaciones={ubicaciones ?? []}
                  actualizarStock={() => setStockRevision(n => n + 1)} />}
              {sedeActiva && acceso.asignaciones.some(a => a.sedeId === sedeActiva && (a.rol === "auditor" || a.rol === "farmacia"))
                && <AuditoriaDespachos key={"auditoria-" + sedeActiva} sede={sedeActiva} token={token} ubicaciones={ubicaciones ?? []} />}
            </>}
    </section>
  );
}
