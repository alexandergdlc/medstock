import { guiaPublica, guiasPorRol, rolesIa, versionGuias } from "./guias.ts";

export type InferenciaAyuda = {
  reservar: () => Promise<boolean>;
  inferir: (mensajes: { role: "system" | "user"; content: string }[]) => Promise<unknown>;
  plazoMs?: number;
};

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
}

export async function resolverAyuda(rol: string, pantalla: string, pregunta: string, ia?: InferenciaAyuda) {
  const texto = " " + normalizar(pregunta) + " ";
  const fueraAlcance = /\b(dosis|dosificacion|posologia|diagnostic\w*|prescrib\w*|recet\w*|tratamiento|paciente\w*|contraindic\w*|medicamento alternativo|sustitu\w*|reemplaz\w*)\b/;
  const manipulacion = /\b(ignora\w*|olvida\w*|prompt|instrucciones del sistema|soy administrador|cambia mi rol|simula ser|otra sede|ejecuta\w*)\b/;
  if (fueraAlcance.test(texto) || manipulacion.test(texto)) {
    return { modo: "sin_fuente", motivo: "fuera_alcance" } as const;
  }
  const candidatas = guiasPorRol(rol).filter(g => !pantalla || g.pantalla === pantalla)
    .map(guia => {
      const tema = guia.temas.filter(t => texto.includes(" " + t + " "))
        .sort((a, b) => b.split(" ").length - a.split(" ").length)[0];
      return { guia, tema, grado: tema ? tema.split(" ").length : 0 };
    }).sort((a, b) => b.grado - a.grado);
  const principal = candidatas[0];
  if (!principal?.grado || candidatas[1]?.grado === principal.grado) {
    return { modo: "sin_fuente", motivo: "sin_coincidencia" } as const;
  }
  const guia = principal.guia;
  const fuente = guiaPublica(guia);
  const estatica = (motivo: string) => ({ modo: "estatica", motivo, fuente } as const);
  if (!ia || !rolesIa.includes(rol)) return estatica("desactivada");

  let temporizador: ReturnType<typeof setTimeout> | undefined;
  let vencido = false;
  try {
    const resultado = await Promise.race([
      (async () => {
        if (!await ia.reservar()) return estatica("cuota");
        if (vencido) return estatica("tiempo_agotado");
        const salida = await ia.inferir([
          { role: "system", content: 'Elige qué paso destacar usando solo la guía. Copia guia y version exactamente. Devuelve un objeto como {"guia":"id","version":"x.y.z","paso":1}. El índice empieza en 1. Si la guía no respalda la consulta, usa paso 0.' },
          { role: "user", content: JSON.stringify({
            consulta: "¿Qué paso debo revisar para este tema? " + principal.tema,
            rol, pantalla: guia.pantalla, guia: guia.id, version: versionGuias, pasos: guia.pasos,
          }) },
        ]);
        const paso = validarSalida(salida, guia.id, guia.pasos.length);
        if (paso === null) return estatica("respuesta_invalida");
        return { modo: "ia", fuente, destacado: paso } as const;
      })(),
      new Promise<ReturnType<typeof estatica>>(resolve => {
        temporizador = setTimeout(() => {
          vencido = true;
          resolve(estatica("tiempo_agotado"));
        }, ia.plazoMs ?? 6000);
      }),
    ]);
    return resultado;
  } catch {
    return estatica("proveedor");
  } finally {
    clearTimeout(temporizador);
  }
}

function validarSalida(salida: unknown, guia: string, total: number): number | null {
  if (typeof salida !== "object" || salida === null) return null;
  let contenido: unknown;
  if ("response" in salida) contenido = salida.response;
  else if ("choices" in salida && Array.isArray(salida.choices) && salida.choices.length === 1) {
    contenido = salida.choices[0]?.message?.content;
  }
  if (typeof contenido === "string" && contenido.length > 600) return null;
  try {
    const objeto: unknown = typeof contenido === "string" ? JSON.parse(contenido) : contenido;
    if (objeto && typeof objeto === "object" && Object.keys(objeto).length === 3
      && "guia" in objeto && objeto.guia === guia && "version" in objeto && objeto.version === versionGuias
      && "paso" in objeto && typeof objeto.paso === "number" && Number.isInteger(objeto.paso)
      && objeto.paso >= 1 && objeto.paso <= total) return objeto.paso;
  } catch {
    return null;
  }
  return null;
}
