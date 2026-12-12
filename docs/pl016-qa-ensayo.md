# PL-016 · QA integral y promoción en ensayo

La [matriz de evidencias](../specs/analisis/06-calidad-y-validacion/28-plan-evidencias-sustentacion.md)
define los criterios. Usar cuentas y existencias sintéticas y registrar el
commit, la versión del Worker y el resultado de cada corrida.

| Evidencia | Comprobación | Estado |
|---|---|---|
| E-05 | Ejecutar CI con PostgreSQL QA. Comprobar FEFO, concurrencia y reintentos antes de promover. | Suite existente, volver a ejecutar para esta rama |
| E-06 | En ensayo, registrar recepción, solicitar desde otra cuenta, autorizar, despachar parcialmente y conciliar por lote. Repetir una consulta sin permiso para la sede. | Pendiente de corrida integral |
| E-07 | Probar el recorrido con teclado a 360 y 1366 px. Registrar carga, vacío, error, éxito y asociación de errores a campos. | Pendiente de corrida integral |
| E-10 | Resolver el subdominio y comprobar HTTPS y el CDN con el paquete real. | Línea base registrada |
| E-11 | Verificar cabeceras, revalidación y exclusión de la API. Comparar los recursos de dos builds con cambios de contenido. | Línea base registrada, configuración nueva por validar en vista previa |
| E-12 | Comprobar CI, publicación, versión activa y reversión en una vista previa aislada. | Publicación de referencia verificada, reversión pendiente |
| E-14 | Preparar PostgreSQL limpio, aplicar las migraciones y cargar la semilla de QA. | Reproducción prevista en CI |
| E-17 | Mantener las 23 de 36 corridas de procedimiento. | [Pendiente](https://github.com/alexandergdlc/medstock/pull/45#issuecomment-7639389052) |

## DNS, HTTPS y caché

El subdominio de ensayo es `medstock-app-ensayo.alexander-gomez-27.workers.dev`.
Para comprobar un despliegue, ejecutar `node scripts/verificar-ensayo.mjs`
con el origen HTTPS de ensayo o de una vista previa. Agregar `--linea-base`
después del origen solo al medir una versión sin la política de PL-016.
Guardar la salida JSON de cada corrida.

La línea base del 11 de diciembre de 2026 a las 21:17 (Lima), commit
`7c1a1a4`, versión `94a4d2d0`, resolvió IPv4 e IPv6 y devolvió HTTP 200
en la portada y en `/api/health`. El JS `/assets/index-ACI7LiDl.js` mostró
`MISS → HIT → HIT` en EZE y HTTP 304 al enviar su ETag. La API de sesión sin
credenciales respondió HTTP 401 con `Cache-Control: no-store`.

| Recurso | Identidad y vigencia | Actualización |
|---|---|---|
| JS y CSS públicos con huella de Vite | Ruta exacta, `public, max-age=31536000, immutable` | Un cambio de contenido genera otra ruta. |
| Portada y navegación de la SPA | Revalidación inmediata según Workers Static Assets | El HTML del despliegue referencia las huellas vigentes. |
| Retorno de autenticación | `no-store` | Cargar el retorno actual. |
| API, identidad, autorización, inventario y mutaciones | `no-store`, atendidos por el Worker | Cada operación usa la sesión y la fuente vigentes según el backend. |

Comparar dos despliegues con un cambio de JS o CSS. Registrar la URL anterior y la
nueva, su ETag, los códigos HTTP y `CF-Cache-Status`. Repetir desde el mismo punto
de presencia. Si la primera petición ya es `HIT`, anotarlo y usar un paquete con
huella nueva para observar `MISS`. La política de caché solo aplica a los
recursos enumerados por el build. [Cabeceras de Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/headers/).

## Promoción y reversión

1. Ejecutar los checks del PR y publicar una vista previa contra recursos de ensayo.
2. Registrar la versión, correr la comprobación HTTPS y ejecutar E-06 y E-07 con
   cuentas de QA. Confirmar que los registros por sede y lote concilian.
3. En la vista previa, identificar dos versiones compatibles con las migraciones y
   bindings activos. Volver a la anterior y verificar versión al 100 %, salud y
   una consulta autenticada. Restaurar la candidata y repetir la comprobación.
   La reversión del Worker no revierte PostgreSQL.
4. Tras la aprobación de promoción, integrar a `main` y verificar que Workers
   Builds publicó el commit, que la versión recibe todo el tráfico y que la
   comprobación HTTPS pasa. Conservar la versión anterior compatible para
   recuperación. [Reversión de Cloudflare Workers](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).
