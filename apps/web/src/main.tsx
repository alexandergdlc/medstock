import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient, type Session } from "@supabase/supabase-js";
import { Acceso, SesionActiva } from "./sesion";
import "./estilos.css";

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const clave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const supabase = url && /^https:\/\/[^/]+$/.test(url) && clave?.startsWith("sb_publishable_")
  ? createClient(url, clave, { auth: { persistSession: false, detectSessionInUrl: false } })
  : null;

function Aplicacion() {
  const [sesion, setSesion] = useState<Session | null>(null);
  const [aviso, setAviso] = useState("");
  const [cerrando, setCerrando] = useState(false);
  const [estadoApi, setEstadoApi] = useState("Consultando la API…");

  useEffect(() => {
    if (!supabase) {
      const control = new AbortController();
      fetch("/api/health", { signal: control.signal }).then(
        (respuesta) => {
          if (!control.signal.aborted) {
            setEstadoApi(respuesta.ok ? "API disponible" : "API no disponible");
          }
        },
        () => { if (!control.signal.aborted) setEstadoApi("API no disponible"); },
      );
      return () => control.abort();
    }
    const { data } = supabase.auth.onAuthStateChange((_evento, actual) => setSesion(actual));
    return () => data.subscription.unsubscribe();
  }, []);

  async function cerrar() {
    if (!supabase) return;
    setCerrando(true);
    setAviso("");
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      setAviso(error
        ? "Se cerró el acceso en esta pantalla. No se pudo confirmar el cierre en Supabase."
        : "Sesión cerrada.");
    } catch {
      setAviso("Se cerró el acceso en esta pantalla. No se pudo confirmar el cierre en Supabase.");
    } finally {
      setSesion(null);
      setCerrando(false);
    }
  }

  return (
    <>
      <header className="barra">
        <a className="marca" href="/" aria-label="Inicio de MedStock">
          <span className="marca-icono" aria-hidden="true">+</span>
          MedStock
        </a>
        {sesion && <button className="salir" type="button" disabled={cerrando} onClick={() => void cerrar()}>
          {cerrando ? "Cerrando sesión…" : "Cerrar sesión"}
        </button>}
      </header>
      {sesion
        ? <SesionActiva sesion={sesion} cerrando={cerrando} />
        : <div className="entrada">
            <section className="presentacion" aria-labelledby="titulo">
              <h1 id="titulo">Inventario<br />por sede</h1>
              <p>Consulta las ubicaciones habilitadas para tu cuenta de trabajo.</p>
            </section>
            <section className="acceso" aria-labelledby="acceso">
              <h2 id="acceso">Iniciar sesión</h2>
              {aviso && <p role="status">{aviso}</p>}
              {supabase
                ? <Acceso autenticar={async (email, password) => {
                    const { error } = await supabase.auth.signInWithPassword({ email, password });
                    return error?.status === 400 || error?.status === 401
                      ? "Revisa el correo y la contraseña."
                      : error ? "El servicio de inicio de sesión no está disponible." : "";
                  }} />
                : <><p>El acceso requiere configurar Supabase en este entorno.</p><p role="status">{estadoApi}</p></>}
            </section>
          </div>}
    </>
  );
}

const raiz = document.getElementById("root");
if (!raiz) throw new Error("Falta el contenedor de MedStock");
createRoot(raiz).render(<Aplicacion />);
