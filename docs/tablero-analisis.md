# Tablero Kanban de análisis

Vista versionada de Issues; estado al publicar la revisión 0.3.0. Zona: America/Lima.
El historial de Git y los PR permiten reconstruir cambios. No es una vista de GitHub
Projects ni tiene automatización de estados. Flujo: Pendiente → Preparado → En curso
→ En revisión → Terminado. WIP: una tarea activa y dos iniciadas como máximo.

| Pendiente | Preparado | En curso | En revisión | Terminado |
|---|---|---|---|---|
| [#4 Parámetros](https://github.com/alexandergdlc/medstock/issues/4) | — | — | [#3 Revisión 0.3.0](https://github.com/alexandergdlc/medstock/issues/3) | — |
| [#5 Roles y fuentes](https://github.com/alexandergdlc/medstock/issues/5) | — | — | — | — |
| [#6 Entrega y carga](https://github.com/alexandergdlc/medstock/issues/6) | — | — | — | — |

## Registro de flujo

| Ítem | Inicio | Fin | Estado | Bloqueo |
|---|---|---|---|---|
| #3 | 2026-10-15 | — | En revisión al abrir el PR de esta rama | Espera revisión de Alexander; no validación sanitaria |
| #4 | — | — | Pendiente | Parámetros por definir |
| #5 | — | — | Pendiente | Sin profesional disponible; revisión documental posible |
| #6 | — | — | Pendiente | Confirmación docente y perfil de ensayo |

WIP al publicar: 1; terminados desde inicio de este registro: 0. Tiempo de ciclo:
sin ítems terminados todavía. Antigüedad se calcula desde la fecha de inicio al corte
de consulta; no se inventan métricas retroactivas del PR #2.

Cada Issue declara resultado, referencias y criterio de cierre. Solo #3 se vincula
al cierre de este PR; las otras permanecen abiertas. Revisar prioridades y bloqueos
semanalmente. Los estados de la tabla y de la descripción de Issue deben actualizarse
al cambiar; integrar este archivo no cierra por sí solo todos los pendientes.

Las reglas completas y SLE provisional están en
[organización SDD + Kanban](../specs/analisis/08-gestion/19-organizacion-agil-y-sdd.md).

## Corte 2026-11-05: preparación de evaluación

La tabla anterior es histórica de 0.3.0. PR #7 y #8 ya fueron integrados. El paquete documental actual está En revisión; no se cierran automáticamente #4–#6. Cada K corresponde a EV/E del mismo número en la [matriz](../specs/analisis/06-calidad-y-validacion/24-matriz-criterios-evaluacion.md). Alexander acepta resultados; Codex asiste. K no representa Issues nuevos ni un tablero Projects creado.

| Tarea | Resultado | Estado | Dependencia |
|---|---|---|---|
| K-01 | Problema, alcance y catálogo con fuentes, IDs y aceptación | Pendiente de evidencia final | Revisión del paquete actual |
| K-02 | Procesos, casos, dominio y estados; diseño de los recorridos críticos | Pendiente de evidencia final | Revisión del paquete actual |
| K-03 | HLD, LLD y decisiones de arquitectura | Pendiente de evidencia final | Revisión del paquete actual |
| K-04 | Especificación, plan, tareas, PR y prueba vinculados | Pendiente de evidencia final | Revisión del paquete actual |
| K-05 | Suite de reglas y suite contra persistencia real de ensayo | Pendiente de evidencia final | Diseño y código del incremento |
| K-06 | Suite navegador con roles y sedes diferentes | Pendiente de evidencia final | Diseño y código del incremento |
| K-07 | Prototipos por rol y evaluación de recorridos | Pendiente de evidencia final | Diseño y código del incremento |
| K-08 | Escenario de crecimiento y medición separada por capa | Pendiente de evidencia final | Diseño y código del incremento |
| K-09 | Dataset VD-01 y prueba técnica de consultas/escrituras | Pendiente de evidencia final | Diseño y código del incremento |
| K-10 | Dominio/subdominio de ensayo, DNS, HTTPS y CDN documentados | Pendiente de evidencia final | Diseño y código del incremento |
| K-11 | Política de claves, TTL, invalidación y exclusiones | Pendiente de evidencia final | Diseño y código del incremento |
| K-12 | Pipeline de controles, build y despliegue por ambiente | Pendiente de evidencia final | Diseño y código del incremento |
| K-13 | Script versionado, perfil, resultados crudos y conciliación | Pendiente de evidencia final | Diseño y código del incremento |
| K-14 | Código, migraciones, esquema y datos sintéticos reproducibles | Pendiente de evidencia final | Diseño y código del incremento |
| K-15 | Informe con matriz, decisiones, resultados, límites y referencias | Pendiente de evidencia final | Diseño y código del incremento |
| K-16 | Guion, demostración y respuestas sobre decisiones | Pendiente de evidencia final | Diseño y código del incremento |

Orden: revisar paquete → K-01/02/04 → K-03 (HLD y ADR) → LLD → implementación con K-05/06/07/12/14 → K-08/09/10/11/13 → K-15/16. Mantener WIP 1 activa; no iniciar todo simultáneamente. El criterio de cierre y evidencia de cada K está en 24/28.

## Tarea complementaria de IA

| Tarea | Resultado | Estado | Dependencia |
|---|---|---|---|
| K-17 | Asistente de ayuda por rol, fuentes, pruebas E-17 y control de cuota gratuita | Pendiente de implementación y evidencia | Guías de usuario, identidad y spike de modelo/costo |

La especificación está incorporada; K-17 no está terminada por integrar este PR.
Su implementación viene después del flujo básico y sus guías. No reemplaza K-01 a K-16.

## Corte histórico — 15 de noviembre de 2026

PR #9/#10 integrados. Las secciones anteriores se conservan como historia; no describen
trabajo de implementación ya terminado. Estado de ejecución actual y responsable en
[plan-entrega-tareas.json](plan-entrega-tareas.json), con vista inicial en
[cronograma](plan-entrega-2026-12-04.md). PL-001 En revisión; PL-002 Preparado;
PL-003 a PL-021 Pendiente. WIP iniciado: 1. No hay implementación iniciada ni nueva
vista GitHub Projects. Los K-01–K-17 mantienen su significado de evidencia final,
no se marcan como terminados por integrar documentos.

La [auditoría](auditoria-2026-11-15.md) registra el commit inspeccionado y brechas.
Actualizar JSON, vista y registro de evidencia en cada avance; no mover estados
solo por llegar la fecha. Revisión diaria durante el plan acelerado.

## Corte de entrega — 12 de diciembre de 2026

| Tarea | Estado | Evidencia y condición de cierre |
|---|---|---|
| PL-018 | En revisión | Regresión de acceso por sede, suite de integración, CP-01 a 1 VU y conciliación. Pendiente de integración. [PR #51](https://github.com/alexandergdlc/medstock/pull/51#issuecomment-7646161430). |
| PL-019 | En revisión | Informe técnico y manuales, con el recorrido escrito para la entrega académica. Pendiente de fijar la revisión común. [PR #52](https://github.com/alexandergdlc/medstock/pull/52). |
| PL-020 | Pendiente | El respaldo final y la etiqueta dependen de la revisión aprobada para entrega. |
| PL-021 | Pendiente | Depende de la publicación de la versión de entrega. |
