import type { SupabaseClient } from "@supabase/supabase-js";

export const rutaOAuth = "/auth/callback";
export const claveAlmacenamiento = "medstock-auth";

export function almacenamientoOAuth(pestana: Storage) {
  const memoria = new Map<string, string>();

  // El intercambio PKCE cruza una navegación. Solo sus verificadores e índices
  // se conservan en la pestaña. La sesión de Supabase permanece en memoria.
  const esPKCE = (clave: string) =>
    clave.startsWith(claveAlmacenamiento + "-") && clave.endsWith("-code-verifier");

  return {
    getItem(clave: string): string | null {
      return esPKCE(clave) ? pestana.getItem(clave) : memoria.get(clave) ?? null;
    },
    setItem(clave: string, valor: string) {
      if (esPKCE(clave)) pestana.setItem(clave, valor);
      else memoria.set(clave, valor);
    },
    removeItem(clave: string) {
      if (esPKCE(clave)) pestana.removeItem(clave);
      else memoria.delete(clave);
    },
  };
}

export async function completarOAuth(
  auth: Pick<SupabaseClient["auth"], "exchangeCodeForSession">,
  regreso: URL,
): Promise<string> {
  const consultar = (nombre: string) => regreso.searchParams.get(nombre)
    ?? new URLSearchParams(regreso.hash.slice(1)).get(nombre);
  if (consultar("error") === "access_denied") return "El acceso con Google se canceló.";

  const mensajeError = "No se pudo completar el acceso con Google. Inténtalo de nuevo.";
  const codigo = regreso.searchParams.get("code");
  if (!codigo || consultar("error") || consultar("error_code")) return mensajeError;
  try {
    const { data, error } = await auth.exchangeCodeForSession(codigo);
    return error || !data.session ? mensajeError : "";
  } catch {
    return mensajeError;
  }
}
