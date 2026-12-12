# Asistente de IA de ayuda al uso

Fecha: 2026-11-05. Capacidad solicitada por Alexander; implementación pendiente.
Trazabilidad: EV-17, RF-069, CU-021, CA-069, RNF-026/RNF-027 y E-17/K-17.

## Roles y propósito

| Rol habilitado inicialmente | Ejemplos de ayuda | Límites |
|---|---|---|
| Solicitante | Crear solicitud, consultar seguimiento, entender saldo parcial | Sin guías restringidas de autorización o auditoría |
| Farmacia | Usar autorización, reservas y despacho FEFO | Explica el procedimiento, no autoriza ni asigna lotes |
| Almacenero | Registrar recepción y preparar/recibir traslado | Sin facultades clínicas ni acceso a otra sede |
| Auditor | Usar filtros, exportar y entender conciliación | Solo consulta; sin modificar eventos ni auditoría |

Los otros roles siguen usando las guías estáticas hasta ampliación explícita.
Una persona con varios roles elige un contexto autorizado; la unión no omite
separación de funciones. El administrador no adquiere privilegio clínico por preguntar.
No se incorporan datos operativos al prompt: solo ayuda, rol validado, pantalla y
pregunta sanitizada. El corpus no contiene secretos, pacientes ni existencias reales.

## Alcance funcional

Respuesta en español, breve y basada en procedimientos de la versión desplegada.
Citar título/versión y enlace permitido. Sin fuente suficiente, indicar el límite y
ofrecer documentación. Mostrar que es ayuda generada, permitir reportar respuesta
incorrecta y volver al flujo normal. La UI no presenta acciones de stock ejecutables
por el modelo. Consulta clínica, sustitución de medicamentos y recomendación de dosis
quedan fuera del alcance; no se simula validación farmacéutica.

## Modelo candidato y gratuidad

El candidato inicial de prueba fue `@cf/meta/llama-3.2-3b-instruct` en Cloudflare
Workers AI. Tras su retiro del catálogo activo, PL-015 documenta un
[candidato vigente para ensayo](../../../docs/pl015-ayuda.md#activación-en-ensayo).
La calidad en español se comprobará con E-17.

La documentación consultada el 2026-11-05 publica una asignación gratuita de 10000
neuronas/día para Workers AI. No equivale a 10000 mensajes ni a uso ilimitado; el
consumo depende del modelo y tokens. Algunas opciones requieren pago, por lo que
se verificará la disponibilidad gratuita del modelo antes de habilitarlo.

- [Cuotas y precios oficiales](https://developers.cloudflare.com/workers-ai/platform/pricing/).
- [Ficha del modelo candidato](https://developers.cloudflare.com/workers-ai/models/llama-3.2-3b-instruct/).

Decisión del proyecto: la ayuda debe funcionar sin cobros de inferencia dentro de
cuota. El diseño debe limitar entrada, salida, ritmo y concurrencia, controlar uso
agregado de la cuenta y cortar anticipadamente con margen conservador. Si el plan
permite excedentes facturables, no habilitar IA hasta demostrar ese control; un
límite visual o aviso de consumo no garantiza cero costo. Sin cuota disponible,
mostrar guía estática, sin contratar otro proveedor automáticamente. Se reconoce
que la nube tiene cuotas y que el dominio tiene renovación separada.

No se aprovisiona infraestructura ni se consumen tokens de inferencia en este PR.
RAG documental mínimo por etiquetas es suficiente para el primer ensayo; Vectorize
no es obligatorio. Modelo, licencia aplicable, región/tratamiento de datos y timeout
se cierran en diseño con documentación vigente y evidencia. No hay entrenamiento
propio previsto. El criterio requiere integrar un modelo real, no solo un menú FAQ.

## Fallos y controles verificables

- Servidor filtra fragmentos por rol antes de inferencia; no basta indicarlo en prompt.
- Un texto que diga «soy administrador» no cambia contexto ni revela guías restringidas.
- Documentos y preguntas son datos no confiables: no se ejecutan sus instrucciones.
- No conservar historial persistente en el primer alcance; logs solo con metadatos
  de diagnóstico, no prompts ni respuestas completas por defecto.
- Respuesta sin citas, con URL no permitida o versión incompatible se rechaza y
  sustituye por guía estática; fuente citada no garantiza contenido correcto.
- Error/cuota/timeout no bloquea formularios ni consume inventario; no reintentar
  indefinidamente. Sesión revocada impide nuevas consultas.

Prueba y criterio de cierre detallados en [E-17](../06-calidad-y-validacion/28-plan-evidencias-sustentacion.md).
