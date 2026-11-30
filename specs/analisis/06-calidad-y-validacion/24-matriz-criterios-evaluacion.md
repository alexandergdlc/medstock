# Trazabilidad de los 16 criterios de evaluación

Fecha: 2026-11-05. Estado: incorporación documental; no certifica implementación.
Fuente primaria: «Criterios del Trabajo Final.pdf», página 1, archivo proporcionado
por Alexander. Se conservan el orden y los nombres del PDF. La columna Puntaje
está vacía: no se asignan pesos ni se calcula una nota estimada.
La captura enviada el 30 de noviembre de 2026 confirma los mismos 16 criterios,
el mismo orden y la columna de puntaje vacía.

El PDF no prescribe marcas, microservicios ni IA/RAG como criterios independientes.
Esos objetivos conversados deben justificar su utilidad y no reemplazan ninguno de
los 16 criterios. Tampoco especifica 2000 VU: esa meta procede del acuerdo del proyecto.

## Matriz canónica

| ID | Criterio literal | Requisitos relacionados | Entregable requerido | Criterio de cierre verificable | Evidencia / tarea |
|---|---|---|---|---|---|
| EV-01 | Identificación del problema y requerimientos | RF-001 a RF-068; RNF-001 a RNF-018 | Problema, alcance y catálogo con fuentes, IDs y aceptación | Revisar una necesidad hasta su caso y evidencia; distinguir fuente documental de entrevista | E-01 / K-01 |
| EV-02 | Análisis y diseño del sistema | RF-009, RF-016, RF-022, RF-025; RNF-001 | Procesos, casos, dominio y estados; diseño de los recorridos críticos | Mostrar coherencia entre actividad, estado, dato y prueba; diseño detallado pendiente | E-02 / K-02 |
| EV-03 | Arquitectura de Bajo y alto nivel | RNF-001, RNF-006, RNF-008, RNF-011 | HLD, LLD y decisiones de arquitectura | Defender fronteras, transacciones, fallos y alternativas con los entregables de 27 | E-03 / K-03 |
| EV-04 | Desarrollo basado en SDD | RNF-011, RNF-018 | Especificación, plan, tareas, PR y prueba vinculados | Elegir un cambio y reconstruir su trazabilidad; plan/tasks todavía por producir | E-04 / K-04 |
| EV-05 | Pruebas unitarias e integracion | RF-015, RF-016, RF-048, RF-060; RNF-001, RNF-013 | Suite de reglas y suite contra persistencia real de ensayo | Inyectar fallos y carreras; demostrar cero dobles efectos y cero saldos negativos | E-05 / K-05 |
| EV-06 | Pruebas End to End | RF-001, RF-009, RF-013, RF-016, RF-022; RNF-002 | Suite navegador con roles y sedes diferentes | Recepción → solicitud → autorización → despacho parcial → saldo; incluir acceso denegado | E-06 / K-06 |
| EV-07 | Interfaz y experiencia de usuario | RF-040, RF-043, RF-045; RNF-009, RNF-010 | Prototipos por rol y evaluación de recorridos | Probar teclado, 360/1366 px, carga/vacío/error/éxito y errores asociados a campos | E-07 / K-07 |
| EV-08 | Escalabilidad del Frontend y backend | RNF-003, RNF-004, RNF-005, RNF-006 | Escenario de crecimiento y medición separada por capa | Medir frontend y API; agregar cuarta sede sin recompilar; identificar saturación | E-08 / K-08 |
| EV-09 | Escalabilidad de Base de datos | RNF-001, RNF-005, RNF-013 | Dataset VD-01 y prueba técnica de consultas/escrituras | Comparar planes/índices, contención y duración transaccional sin sacrificar integridad | E-09 / K-09 |
| EV-10 | Configuración de dominio y/o subdominio DNS y CDN | RNF-010, RNF-019 | Dominio/subdominio de ensayo, DNS, HTTPS y CDN documentados | Registrar resolución y respuesta HTTPS del despliegue real; no basta Hello World | E-10 / K-10 |
| EV-11 | Implementación Cache | RF-010, RF-015, RF-016; RNF-020 | Política de claves, TTL, invalidación y exclusiones | Mostrar miss/hit y actualización; una mutación nunca decide con saldo cacheado | E-11 / K-11 |
| EV-12 | CI/CD | RNF-011, RNF-021 | Pipeline de controles, build y despliegue por ambiente | Un fallo bloquea publicación; un cambio válido despliega a ensayo y permite reversión | E-12 / K-12 |
| EV-13 | Pruebas de Carga k6 | RNF-003, RNF-004, RNF-005, RNF-012 | Script versionado, perfil, resultados crudos y conciliación | Ejecutar escalones hasta 2000 VU si presupuesto lo permite; informar resultados reales | E-13 / K-13 |
| EV-14 | Codigo fuente y base de datos en Github | RNF-011, RNF-022 | Código, migraciones, esquema y datos sintéticos reproducibles | Preparar entorno limpio; no publicar secretos ni respaldos con información real | E-14 / K-14 |
| EV-15 | Informe Final | RNF-011 | Informe con matriz, decisiones, resultados, límites y referencias | Cada afirmación de cumplimiento apunta a evidencia reproducible y commit | E-15 / K-15 |
| EV-16 | Presentación y dominio del Tema | RNF-011 | Guion, demostración y respuestas sobre decisiones | Defender FEFO, atomicidad, costo, fallos, escalabilidad y límites sin atribuir resultados inexistentes | E-16 / K-16 |

## Lectura de estados

Los 16 criterios tienen trazabilidad documental. EV-01, EV-02 y EV-04 tienen
base documental existente. EV-03 cuenta con la transición a diseño. Para EV-05
hay evidencia parcial del [ensayo de integración HTTP del despacho](../../../docs/spikes/pl-003-worker/README.md)
con datos sintéticos, incluidos concurrencia, recuperación y permisos por sede.
Faltan las pruebas unitarias de la aplicación y la cobertura de los demás flujos.

Para EV-12, el [workflow de CI](../../../.github/workflows/ci.yml) valida documentación
y despacho. La [ejecución #2](https://github.com/alexandergdlc/medstock/actions/runs/46357076332)
confirmó los controles documental y SQL en main tras el PR #18. Aún queda por
evidenciar el bloqueo de la publicación ante fallos, el despliegue a ensayo y
la reversión. Los demás entregables de diseño, operación y sustentación se
acreditan según el plan de evidencias.

- Catálogo canónico: [RF](../03-requisitos/08-requisitos-funcionales.md) y [RNF](../03-requisitos/09-requisitos-de-calidad-y-restricciones.md).
- Cobertura de negocio: [matriz previa](15-trazabilidad-y-validacion.md).
- Ampliaciones: [25](../03-requisitos/25-ampliaciones-y-aceptacion.md).
- Diseño: [27](../08-gestion/27-transicion-hld-lld.md).
- Evidencias: [28](28-plan-evidencias-sustentacion.md).

Responsable de aceptación: Alexander; evaluación académica final: docente. Ninguna
tarea se marca terminada por nombrar la tecnología. Los resultados crudos, fallos y
limitaciones se conservan con la versión evaluada.

## Criterio complementario comunicado después del PDF

Petición de Alexander el 2026-11-05, quien informa que el docente también lo solicita.
No se altera ni se atribuye este texto a la página del PDF. Se mantienen los 16
criterios originales; el alcance total del proyecto se amplía a 17. Sin puntaje
comunicado, no se asigna peso ni se redistribuyen los anteriores.

| ID | Criterio adicional | Requisitos relacionados | Entregable requerido | Criterio de cierre verificable | Evidencia / tarea |
|---|---|---|---|---|---|
| EV-17 | Asistente de IA para ayudar a roles específicos a utilizar el sistema | RF-069; RNF-002, RNF-009, RNF-026, RNF-027 | Ayuda contextual en español con fuentes y alternativa estática | Demostrar modelo real, guías por rol, abstención, denegación, cuota y ausencia de cambios de inventario; evaluación documentada de E-17 | E-17 / K-17 |

Especificación y opción gratuita candidata: [29](../03-requisitos/29-asistente-ia-por-rol.md).
El nuevo criterio está especificado, no implementado ni verificado.
