# Plan de entrega MedStock — 4 de diciembre de 2026

Corte: 15 de noviembre, America/Lima. Fecha comunicada por Alexander; no se inventa
hora límite. Base: [auditoría](auditoria-2026-11-15.md), commit `9733a248956be5adaac90030b66c75ee8822afe7`.
Estado: plan candidato basado en componentes existentes; requiere revisión del PR.

## Resultado y viabilidad

Entregar una aplicación académica integrada con trazabilidad, entornos, pruebas y
los 17 criterios evidenciados. No equivale a habilitar una clínica real en producción.
No hay código funcional en la base: riesgo de plazo ALTO. Son 112 horas de trabajo
focalizado estimadas para el camino principal, sin velocidad histórica demostrada;
añadir 25–35 % de contingencia (aprox. 140–155 h en total). La disponibilidad humana
no está confirmada y Codex no representa un segundo desarrollador independiente.
Si no hay aproximadamente 7–8 h/día de capacidad efectiva y revisión en este periodo,
no es responsable prometer todo el alcance. El presupuesto y los bloqueos de acceso
también pueden impedir la fecha. Estas horas no garantizan capacidad ni calificación.

Se mantiene el objetivo de los 69 RF y 17 criterios; ninguno se elimina silenciosamente.
P0 = todo lo necesario para esos recorridos/criterios, aunque el catálogo lo llame P2.
P1 = pulido adicional y mayor automatización una vez pase P0. P2 = móvil nativo,
expansión de interoperabilidad externa, modelo IA propio, vector DB o microservicios
adicionales sin necesidad demostrada. P1/P2 no consumen tiempo del camino crítico.
El RAG mínimo/documentación y modelo real de EV-17 sí son parte de P0.

## Cronograma por resultados

Todos los IDs PL tienen responsable, RF, EV, evidencia y condición de cierre en
[plan-entrega-tareas.json](plan-entrega-tareas.json), fuente única del estado actual.
Esta tabla es su vista legible inicial, generada en el corte; actualizar ambas juntas.

| Ítem | Fechas mes-día | Resultado | Horas base | Dependencias | Estado al corte |
|---|---|---|---|---|---|
| PL-001 | 11-15 → 11-16 | Auditoría y plan basado en repositorio | 3 | — | En revisión |
| PL-002 | 11-16 → 11-16 | Cerrar perfil académico y riesgos de negocio | 3 | PL-001 | Preparado |
| PL-003 | 11-17 → 11-17 | Spikes y ADR: SQL, identidad, presupuesto | 6 | PL-002 | Pendiente |
| PL-004 | 11-18 → 11-18 | HLD, LLD, contratos y plan SDD | 6 | PL-003 | Pendiente |
| PL-005 | 11-19 → 11-19 | Esqueleto, entornos, CI, migraciones y semillas | 5 | PL-004 | Pendiente |
| PL-006 | 11-19 → 11-20 | Identidad, RBAC y red de sedes | 6 | PL-005 | Pendiente |
| PL-007 | 11-20 → 11-21 | Catálogo, recepción y consulta integrados | 8 | PL-006 | Pendiente |
| PL-008 | 11-22 → 11-22 | Demanda y autorización por línea | 4 | PL-007 | Pendiente |
| PL-009 | 11-22 → 11-23 | Despacho FEFO, parciales, reintentos y ledger | 8 | PL-008 | Pendiente |
| PL-010 | 11-23 → 11-24 | Reserva finita y conciliación de compromisos | 5 | PL-009 | Pendiente |
| PL-011 | 11-24 → 11-24 | Traslado origen, tránsito y destino | 5 | PL-010 | Pendiente |
| PL-012 | 11-25 → 11-25 | Devolución y evaluación por línea | 5 | PL-011 | Pendiente |
| PL-013 | 11-25 → 11-26 | Controles, ajustes, bajas y verificación de auditoría | 6 | PL-012 | Pendiente |
| PL-014 | 11-26 → 11-27 | Alertas, fechas, reportes y redistribución | 6 | PL-013 | Pendiente |
| PL-015 | 11-27 → 11-27 | Asistente IA por rol y guías | 4 | PL-014 | Pendiente |
| PL-016 | 11-28 → 11-28 | QA integral, STAGING, DNS/CDN/caché y promoción | 6 | PL-015 | Pendiente |
| PL-017 | 11-29 → 11-29 | k6 con carga mínima por capas | 6 | PL-016 | Alcance de entrega actualizado |
| PL-018 | 11-30 → 11-30 | Correcciones y regresión de versión candidata | 6 | PL-017 | Pendiente |
| PL-019 | 12-01 → 12-02 | Informe, manuales, despliegue y evidencias finales | 8 | PL-018 | Pendiente |
| PL-020 | 12-03 → 12-03 | Ensayo, respaldo y congelamiento | 4 | PL-019 | Pendiente |
| PL-021 | 12-04 → 12-04 | Entrega académica | 2 | PL-020 | Pendiente |

El 15–16 se cierra la línea base académica. El 17–18 se diseñan y prueban decisiones,
no se escriben solo diagramas sin validar motor/identidad. Desde el 19 cada incremento
incluye frontend, backend, datos, pruebas y CI. Los días 23–25 no se usan para empezar
el frontend desde cero. QA nace con el esqueleto; el 26–28 se consolida la promoción
a STAGING y la demostración. El 28–30 amplía pruebas existentes y corrige, no inicia
las primeras pruebas. Informe y evidencia se acumulan diariamente; 1–2 diciembre
se edita la versión final. Fechas con varios PL representan bloques secuenciales,
no trabajo paralelo ficticio. El JSON distribuye las horas base por día: ningún día
supera 8 h. Los huecos no asignados absorben contingencia y revisiones; si un bloqueo
los consume, reprogramar y avisar, no aumentar disponibilidad ficticiamente.

## Hitos y respuesta ante desvíos

| Puerta | Fecha máxima | Evidencia mínima | Si no se cumple |
|---|---|---|---|
| G1 | 16 nov | Perfil académico, roles inventariados, riesgos, rúbrica y plan revisados | No afirmar análisis cerrado; registrar pregunta pendiente con dueño |
| G2 | 18 nov | HLD/LLD + motor/autenticación decididos por spike; plan y tasks SDD | No implementar transacciones basadas en supuesto; replanificar ese mismo día |
| G3 | 21 nov | Login real y recepción→saldo ejecutados en QA, CI y migraciones | Detener funcionalidades secundarias y corregir la integración |
| G4 | 27 nov | Circuitos de stock y asistente básico integrados, pruebas por cambio | Congelar expansión; comunicar RF/EV en riesgo al propietario |
| G5 | 30 nov | E2E, carga, recuperación y controles con resultados; sin fallos críticos | No simular resultados; negociar alcance/fecha con docente si es necesario |
| G6 | 3 dic | Release congelada, informe/demo/backups de evidencia | Solo correcciones críticas con nueva regresión, sin ampliar funciones |

Un defecto de stock, autorización o pérdida de datos bloquea release. Una meta de
rendimiento incumplida se informa con resultados y limitaciones, no se renombra como
aprobada. Para la entrega se ejecuta CP-01 con 1 VU y se conserva el resultado
histórico de 100 VU como diagnóstico. La verificación local y el smoke remoto
tienen alcances distintos. Toda ampliación de carga o presupuesto requiere aprobación.

## Trabajo diario y Kanban

Responsable humano y aceptación: Alexander. Codex: análisis, propuesta de código,
verificación y preparación de PR; no ejecuta tareas futuras de forma autónoma por
la mera existencia de fechas. No hay recordatorios programados en este cambio.
Cada día: escoger primer PL preparado, revisar bloqueos, trabajar en rama, guardar
prueba con commit/ambiente/dataset, abrir PR y actualizar JSON/tablero. Una tarea En
revisión sigue contando WIP: 1 en curso, máximo 2 iniciadas contando revisión/bloqueo.
Si una tarea consume más de su bloque, actualizar fechas y efecto en la ruta crítica
el mismo día. Revisión diaria durante el plazo, sin fingir ceremonias Scrum.

Terminado exige comportamiento integrado, pruebas pertinentes, no secretos, evidencia
enlazada y aceptación. Fecha cumplida o PR abierto no equivale a terminado. Los K-01
a K-17 son criterios de aceptación amplios; PL los convierte en trabajo ejecutable.
Los Issues #4–#6 conservan partes abiertas: ver auditoría. No se cierran todos por
publicar un cronograma.

## Antes de comenzar implementación

- Revisar [identidad y entornos](entornos-identidad-2026-11.md), incluidas sesiones
  reales y selector exclusivamente DEV aislado.
- Resolver [ADR-001](adr/0001-orientacion-stack-y-entornos.md) con sus pruebas.
- Comprobar cuotas/presupuesto y acceso a proyectos de ensayo sin afectar otras apps.
- Generar plan técnico y tasks mediante Spec Kit; este calendario no los sustituye.
