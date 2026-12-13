import { lazy, Suspense, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { createClient, type Session } from "@supabase/supabase-js";
import { almacenamientoOAuth, claveAlmacenamiento, completarOAuth, rutaOAuth } from "./oauth";
import "./estilos.css";

const SesionActiva = lazy(async () => ({ default: (await import("./sesion")).SesionActiva }));

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const clave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const googleHabilitado = import.meta.env.VITE_MEDSTOCK_GOOGLE === "true";
const supabase = url && /^https:\/\/[^/]+$/.test(url) && clave?.startsWith("sb_publishable_")
  ? createClient(url, clave, {
      auth: {
        flowType: "pkce",
        detectSessionInUrl: false,
        storageKey: claveAlmacenamiento,
        storage: almacenamientoOAuth(window.sessionStorage),
      },
    })
  : null;

const regreso = new URL(window.location.href);
const esRetornoOAuth = regreso.pathname === rutaOAuth;
const sesionOAuth = supabase && googleHabilitado && esRetornoOAuth
  ? completarOAuth(supabase.auth, regreso).finally(() => window.history.replaceState(null, "", "/"))
  : null;
if (esRetornoOAuth && !sesionOAuth) window.history.replaceState(null, "", "/");

function Aplicacion() {
  const [sesion, setSesion] = useState<Session | null>(null);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [abriendo, setAbriendo] = useState(Boolean(sesionOAuth));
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
    let activo = true;
    void sesionOAuth?.then((mensaje) => {
      if (activo) {
        setError(mensaje);
        setAbriendo(false);
      }
    });
    return () => {
      activo = false;
      data.subscription.unsubscribe();
    };
  }, []);

  async function abrirContrasena(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!supabase || abriendo) return;
    setAviso("");
    setError("");
    setAbriendo(true);
    const datos = new FormData(evento.currentTarget);
    try {
      const { error: fallo } = await supabase.auth.signInWithPassword({
        email: String(datos.get("correo")).trim(),
        password: String(datos.get("contrasena")),
      });
      if (fallo) {
        setError(fallo.code === "invalid_credentials"
          ? "Revisa tu correo y contraseña."
          : "No se pudo iniciar sesión. Inténtalo de nuevo.");
      }
    } catch {
      setError("No se pudo iniciar sesión. Inténtalo de nuevo.");
    } finally {
      setAbriendo(false);
    }
  }

  async function abrirGoogle() {
    if (!supabase || !googleHabilitado || abriendo) return;
    setAviso("");
    setError("");
    setAbriendo(true);
    try {
      const { data, error: fallo } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: new URL(rutaOAuth, window.location.origin).href,
          queryParams: { prompt: "select_account" },
        },
      });
      if (fallo || !data.url) throw new Error("Google no disponible");
    } catch {
      setError("No se pudo abrir el acceso con Google. Inténtalo de nuevo.");
      setAbriendo(false);
    }
  }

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
          <span>MedStock</span>
        </a>
        {sesion && <button className="salir" type="button" disabled={cerrando} onClick={() => void cerrar()}>
          {cerrando ? "Cerrando sesión…" : "Cerrar sesión"}
        </button>}
      </header>
      <main>
        {sesion
          ? <Suspense fallback={<p className="panel" role="status">Cargando Mi acceso…</p>}>
              <SesionActiva key={sesion.user.id} sesion={sesion} cerrando={cerrando} />
            </Suspense>
          : <div className="entrada">
              <section className="presentacion" aria-labelledby="titulo">
                <h1 id="titulo">Inventario clínico por sede</h1>
                <p>Consulta existencias, registra movimientos y sigue cada lote desde la recepción hasta el despacho.</p>
              </section>
              <section className="acceso" aria-labelledby="acceso">
                <h2 id="acceso">Iniciar sesión</h2>
                {aviso && <p role="status">{aviso}</p>}
                {error && <p role="alert">{error}</p>}
                {supabase
                  ? <>
                      <form onSubmit={(evento) => void abrirContrasena(evento)} aria-busy={abriendo}>
                        <label htmlFor="correo">Correo de trabajo</label>
                        <input id="correo" name="correo" type="email" autoComplete="username" required />
                        <label htmlFor="contrasena">Contraseña</label>
                        <input id="contrasena" name="contrasena" type="password" autoComplete="current-password" required />
                        <button className="principal" type="submit" disabled={abriendo}>
                          {abriendo ? "Iniciando sesión…" : "Iniciar sesión"}
                        </button>
                      </form>
                      {googleHabilitado && <button className="alternativo" type="button" disabled={abriendo} onClick={() => void abrirGoogle()}>
                        Continuar con Google
                      </button>}
                    </>
                  : <><p>El acceso requiere configurar Supabase en este entorno.</p><p role="status">{estadoApi}</p></>}
              </section>
            </div>}
      </main>
    </>
  );
}

const raiz = document.getElementById("root");
if (!raiz) throw new Error("Falta el contenedor de MedStock");
createRoot(raiz).render(<Aplicacion />);
