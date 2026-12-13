# MedStock · Informe técnico de entrega

**Alexander Gómez de la Cruz**

Arquitectura de Software, IS-488 · Universidad Nacional de San Cristóbal de Huamanga

Semestre 2026-II

## Resumen

MedStock registra el inventario farmacéutico y médico de una red de sedes y
permite seguir cada saldo desde la recepción por lote hasta su salida, traslado,
devolución o ajuste. La versión candidata se probó con datos sintéticos. El
ensayo integrado comprobó que una recepción de 10 unidades, una autorización de 8
y un despacho parcial de 5 dejan 5 unidades libres en el lote y 3 autorizadas
pendientes en la solicitud. [Evidencia del recorrido de ensayo](https://github.com/alexandergdlc/medstock/pull/46#issuecomment-7644414718).

La entrega se evalúa con un informe y una prueba mínima reproducible de 1 VU.
Las cuatro acciones de CP-01 completaron ocho peticiones sin errores en la
regresión local. Los resultados a 100 VU se mantienen como diagnóstico de un
entorno local que superó sus umbrales de error. La capacidad máxima sigue
pendiente de medición. [Regresión de 1 VU](https://github.com/alexandergdlc/medstock/pull/51#issuecomment-7646161430) · [Resultados a 100 VU](https://github.com/alexandergdlc/medstock/pull/48#issuecomment-7645836219).

## Problema, alcance y requisitos

Un saldo total no permite determinar qué lote se puede entregar, qué documento
originó un movimiento ni quién tuvo autorización para confirmarlo. MedStock
distingue sede, ubicación, producto, lote y condición. Mantiene los saldos
físico, comprometido y disponible por separado y conserva los vínculos entre
recepción, solicitud, autorización y despacho. El alcance incluye catálogo,
reservas, traslados, devoluciones, controles, planeamiento y ayuda por rol. La
primera entrega se limita a inventario y solicitudes internas. El análisis
define explícitamente su alcance y los actores. [Contexto y problema](../../specs/analisis/01-contexto/01-contexto-y-problema.md) · [Alcance](../../specs/analisis/01-contexto/03-alcance-y-limites.md) · [Actores y permisos](../../specs/analisis/02-negocio/04-interesados-actores-y-permisos.md).

La aceptación se apoya en requisitos, escenarios y evidencias numerados. Las
reglas de negocio tienen una fuente normativa en el dossier de análisis. Los
datos de QA sirven para comprobar el comportamiento del sistema. La revisión
académica no acredita procesos de una clínica real ni cumplimiento regulatorio.
[Requisitos funcionales](../../specs/analisis/03-requisitos/08-requisitos-funcionales.md) · [Reglas](../../specs/analisis/02-negocio/07-reglas-del-negocio.md) · [Criterios de evaluación](../../specs/analisis/06-calidad-y-validacion/24-matriz-criterios-evaluacion.md).

## Arquitectura implementada

```mermaid
flowchart LR
    A["Navegador · React y Vite"] -->|"HTTPS · web y API"| W["Cloudflare Worker"]
    A -->|"Inicio y cierre de sesión"| I["Supabase Auth"]
    W -->|"JWKS y sesión vigente"| I
    W -->|"Hyperdrive en ensayo"| P["PostgreSQL · esquema medstock"]
    W -.->|"Ayuda con contexto autorizado"| G["Workers AI · Granite"]
```

La web y la API se publican bajo el mismo origen. El Worker verifica la firma y
el emisor del JWT, consulta la vigencia de la sesión y aplica las asignaciones
activas de PostgreSQL. Las fechas, autorizaciones, saldos y movimientos se
resuelven en el backend. El identificador de sede se configura como dato. Los
recursos web con huella usan caché inmutable y la API sensible usa
`Cache-Control: no-store`. [Acceso por sede](../acceso-por-sede.md) · [Caché de ensayo](../pl016-qa-ensayo.md).

La confirmación FEFO bloquea el ámbito de inventario en orden estable,
recalcula la elegibilidad y registra los efectos en una transacción. La clave
de operación permite recuperar la constancia sin volver a descontar. Cuando se
pierde una respuesta, hay que verificar esa clave antes de iniciar otra
operación. La huella de auditoría permite detectar alteraciones respecto de las
referencias conservadas. [Circuito de solicitud y despacho](../diseno/circuito-solicitud-despacho.md) · [Despacho FEFO](../pl009-despacho-fefo.md) · [Controles de inventario](../pl013-controles.md).

La ayuda recupera una guía vigente filtrada por sede y rol. Con inferencia
habilitada, el modelo recibe solo el tema normalizado y pasos autorizados. El
Worker valida la respuesta antes de construir la cita. La guía estática
permite continuar ante cuota, error o falta de inferencia. [Ayuda por rol](../pl015-ayuda.md).

## Versión y entornos

La base desplegada de esta revisión corresponde al commit
`4ead1cc555682c72982f3b64a17b744f753fc279` y a la versión
`a256e6fb-ee05-438c-8e28-92c8337949eb` del Worker de ensayo, verificada el
12 de diciembre de 2026 (Lima). La regresión candidata está trazada por
separado en el PR #51. El identificador de una versión de ensayo no equivale a
una etiqueta de entrega. [Despliegue verificado](https://github.com/alexandergdlc/medstock/pull/50#issuecomment-7646045739) · [PR de regresión](https://github.com/alexandergdlc/medstock/pull/51).

El perfil de 1 VU corre contra un Worker y un PostgreSQL locales y desechables.
VD-01 genera 50 sedes, 5 000 productos, 50 000 lotes y 500 000 movimientos
sintéticos de recepción. La verificación de despliegue se hace aparte en
Cloudflare ensayo. [Preparación y prueba CP-01](../pl017-pruebas-de-carga.md) · [Manual técnico](manual-tecnico.md).

## Resultados y límites del ensayo

| Comprobación | Resultado observado | Evidencia |
|---|---|---|
| Suite de regresión candidata | 24/24 con PostgreSQL QA, incluida la asignación de una cuarta sede en la misma instancia de API | [Regresión](https://github.com/alexandergdlc/medstock/pull/51#issuecomment-7646161430) |
| Recorrido con dos cuentas | 10 recibidas, 8 solicitadas y autorizadas, 5 entregadas, 3 pendientes y 5 libres | [Recorrido y lote](https://github.com/alexandergdlc/medstock/pull/46#issuecomment-7644414718) |
| Teclado | Foco visible y recorrido de consulta a 360 y 1366 px | [Comprobación en Edge](https://github.com/alexandergdlc/medstock/pull/46#issuecomment-7644226470) |
| CP-01 local, 1 VU | 4 acciones, 8/8 checks, p95 HTTP 898,06 ms, p99 1,02 s, 0 errores y un lote conciliado de 1000 a 999 | [Smoke candidato](https://github.com/alexandergdlc/medstock/pull/51#issuecomment-7646161430) |
| Plan de la consulta paginada | Mismas 51 filas antes del corte de la primera página. Mediana SQL de 288,592 a 223,375 ms y bloques compartidos en caché de 17 262 a 7 394 | [Cinco muestras por consulta](https://github.com/alexandergdlc/medstock/pull/51#issuecomment-7646161430) |
| Caché y reversión | JS y CSS `MISS → HIT → HIT`; HTTP 304 al revalidar; versión candidata restaurada al 100 % en vista previa | [Caché y reversión](https://github.com/alexandergdlc/medstock/pull/46#issuecomment-7644147008) |
| Ayuda con Granite | 36/36 corridas de procedimiento, cuatro roles, cuota UTC respetada y roles temporales retirados | [Resultados E-17](https://github.com/alexandergdlc/medstock/pull/45#issuecomment-7644629002) |

En las corridas históricas con 100 VU aparecieron HTTP 503 y timeouts. En la
corrida instrumentada cuatro timeouts de confirmación sí dejaron una constancia
con la misma clave, y las dos respuestas 503 de la confirmación final no
dejaron constancia. Los 50 000 grupos por lote y condición conciliaron. Esto
justifica distinguir un error observado por el cliente del efecto persistido.
Queda abierta la atribución completa de los 503 y la validación de capacidad
bajo otro perfil. Los percentiles de ocho peticiones describen el smoke local.
[Diagnóstico y conciliación de 100 VU](https://github.com/alexandergdlc/medstock/pull/48#issuecomment-7645836219).

## Índice de evidencias

| ID | Material para revisión |
|---|---|
| E-01 | [Contexto](../../specs/analisis/01-contexto/01-contexto-y-problema.md) y [objetivos](../../specs/analisis/01-contexto/02-vision-objetivos-y-exito.md). |
| E-02 | [Procesos](../../specs/analisis/02-negocio/05-procesos-del-negocio.md), [estados](../../specs/analisis/05-modelos/13-estados-y-eventos.md) y [casos de uso](../../specs/analisis/04-casos-de-uso/10-casos-de-uso-e-historias.md). |
| E-03 | [Transición HLD/LLD](../../specs/analisis/08-gestion/27-transicion-hld-lld.md) y [circuito implementado](../diseno/circuito-solicitud-despacho.md). |
| E-04 | [Tareas Spec Kit](../../specs/001-trazabilidad-inventario/tasks.md) y [PR #46 con prueba y despliegue](https://github.com/alexandergdlc/medstock/pull/46). |
| E-05 | [Suite candidata](https://github.com/alexandergdlc/medstock/pull/51#issuecomment-7646089031) y [contención y rollback PostgreSQL](../spikes/pl-003-postgresql/README.md). |
| E-06 | [Recorrido con dos cuentas en ensayo](https://github.com/alexandergdlc/medstock/pull/46#issuecomment-7644414718) y [prueba en navegador con Worker y PostgreSQL QA](../../tests/e2e/inventario.spec.mjs). |
| E-07 | [Validación acotada de teclado y tamaños](https://github.com/alexandergdlc/medstock/pull/46#issuecomment-7644226470). |
| E-08 | [Medición HTTP por capa](https://github.com/alexandergdlc/medstock/pull/47#issuecomment-7644832601) y [cuarta sede en QA](https://github.com/alexandergdlc/medstock/pull/51#issuecomment-7646161430). La compilación local con la misma configuración redujo el JS inicial de 535,98 a 443,96 kB y de 147,32 a 127,07 kB con gzip. Capacidad máxima sin certificar. |
| E-09 | [Semilla VD-01](../../db/seeds/vd01.sql), [comparación de planes](https://github.com/alexandergdlc/medstock/pull/51#issuecomment-7646161430) y [pruebas de bloqueo](../spikes/pl-003-postgresql/README.md). |
| E-10 / E-11 | [Publicación de producción](https://github.com/alexandergdlc/medstock/pull/53#issuecomment-7680284015) y [verificador HTTP](../../scripts/verificar-ensayo.mjs) para DNS, HTTPS, caché de JS/CSS y exclusión de respuestas privadas. |
| E-12 | [CI de main](https://github.com/alexandergdlc/medstock/actions/runs/49162870836), [despliegue automático a validación](https://github.com/alexandergdlc/medstock/pull/50#issuecomment-7646045739), [reversión aislada](https://github.com/alexandergdlc/medstock/pull/46#issuecomment-7644147008) y [estado de CD en producción](produccion.md). |
| E-13 | [Perfil reproducible](../../tests/carga/cp01.k6.js) y [prueba mínima registrada](https://github.com/alexandergdlc/medstock/pull/51#issuecomment-7646161430). |
| E-14 | [Migraciones](../../db/migrate.sql), [semilla](../../db/seeds/qa.sql) y [arranque](../desarrollo-local.md). |
| E-15 | Este informe y su registro de versión y evidencias. |
| E-16 | [Recorrido escrito para el informe](manual-operacion.md). |
| E-17 | [Banco y configuración](../pl015-ayuda.md) y [36 corridas reales](https://github.com/alexandergdlc/medstock/pull/45#issuecomment-7644629002). |

## Conclusión

El recorrido comprobado conserva la relación entre saldo, lote, documento,
actor y sede. La combinación de transacción, FEFO, clave de operación y
verificación posterior permitió conciliar el despacho parcial. Los ensayos
distinguen el comportamiento de la aplicación, la medición mínima local y el
despliegue de ensayo. Antes de cerrar la entrega, se debe fijar una revisión
común para informe, manuales y código y actualizar este registro con su
identificador definitivo.
