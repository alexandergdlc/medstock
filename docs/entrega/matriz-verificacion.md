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
| 6 | Pruebas de extremo a extremo | Verificado en validación | [Recorrido manual de dos cuentas](https://github.com/alexandergdlc/medstock/pull/46#issuecomment-7644414718) y [caso automatizado en Chromium](../../tests/e2e/inventario.spec.mjs), con autorización y conciliación por lote. |
| 7 | Interfaz y experiencia de usuario | Verificado en el alcance | Cinco capturas, recorrido por teclado y comprobación de inicio de sesión y selección de sede con ventanas de 360 y 1366 px. La accesibilidad integral requiere evaluación adicional. |
| 8 | Escalabilidad del frontend y backend | Verificado en el alcance de 1 VU | [Medición HTTP por capa](https://github.com/alexandergdlc/medstock/pull/47#issuecomment-7644832601), módulos operativos de carga diferida y [alta de cuarta sede](https://github.com/alexandergdlc/medstock/pull/51#issuecomment-7646161430). Capacidad máxima sin certificar. |
| 9 | Escalabilidad de base de datos | Verificación técnica acotada | [VD-01 y comparación de planes](https://github.com/alexandergdlc/medstock/pull/51#issuecomment-7646161430) con 50 000 lotes y 500 000 filas de recepciones. Las pruebas confirman integridad para los escenarios ejecutados. Capacidad máxima en producción sin certificar. |
| 10 | Dominio, DNS y CDN | Verificado en producción | Resolución A y AAAA, HTTPS y CDN en [app.medstock.trade](https://app.medstock.trade/). [Registro de la publicación](https://github.com/alexandergdlc/medstock/pull/53#issuecomment-7680284015). |
| 11 | Implementación de caché | Verificado en producción | JavaScript y CSS con `HIT`, un año de caché inmutable y HTTP 304 al revalidar. El endpoint privado devuelve 401 con `no-store` sin una sesión. |
| 12 | CI/CD | CI y CD de validación verificados | [CI de main](https://github.com/alexandergdlc/medstock/actions/runs/49162870836), [despliegue de validación](https://github.com/alexandergdlc/medstock/pull/50#issuecomment-7646045739) y [reversión](https://github.com/alexandergdlc/medstock/pull/46#issuecomment-7644147008). Producción activa desde una publicación manual. El flujo automático requiere su credencial y una corrida exitosa. |
| 13 | Pruebas de carga k6 | Verificado en el alcance | CP-01 local a 1 VU y dos sesiones, 8 peticiones, 0 errores, p95 de 898,06 ms y p99 de 1 021,03 ms. |
| 14 | Código fuente y base de datos en GitHub | Verificado | Código, migraciones, permisos y semillas reproducibles. PostgreSQL se aloja en Supabase y el respaldo verificado se conserva fuera de Git. |
| 15 | Informe final | Verificado | Informe monográfico de la entrega, actualización con producción, diagramas, cinco capturas del Anexo B y manuales. |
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

## Reproducción de extremo a extremo

El [flujo de CI](../../.github/workflows/ci.yml) ejecuta Chromium contra el
frontend compilado, el Worker local y PostgreSQL QA. El proveedor de identidad
está simulado con dos identidades y JWT firmados para la prueba. El Worker
verifica las firmas y los roles persistidos. La prueba inspecciona el recorrido,
el saldo antes y después de despachar y la denegación de acceso a otra sede.
GitHub Actions conserva el resultado como artefacto `inventario-e2e`.

El 13 de diciembre de 2026 la corrida local aprobó el recorrido. Se recibieron
5 unidades y se autorizaron 8 sin descontar existencias. El despacho aceptado
entregó 5, dejó 3 pendientes y agotó el lote. La consulta del inventario omite
el lote agotado y PostgreSQL concilió 5 entradas con 5 salidas. La regresión
del mismo código aprobó 24 de 24 pruebas unitarias y de integración.

- Preparar `medstock_qa` con migraciones, semilla y permisos del Worker como en CI.
- Compilar con `VITE_SUPABASE_URL=https://auth-qa.invalid` y
  `VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_fixture` mediante `npm run build`.
- Configurar `MEDSTOCK_TEST_ADMIN_URL` y `MEDSTOCK_TEST_API_URL` con las conexiones
  locales de QA. Ejecutar `npm exec -- playwright install --only-shell chromium`
  y `npm exec -- playwright test tests/e2e --workers=1`.

## Despliegue y defensa

La [guía de producción](produccion.md) identifica el secreto requerido y el registro
que debe quedar del primer despliegue desde GitHub. El [informe técnico](informe-tecnico.md)
reúne enlaces para sustentar FEFO, atomicidad, alcance, regresión y E-17. El docente
evalúa la explicación y el recorrido presentado.
