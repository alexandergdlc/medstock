# PL-004 — Tareas propuestas para el circuito de solicitud y despacho

Alcance de este borrador: HU-002, HU-003 como base de acceso y RF-066 de HU-009.
Los nombres de archivos de aplicación son destinos propuestos. La
[guía de validación](quickstart.md) define qué comprobar en cada etapa.

## Fase 1 — Preparación (PL-005)

- [ ] T001 Preparar los paquetes web y API en `apps/web/package.json` y `apps/api/package.json`, con arranque local desde un checkout limpio.
- [ ] T002 Preparar las migraciones versionadas y el reinicio de la semilla sintética en `db/migrations/` y `db/seeds/`. Separar la configuración por entorno.

## Fase 2 — Capacidades base (PL-006 y PL-007)

- [ ] T003 [HU-003] Resolver sesión, actor y asignación vigente por sede en `apps/api/src/acceso/`. Verificar sesión ausente, otra sede y revocación.
- [ ] T004 [HU-002] Definir el saldo por ubicación y lote, los ámbitos de bloqueo y la consulta de lotes elegibles en `apps/api/src/inventario/` y `db/migrations/`. Integrar la disponibilidad con catálogo y recepción de PL-007.

## Fase 3 — Demanda y autorización (PL-008)

**Prueba independiente.** Crear una solicitud de 100, autorizar 80 y comprobar
que quedan 20 por decidir, con el saldo físico intacto (CA-013 y CA-066).

- [ ] T005 [HU-002] Registrar solicitud, líneas y seguimiento en `apps/api/src/solicitudes/`. Controlar enteros positivos, duplicados y alcance del solicitante.
- [ ] T006 [HU-009] Registrar autorización versionada por línea, origen y rechazo explícito con motivo en `apps/api/src/solicitudes/autorizaciones.ts`. Rechazar versiones obsoletas.
- [ ] T007 [HU-002] Construir las vistas de solicitud, autorización y seguimiento en `apps/web/src/solicitudes/`.

## Fase 4 — Despacho, recuperación y auditoría (PL-009)

**Prueba independiente.** Confirmar dos solicitudes concurrentes sobre los
mismos lotes sin sobregiro, recuperar la constancia y conciliar el stock.
Verificar que un parcial de 12 sobre 20 requiere aceptación y deja 8 pendientes.

- [ ] T008 [HU-002] Implementar propuesta FEFO y consentimiento ligado a propuesta y cantidades en `apps/api/src/despachos/propuesta.ts` y `apps/api/src/despachos/consentimiento.ts`.
- [ ] T009 [HU-002] Implementar confirmación transaccional, bloqueo ordenado y resultado idempotente en `apps/api/src/despachos/confirmar.ts` y `db/migrations/`. Aplicar las restricciones y el orden del modelo lógico.
- [ ] T010 [HU-002] Implementar la recuperación por clave, constancia y lectura del evento en `apps/api/src/despachos/operaciones.ts` y `apps/api/src/auditoria/`. Revalidar el alcance antes de devolver el resultado.
- [ ] T011 [HU-002] Construir revisión FEFO, confirmación, estado incierto y constancia en `apps/web/src/despachos/`. Conservar la clave de la misma operación cuando se pierda la respuesta.
- [ ] T012 [HU-002] Automatizar en `apps/api/tests/despacho/` los escenarios CA-015 a CA-019, CA-041 y AM-02. Incluir competencia, fallo previo al commit y reintento.

## Fase 5 — Validación y evidencias

- [ ] T013 [HU-002] Probar en `apps/web/tests/e2e/despacho.spec.ts` el recorrido de solicitante, Farmacia y Auditor con datos sintéticos. Cubrir rechazo de otra sede, parcial y recuperación.
- [ ] T014 Registrar el resultado de los casos en `specs/001-trazabilidad-inventario/quickstart.md` con versiones, comandos y evidencia sanitizada.

## Dependencias y estrategia

T001 y T002 preparan el entorno. T003 y T004 son requisitos del circuito.
El incremento de demanda sigue T005 → T006 → T007. T008 precede a T009.
Con el contrato acordado, T011 puede avanzar con respuestas sintéticas mientras
se construyen T009 y T010. T012 y T013 validan la integración real antes de
registrar evidencia. La implementación de reservas, los demás recorridos de
negocio y la prueba de carga conservan sus entregables del
[plan de entrega](../../docs/plan-entrega-2026-12-04.md).
