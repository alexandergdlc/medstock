import type { Identidad } from "./sesion.ts";

export async function confirmarSesion(
  identidad: Identidad,
  token: string,
  clavePublicable: string | undefined,
  consultar = fetch,
): Promise<Identidad | null> {
  if (!clavePublicable?.startsWith("sb_publishable_")) {
    throw new Error("Falta la clave publicable de Auth");
  }

  const respuesta = await consultar(new URL(identidad.emisor + "/user"), {
    headers: { apikey: clavePublicable, Authorization: "Bearer " + token },
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
  });

  if ([401, 403, 404].includes(respuesta.status)) return null;
  if (!respuesta.ok) throw new Error("Proveedor de identidad no disponible");
  const usuario = await respuesta.json() as { id?: unknown };
  return usuario.id === identidad.sujeto ? identidad : null;
}
