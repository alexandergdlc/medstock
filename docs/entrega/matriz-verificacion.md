# Matriz de verificación de la entrega

Corte del 13 de diciembre de 2026. La referencia de la entrega académica es
`entrega-is488-2026-ii`, commit `72313f7`. El puntaje corresponde a la evaluación.
La rúbrica se verifica con evidencia de implementación, validación y publicación.
Los resultados de capacidad y el estado de producción se indican por separado.

| N.º | Criterio | Estado | Evidencia y alcance |
|---|---|---|---|
| 1 | Identificación del problema y requerimientos | Verificado | Alcance, catálogo RF/RNF y criterios de aceptación con identificadores. |
| 2 | Análisis y diseño del sistema | Verificado | Procesos, casos de uso, estados, modelo de datos e interfaces. |
| 3 | Arquitectura de bajo y alto nivel | Verificado | Fronteras entre web, API, autenticación y datos. Secuencia de despacho, esquema físico y decisiones de arquitectura. |
| 4 | Desarrollo basado en SDD | Verificado | Especificación, plan y tareas vinculados a incrementos y pruebas. |
| 5 | Pruebas unitarias e integración | Verificado | Node Test Runner para web y API. Integración del Worker con PostgreSQL, JWT, permisos, movimientos, concurrencia FEFO e idempotencia. |
| 6 | Pruebas de extremo a extremo | Verificado en validación | Recorrido autenticado de dos cuentas desde recepción hasta conciliación. La evidencia principal es un recorrido manual documentado. |
| 7 | Interfaz y experiencia de usuario | Verificado en el alcance | Pantallas operativas, cinco capturas del circuito y recorrido con teclado. Evaluación formal de accesibilidad fuera del alcance medido. |
| 8 | Escalabilidad del frontend y backend | Parcial | Capturas, medición mínima por capa y alta de cuarta sede sin cambios de código. Capacidad máxima y renderizado bajo carga pendientes. |
| 9 | Escalabilidad de base de datos | Verificación técnica acotada | VD-01 con 50 000 lotes y 500 000 movimientos, planes de ejecución y conciliación. Capacidad en producción pendiente. |
| 10 | Dominio, DNS y CDN | Verificado en validación | DNS, TLS y CDN del destino desplegado. La apertura de `app.medstock.trade` se comprueba al publicar producción. |
| 11 | Implementación de caché | Verificado en validación | Activos con caché inmutable y revalidación 304. Respuestas privadas con `no-store`. |
| 12 | CI/CD | Verificado en validación | CI verde en la revisión etiquetada y despliegue automático del entorno de validación. Flujo de producción preparado, pendiente de ejecución. |
| 13 | Pruebas de carga k6 | Verificado en el alcance | CP-01 local a 1 VU y dos sesiones, 8 peticiones, 0 errores, p95 de 898,06 ms y p99 de 1 021,03 ms. |
| 14 | Código fuente y base de datos en GitHub | Verificado | Código, migraciones, permisos y semillas reproducibles. PostgreSQL se aloja en Supabase y el respaldo verificado se conserva fuera de Git. |
| 15 | Informe final | Verificado | Informe monográfico de 31 páginas, manuales y evidencias en la entrega. |
| 16 | Presentación y dominio del tema | Pendiente de evaluación | Recorrido escrito disponible. La presentación y el dominio se evalúan por el docente. |

## Pruebas unitarias y de integración

- Las [pruebas de web](../../apps/web/tests) comprueban el flujo OAuth y los
  indicadores, con entradas controladas. Usa `node --test apps/web/tests/*.test.mjs`.
- Las [pruebas de API](../../apps/api/tests) cubren la validación de la sesión,
  el filtrado de ayuda y la respuesta ante errores. Las de integración
  usan un Worker y PostgreSQL con esquema migrado y un rol de aplicación
  separado. Comprueban recepción idempotente, autorización sin mover stock,
  dos despachos concurrentes, reservas, traslados, controles y planeamiento.
- [GitHub Actions](../../.github/workflows/ci.yml) prepara la base desechable,
  aplica dos veces migraciones y semilla y ejecuta
  `node --test apps/api/tests/*.test.mjs`. La [CI de la revisión etiquetada](https://github.com/alexandergdlc/medstock/actions/runs/49020141820)
  terminó correctamente. El [registro de regresión](https://github.com/alexandergdlc/medstock/pull/51#issuecomment-7646161430)
  conserva 24 de 24 comprobaciones y CP-01.
- El [recorrido autenticado](https://github.com/alexandergdlc/medstock/pull/46#issuecomment-7644414718)
  usa la interfaz, dos cuentas y la conciliación de 10 recibidas, 8 autorizadas,
  5 despachadas, 3 pendientes y 5 unidades libres por lote.
