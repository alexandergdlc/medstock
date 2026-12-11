import { reservarCupoAyuda } from "./ayuda/cuota.ts";
import type { InferenciaAyuda } from "./ayuda/servicio.ts";
import { informe, publicarPolitica, revisarLote } from "./planeamiento/repositorio.ts";
import { leerRedistribuciones, proponerRedistribucion, revisarRedistribucion } from "./planeamiento/redistribucion.ts";
import { consultarAuditoriaControl, consultarControl, decidirOperacion, ejecutarOperacion, proponerControl, registrarControl } from "./controles/repositorio.ts";
import { consultarDevoluciones, evaluarDevolucion, registrarDevolucion } from "./devoluciones/repositorio.ts";
import { aprobarFaltante, registrarFaltante, autorizarTraslado, crearTraslado, expedirTraslado, leerTraslado, recibirTraslado } from "./traslados/repositorio.ts";
import { cerrarReserva, crearReserva, leerReserva, listarReservas } from "./reservas/repositorio.ts";
import { leerAuditoriaDespacho } from "./auditoria/despachos.ts";
import { confirmarDespacho, consentir, proponer, recuperarDespacho } from "./despachos/repositorio.ts";
import { autorizarSolicitud, crearSolicitud, leerSolicitud, listarServicios } from "./solicitudes/repositorio.ts";
import { crearApi } from "./api.ts";
import { leerAcceso, leerUbicaciones, type ConexionHyperdrive } from "./acceso/repositorio.ts";
import { crearVerificador } from "./acceso/sesion.ts";
import { confirmarSesion } from "./acceso/sesion-vigente.ts";
import { confirmarRecepcion, consultarExistencias, listarCatalogo, registrarProducto } from "./inventario/repositorio.ts";

type Configuracion = {
  MEDSTOCK_RESERVA_VIGENCIA_SEGUNDOS?: string;
  MEDSTOCK_AUTH_ISSUER?: string;
  MEDSTOCK_AUTH_PUBLIC_KEY?: string;
  MEDSTOCK_AYUDA_MODO?: string;
  AI?: {
    run(modelo: string, entrada: {
      messages: Parameters<InferenciaAyuda["inferir"]>[0];
      max_tokens: number;
      temperature: number;
      response_format: {
        type: "json_schema";
        json_schema: object;
      };
    }): Promise<unknown>;
  };
  HYPERDRIVE?: ConexionHyperdrive;
};

let emisorConfigurado: string | undefined;
let verificar: ReturnType<typeof crearVerificador> | undefined;

async function observarDependencia<T>(etapa: string, operacion: () => Promise<T>): Promise<T> {
  try {
    return await operacion();
  } catch (error) {
    const codigo = error instanceof Error && "code" in error && typeof error.code === "string"
      && /^[A-Z0-9_]{1,48}$/.test(error.code) ? error.code : undefined;
    const mensaje = error instanceof Error ? error.message : "";
    const motivo = mensaje === "Falta la clave publicable de Auth" || mensaje === "Emisor sin configurar"
      || mensaje === "Conexión sin configurar" ? "configuracion"
      : mensaje === "Proveedor de identidad no disponible" ? "respuesta_del_proveedor"
      : /different request|I\/O objects/i.test(mensaje) ? "contexto_de_peticion"
      : /timeout|timed out/i.test(mensaje) ? "tiempo_agotado"
      : undefined;
    console.warn("medstock_dependencia", { etapa, codigo, motivo });
    throw error;
  }
}

export default {
  fetch(request: Request, env: Configuracion): Promise<Response> {
    const ai = env.MEDSTOCK_AYUDA_MODO === "workers-free-verificado" ? env.AI : undefined;
    return crearApi({
      ayuda: ai && {
        reservar: () => observarDependencia("cuota_ayuda", () => reservarCupoAyuda(env.HYPERDRIVE)),
        inferir: (messages) => ai.run("@cf/ibm-granite/granite-4.0-h-micro", {
          messages, max_tokens: 150, temperature: 0.1,
          response_format: {
            type: "json_schema",
            json_schema: {
              type: "object",
              properties: { guia: { type: "string" }, version: { type: "string" }, paso: { type: "integer" } },
              required: ["guia", "version", "paso"],
              additionalProperties: false,
            },
          },
        }),
      },
      async verificar(token) {
        const identidad = await observarDependencia("jwt", async () => {
          const emisor = env.MEDSTOCK_AUTH_ISSUER;
          if (!emisor) throw new Error("Emisor sin configurar");
          if (emisorConfigurado !== emisor || !verificar) {
            verificar = crearVerificador(emisor);
            emisorConfigurado = emisor;
          }
          return verificar(token);
        });
        return identidad ? observarDependencia("supabase_auth", () =>
          confirmarSesion(identidad, token, env.MEDSTOCK_AUTH_PUBLIC_KEY)) : null;
      },
      leerAcceso: (identidad) => observarDependencia("postgresql", () =>
        leerAcceso(env.HYPERDRIVE, identidad)),
      leerUbicaciones: (identidad, sede) =>
        observarDependencia("postgresql", () => leerUbicaciones(env.HYPERDRIVE, identidad, sede)),
      solicitudes: {
        servicios: (identidad, sede) => observarDependencia("solicitudes", () => listarServicios(env.HYPERDRIVE, identidad, sede)),
        crear: (identidad, sede, datos) => observarDependencia("solicitudes", () => crearSolicitud(env.HYPERDRIVE, identidad, sede, datos)),
        leer: (identidad, sede, id) => observarDependencia("solicitudes", () => leerSolicitud(env.HYPERDRIVE, identidad, sede, id)),
        autorizar: (identidad, sede, id, datos) => observarDependencia("solicitudes", () => autorizarSolicitud(env.HYPERDRIVE, identidad, sede, id, datos)),
      },
      auditarDespacho: (...args) => observarDependencia("auditoria_despacho", () => leerAuditoriaDespacho(env.HYPERDRIVE, ...args)),
      planeamiento: {
        informe: (...args) => observarDependencia("planeamiento", () => informe(env.HYPERDRIVE, ...args)),
        politica: (...args) => observarDependencia("planeamiento", () => publicarPolitica(env.HYPERDRIVE, ...args)),
        interpretar: (...args) => observarDependencia("planeamiento", () => revisarLote(env.HYPERDRIVE, ...args)),
        propuestas: (...args) => observarDependencia("planeamiento", () => leerRedistribuciones(env.HYPERDRIVE, ...args)),
        proponer: (...args) => observarDependencia("planeamiento", () => proponerRedistribucion(env.HYPERDRIVE, ...args)),
        decidir: (...args) => observarDependencia("planeamiento", () => revisarRedistribucion(env.HYPERDRIVE, ...args)),
      },
      controles: {
        consultar: (...args) => observarDependencia("controles", () => consultarControl(env.HYPERDRIVE, ...args)),
        lote: (...args) => observarDependencia("controles", () => registrarControl(env.HYPERDRIVE, ...args)),
        proponer: (...args) => observarDependencia("controles", () => proponerControl(env.HYPERDRIVE, ...args)),
        decidir: (...args) => observarDependencia("controles", () => decidirOperacion(env.HYPERDRIVE, ...args)),
        confirmar: (...args) => observarDependencia("controles", () => ejecutarOperacion(env.HYPERDRIVE, ...args)),
        auditar: (...args) => observarDependencia("controles", () => consultarAuditoriaControl(env.HYPERDRIVE, ...args)),
      },
      devoluciones: {
        consultar: (...args) => observarDependencia("devoluciones", () => consultarDevoluciones(env.HYPERDRIVE, ...args)),
        registrar: (...args) => observarDependencia("devoluciones", () => registrarDevolucion(env.HYPERDRIVE, ...args)),
        evaluar: (...args) => observarDependencia("devoluciones", () => evaluarDevolucion(env.HYPERDRIVE, ...args)),
      },
      traslados: {
        registrarFaltante: (...args) => observarDependencia("traslados", () => registrarFaltante(env.HYPERDRIVE, ...args)),
        aprobarFaltante: (...args) => observarDependencia("traslados", () => aprobarFaltante(env.HYPERDRIVE, ...args)),
        expedir: (...args) => observarDependencia("traslados", () => expedirTraslado(env.HYPERDRIVE, ...args)),
        recibir: (...args) => observarDependencia("traslados", () => recibirTraslado(env.HYPERDRIVE, ...args)),
        crear: (...args) => observarDependencia("traslados", () => crearTraslado(env.HYPERDRIVE, ...args)),
        leer: (...args) => observarDependencia("traslados", () => leerTraslado(env.HYPERDRIVE, ...args)),
        autorizar: (...args) => observarDependencia("traslados", () => autorizarTraslado(env.HYPERDRIVE, ...args)),
      },
      reservas: {
        listar: (...args) => observarDependencia("reservas", () => listarReservas(env.HYPERDRIVE, ...args)),
        crear: (...args) => observarDependencia("reservas", () => crearReserva(env.HYPERDRIVE, ...args, Number(env.MEDSTOCK_RESERVA_VIGENCIA_SEGUNDOS))),
        leer: (...args) => observarDependencia("reservas", () => leerReserva(env.HYPERDRIVE, ...args)),
        cerrar: (...args) => observarDependencia("reservas", () => cerrarReserva(env.HYPERDRIVE, ...args)),
      },
      despacho: {
        proponer: (...args) => observarDependencia("despacho", () => proponer(env.HYPERDRIVE, ...args)),
        consentir: (...args) => observarDependencia("despacho", () => consentir(env.HYPERDRIVE, ...args)),
        confirmar: (...args) => observarDependencia("despacho", () => confirmarDespacho(env.HYPERDRIVE, ...args)),
        recuperar: (...args) => observarDependencia("despacho", () => recuperarDespacho(env.HYPERDRIVE, ...args)),
      },
      inventario: {
        listarCatalogo: (identidad, sede, cursor) => listarCatalogo(env.HYPERDRIVE, identidad, sede, cursor),
        registrarProducto: (identidad, sede, producto) => registrarProducto(env.HYPERDRIVE, identidad, sede, producto),
        confirmarRecepcion: (identidad, sede, clave, recepcion) => confirmarRecepcion(env.HYPERDRIVE, identidad, sede, clave, recepcion),
        consultarExistencias: (identidad, sede, cursor) => consultarExistencias(env.HYPERDRIVE, identidad, sede, cursor),
      },
    })(request);
  },
};
