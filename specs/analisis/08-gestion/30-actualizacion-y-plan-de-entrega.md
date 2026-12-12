# Actualización de contexto y plan de entrega

Fecha: 2026-11-15. Fuente: actualización explícita de Alexander. Entrega: 2026-12-04,
hora por confirmar. Esta fecha sustituye las menciones anteriores a fecha no definida;
no convierte el análisis en implementación ni valida la operación clínica.

- [Auditoría de main](../../../docs/auditoria-2026-11-15.md).
- [Plan con hitos y dependencias](../../../docs/plan-entrega-2026-12-04.md).
- [Matriz ejecutable de tareas](../../../docs/plan-entrega-tareas.json).
- [Identidad, perfiles y entornos](../../../docs/entornos-identidad-2026-11.md).
- [ADR propuesto](../../../docs/adr/0001-orientacion-stack-y-entornos.md).

## Estado de las decisiones recibidas

| Tema | Clasificación | Efecto |
|---|---|---|
| Fecha 4 diciembre | Dato confirmado por propietario | PN-008 cierra fecha y rúbrica; hora/puntajes/detalle docente siguen por confirmar |
| Prioridad versión integrada y comprobable | Instrucción confirmada | Incrementos verticales con prueba/CI desde inicio |
| Google vía proveedor, no contraseñas propias | Dirección de diseño recibida | Especializa RF-001/RNF-002; contrato concreto depende del proveedor |
| RBAC y sede por operación | Ya requerido | RF-002, RNF-002/016; no reducir matriz a cuatro roles |
| Supabase/PostgreSQL/Auth | Propuesta preferida | Desplaza preferencia de investigación, no cierra PN-009 ni sustituye evidencia |
| MFA sensible | Recomendación por evaluar | ADR de identidad definirá acciones/nivel y verificación, no obligación implementada |
| Identidades sintéticas sin múltiples Gmail | Instrucción confirmada | Sesiones de ensayo reales; selector solo DEV aislado |
| DEV/QA/STAGING/PROD/DEMO/sandbox | Necesidades lógicas recibidas | Aislamiento explícito y mapeo físico por cuota; no seis nubes ya creadas |
| Presupuesto/carga | Prueba mínima acordada para el informe | CP-01 con 1 VU y dos sesiones QA. La capacidad máxima y cualquier presupuesto adicional quedan pendientes. |

El cronograma provisional se sustituye por el plan basado en auditoría. Cada K mantiene
su aceptación en 24/28; PL desglosa trabajo ejecutable sin renumerar RF/RN/CU/CA.
No se ejecutó speckit-plan/tasks/analyze; preparar plan técnico tras spikes/ADR. El
hecho de escribir este calendario no acredita esos entregables.
