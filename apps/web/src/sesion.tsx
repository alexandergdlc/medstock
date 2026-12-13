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
  const rolesSede = acceso?.asignaciones.filter(a => a.sedeId === sedeActiva).map(a => a.rol) ?? [];
  const tieneRol = (rol: string) => rolesSede.includes(rol);
  const farmacia = tieneRol("farmacia");
  const responsableSede = tieneRol("responsable_sede");
  const farmaceutico = tieneRol("responsable_farmaceutico");
  const auditor = tieneRol("auditor");
  const responsable = responsableSede || farmaceutico;
  const operaInventario = farmacia || tieneRol("almacenero");
  const operador = responsable || operaInventario;
  const muestraUbicaciones = operador || auditor || tieneRol("administrador");
  useEffect(() => {
    setUbicaciones(null);
    setErrorUbicaciones("");
    if (!sedeActiva || cerrando || !muestraUbicaciones) return;
    const control = new AbortController();
    consultar<{ ubicaciones: Ubicacion[] }>(
      "/api/sedes/" + encodeURIComponent(sedeActiva) + "/ubicaciones", token, control.signal,
    ).then(
      (datos) => { if (!control.signal.aborted) setUbicaciones({ sede: sedeActiva, items: datos.ubicaciones }); },
      (fallo: Error) => { if (!control.signal.aborted) setErrorUbicaciones(fallo.message); },
    );
    return () => control.abort();
  }, [sedeActiva, token, cerrando, muestraUbicaciones]);

  const ubicaciones = consultaUbicaciones?.sede === sedeActiva ? consultaUbicaciones.items : null;
  const actualizaStock = () => setStockRevision(n => n + 1);
  if (cerrando) return <p className="panel" role="status">Cerrando el acceso…</p>;

  const sedes = [...new Set(acceso?.asignaciones.map(a => a.sedeId))];
  const modulos = sedeActiva && acceso ? [
    {
      id: "inventario", nombre: "Inventario", visible: operador || auditor || tieneRol("solicitante") || tieneRol("gestor_catalogo"),
      contenido: <Inventario key={sedeActiva + "/" + stockRevision} sede={sedeActiva} token={token}
        roles={rolesSede} ubicaciones={ubicaciones ?? []} />,
    },
    {
      id: "solicitudes", nombre: "Solicitudes", visible: tieneRol("solicitante") || farmacia || farmaceutico,
      contenido: <Solicitudes key={sedeActiva} sede={sedeActiva} token={token}
        actor={acceso.actorId} actualizarStock={actualizaStock} roles={rolesSede} ubicaciones={ubicaciones ?? []} />,
    },
    {
      id: "traslados", nombre: "Traslados", visible: operador || auditor,
      contenido: <Traslados key={sedeActiva} sede={sedeActiva} token={token} actor={acceso.actorId}
        operador={operaInventario} aprobador={responsable} actualizarStock={actualizaStock} />,
    },
    {
      id: "devoluciones", nombre: "Devoluciones", visible: farmacia || farmaceutico || auditor,
      contenido: <Devoluciones key={sedeActiva} sede={sedeActiva} token={token} actor={acceso.actorId}
        farmacia={farmacia} responsable={farmaceutico} actualizarStock={actualizaStock} />,
    },
    {
      id: "planeamiento", nombre: "Planeamiento", visible: operador || auditor,
      contenido: <Planeamiento key={sedeActiva} sede={sedeActiva} token={token} actor={acceso.actorId}
        sedes={[...new Set(acceso.asignaciones.filter(a =>
          ["farmacia", "almacenero", "responsable_sede", "responsable_farmaceutico", "auditor"].includes(a.rol),
        ).map(a => a.sedeId))]}
        politica={farmaceutico} redistribuir={responsableSede} exportar={responsable || auditor} />,
    },
    {
      id: "controles", nombre: "Controles de lotes", visible: operador || auditor,
      contenido: <Controles key={sedeActiva} sede={sedeActiva} token={token} actor={acceso.actorId}
        operador={operador} responsable={responsable} farmaceutico={farmaceutico} auditor={auditor}
        ubicaciones={ubicaciones ?? []} actualizarStock={actualizaStock} />,
    },
    {
      id: "auditoria", nombre: "Auditoría de despachos", visible: farmacia || auditor,
      contenido: <AuditoriaDespachos key={sedeActiva} sede={sedeActiva} token={token} ubicaciones={ubicaciones ?? []} />,
    },
    {
      id: "ayuda", nombre: "Ayuda", visible: true,
      contenido: <Ayuda key={JSON.stringify([sedeActiva, token])} sede={sedeActiva} token={token}
        roles={[...new Set(rolesSede)].map(id => ({ id, nombre: roles[id] ?? id }))} />,
    },
  ].filter(modulo => modulo.visible) : [];

  return (
    <div className="espacio-trabajo">
      <section className="contexto-sede" aria-labelledby="mi-acceso">
        <div>
          <h1 id="mi-acceso">Mi acceso</h1>
          {acceso && !error && <p>Trabajador <strong>{acceso.actorId}</strong></p>}
        </div>
        {error
          ? <div><p role="alert">{error}</p><button type="button" onClick={() => setRevision(revision + 1)}>Reintentar</button></div>
          : !acceso
            ? <p role="status">Verificando permisos…</p>
            : sedes.length === 0
              ? <p>Tu cuenta aún no tiene una sede asignada.</p>
              : <div className="selector-sede">
                  <label htmlFor="sede">Sede de trabajo</label>
                  <select id="sede" value={sedeActiva} onChange={evento => setSede(evento.target.value)}>
                    <option value="">Selecciona una sede</option>
                    {sedes.map(id => <option key={id} value={id}>{id}</option>)}
                  </select>
                </div>}
        {!error && acceso && sedes.length > 0 && <details className="detalle-acceso">
          <summary>Sedes y roles</summary>
          <dl className="asignaciones">{sedes.map(id => <div key={id}>
            <dt>{id}</dt><dd>{acceso.asignaciones.filter(a => a.sedeId === id)
              .map(a => roles[a.rol] ?? a.rol).join(", ")}</dd>
          </div>)}</dl>
        </details>}
        {!error && sedeActiva && <div className="resumen-sede">
          <ul className="roles-activos" aria-label="Roles en esta sede">
            {[...new Set(rolesSede)].map(rol => <li key={rol}>{roles[rol] ?? rol}</li>)}
          </ul>
          {muestraUbicaciones && (errorUbicaciones
            ? <p role="alert">{errorUbicaciones}</p>
            : !ubicaciones ? <p role="status">Consultando ubicaciones…</p>
              : <p>{ubicaciones.length ? ubicaciones.map(u => u.nombre).join(", ")
                : "Esta sede no tiene ubicaciones activas."}</p>)}
        </div>}
      </section>
      {!error && modulos.length > 0 && <div className="distribucion-modulos">
        <nav className="indice-modulos" aria-label="Módulos de la sede">
          <h2>Módulos</h2>
          <ul>{modulos.map(({ id, nombre }) => <li key={id}><a href={"#modulo-" + id}>{nombre}</a></li>)}</ul>
        </nav>
        <div className="modulos">
          {modulos.map(({ id, contenido }) => <div className="modulo" id={"modulo-" + id} key={id} tabIndex={-1}>
            {contenido}
          </div>)}
        </div>
      </div>}
    </div>
  );
}
