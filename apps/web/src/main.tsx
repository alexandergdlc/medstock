import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

function Aplicacion() {
  const [estado, setEstado] = useState("Consultando la API…");

  useEffect(() => {
    const controlador = new AbortController();

    async function consultar() {
      try {
        const respuesta = await fetch("/api/health", { signal: controlador.signal });
        if (!respuesta.ok) throw new Error("API no disponible");
        const datos = await respuesta.json();
        if (datos.servicio !== "medstock-api" || datos.estado !== "ok") {
          throw new Error("Respuesta de salud inesperada");
        }
        setEstado("API disponible");
      } catch {
        if (!controlador.signal.aborted) setEstado("API no disponible");
      }
    }

    void consultar();
    return () => controlador.abort();
  }, []);

  return (
    <>
      <h1>MedStock</h1>
      <p role="status">{estado}</p>
    </>
  );
}

const raiz = document.getElementById("root");
if (!raiz) throw new Error("Falta el contenedor de MedStock");
createRoot(raiz).render(<Aplicacion />);
