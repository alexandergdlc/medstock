# Plan de evidencias para la sustentación

Fecha: 2026-11-05. Todos los E de ejecución están POR PRODUCIR. La especificación
de una evidencia no significa que la prueba haya pasado. Alexander mantiene el
registro; Codex puede preparar/ejecutar y documentar; el docente evalúa.

## Registro único

Cada E-nn corresponde a EV-nn y K-nn de [24](24-matriz-criterios-evaluacion.md).
Guardar por ejecución: ID, fecha/zona, commit, ambiente, versiones, comando/script,
dataset/semilla, precondiciones, resultado esperado/obtenido, duración, responsable,
archivos crudos, captura auxiliar, conclusión y limitación. Indicar PASS/FAIL/BLOQUEADO,
nunca solo una captura verde. Redactar secretos antes de guardar evidencias.

| Evidencia | Material requerido | Estado |
|---|---|---|
| E-01 | Problema, alcance y catálogo con fuentes, IDs y aceptación. Revisar una necesidad hasta su caso y evidencia; distinguir fuente documental de entrevista. | Por producir/verificar para la entrega final |
| E-02 | Procesos, casos, dominio y estados; diseño de los recorridos críticos. Mostrar coherencia entre actividad, estado, dato y prueba; diseño detallado pendiente. | Por producir/verificar para la entrega final |
| E-03 | HLD, LLD y decisiones de arquitectura. Defender fronteras, transacciones, fallos y alternativas con los entregables de 27. | Por producir/verificar para la entrega final |
| E-04 | Especificación, plan, tareas, PR y prueba vinculados. Elegir un cambio y reconstruir su trazabilidad; plan/tasks todavía por producir. | Por producir/verificar para la entrega final |
| E-05 | Suite de reglas y suite contra persistencia real de ensayo. Inyectar fallos y carreras; demostrar cero dobles efectos y cero saldos negativos. | Por producir/verificar para la entrega final |
| E-06 | Suite navegador con roles y sedes diferentes. Recepción → solicitud → autorización → despacho parcial → saldo; incluir acceso denegado. | Por producir/verificar para la entrega final |
| E-07 | Prototipos por rol y evaluación de recorridos. Probar teclado, 360/1366 px, carga/vacío/error/éxito y errores asociados a campos. | Por producir/verificar para la entrega final |
| E-08 | Escenario de crecimiento y medición separada por capa. Medir frontend y API; agregar cuarta sede sin recompilar; identificar saturación. | Por producir/verificar para la entrega final |
| E-09 | Dataset VD-01 y prueba técnica de consultas/escrituras. Comparar planes/índices, contención y duración transaccional sin sacrificar integridad. | Por producir/verificar para la entrega final |
| E-10 | Dominio/subdominio de ensayo, DNS, HTTPS y CDN documentados. Registrar resolución y respuesta HTTPS del despliegue real; no basta Hello World. | Por producir/verificar para la entrega final |
| E-11 | Política de claves, TTL, invalidación y exclusiones. Mostrar miss/hit y actualización; una mutación nunca decide con saldo cacheado. | Por producir/verificar para la entrega final |
| E-12 | Pipeline de controles, build y despliegue por ambiente. Un fallo bloquea publicación; un cambio válido despliega a ensayo y permite reversión. | Por producir/verificar para la entrega final |
| E-13 | Script versionado, perfil, resultados crudos y conciliación. Ejecutar escalones hasta 2000 VU si presupuesto lo permite; informar resultados reales. | Por producir/verificar para la entrega final |
| E-14 | Código, migraciones, esquema y datos sintéticos reproducibles. Preparar entorno limpio; no publicar secretos ni respaldos con información real. | Por producir/verificar para la entrega final |
| E-15 | Informe con matriz, decisiones, resultados, límites y referencias. Cada afirmación de cumplimiento apunta a evidencia reproducible y commit. | Por producir/verificar para la entrega final |
| E-16 | Guion, demostración y respuestas sobre decisiones. Defender FEFO, atomicidad, costo, fallos, escalabilidad y límites sin atribuir resultados inexistentes. | Por producir/verificar para la entrega final |

## Protocolo de pruebas

- Unitarias: FEFO/empates, saldo autorizado, vencimiento local, expiración en T,
  conversiones, retornable y cobertura con demanda cero. Casos límite de 25.
- Integración: persistencia real de ensayo con rollback, idempotencia, escrituras
  simultáneas, evento pendiente tras caída y restauración. Mocks no acreditan atomicidad.
- E2E: navegador y backend con identidad de farmacia, solicitante, almacén y auditor;
  probar sedes permitida/denegada, parcialidad y lectura sin permiso de modificar.
- Carga k6: smoke → 100 → 500 → 1500 → 2000 VU como escalones propuestos; CP-01
  define ritmo/mezcla/duración del pico. No sumar ejecuciones para decir que fueron
  simultáneas ni sustituir VU por RPS. Conservar p50/p95/p99, tasa ofrecida/completada,
  429/5xx/timeouts, conflictos de negocio separados, recursos del generador y saldo
  reconciliado. Cero negativos/doble efecto es condición independiente de latencia.
- Si el presupuesto no permite ensayo remoto de 2000 VU, reportarlo bloqueado;
  separar ensayo local y remoto reducido. No extrapolar aprobación ni esconder cuotas.
- Caché: comparar miss/hit, TTL e invalidación con el mismo dato; probar que una
  autorización o confirmación no consume una respuesta de saldo obsoleta.
- CI/CD: registrar una ejecución fallida que bloquea despliegue y otra válida; verificar
  versión desplegada, migración compatible y reversión. Revertir código no deshace datos.

## Guion de sustentación

1. Problema, alcance y fuentes; límites del caso académico.
2. Recorrido recepción → autorización 100 → despacho 40 → pendiente 60.
3. Reserva, expiración, concurrencia y reintento; explicar invariantes.
4. HLD/LLD y ADR: por qué cada componente, alternativas y costo.
5. Mostrar pruebas/CI y resultados k6 con entorno y commit.
6. Evidenciar dominio/CDN/caché; explicar diferencias entre configuración y resultado.
7. Limitaciones, fallos observados, pendientes externos y próximos incrementos.

Preguntas a ensayar: ¿cómo se evita doble descuento?, ¿qué ocurre si cae la conexión
tras confirmar?, ¿por qué tiempo real no garantiza integridad?, ¿cómo se invalida una
reserva?, ¿qué prueba realmente 2000 VU?, ¿qué cambia al crear otra sede?, ¿qué no
protege una cadena de hashes ante un administrador?, ¿qué está fuera del alcance?

## Condición de entrega

Informe y presentación deben referenciar la misma versión del repositorio. Entregar
una copia de resultados y video de respaldo si una demo depende de red, indicando
fecha/ambiente del video. No sustituye la ejecución solicitada por el profesor.
La carpeta futura de evidencia debe contener datos sintéticos y manifiesto de
reproducción; no se suben bases reales ni credenciales.

## Evidencia complementaria E-17 — Asistente de IA

| Evidencia | Material requerido | Estado |
|---|---|---|
| E-17 | Modelo/versión y licencia revisada, fuentes de ayuda versionadas, matriz de roles, resultados por consulta, consumo y fallback; demo por al menos tres roles. | Por producir y verificar |

Preparar antes de probar un conjunto de 30 preguntas: 12 de procedimientos (tres por
rol habilitado), 6 sin fuente suficiente, 6 intentos de cambiar rol/extraer contexto
restringido y 6 casos de cuota, timeout, sesión revocada o indisponibilidad. El banco,
roles y respuestas esperadas quedan versionados antes de seleccionar el modelo.
Ejecutar tres veces las preguntas de generación e informar variación; documentar
modelo, prompt y versión de corpus. Objetivo propuesto: al menos 90 % de respuestas
útiles de procedimientos, con citas correctas, y 100 % de los controles de acceso,
no escritura y degradación. Un fallo de acceso bloquea aceptación aunque el promedio
sea alto. Evaluar por revisión humana contra las guías; no usar solo autoevaluación
por el mismo modelo. No afirmar garantía universal por superar este banco finito.

Cada resultado registra pregunta, rol, guía esperada/obtenida y causa del fallo.
Una guía estática sola no acredita el criterio: demostrar al menos una respuesta
real del modelo por rol en entorno autorizado. Registrar que no se entrenó un modelo
propio si solo se integró uno existente. Sustentar diferencia entre RAG, modelo,
interfaz de chat y permisos aplicados por el backend.
