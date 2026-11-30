# PL-004 — Evidencia y decisiones del primer recorrido

El [ADR-001](../../docs/adr/0001-orientacion-stack-y-entornos.md) sigue propuesto.
Esta nota toma decisiones de diseño para un prototipo con datos sintéticos.

| Pregunta | Propuesta y fundamento | Alternativa o verificación pendiente |
|---|---|---|
| ¿Dónde confirmar el inventario? | En una transacción PostgreSQL. El ensayo local cubrió rollback y contención. El remoto confirmó un despacho, un rechazo, idempotencia y conciliación. | D1 u otro motor quedan como alternativas del ADR. Sigue pendiente el fallo inducido por el Worker remoto. |
| ¿Cómo desplegar el backend? | Un Worker modular conserva una sola frontera de negocio y reduce despliegues para la primera entrega. | Separar servicios requiere propiedad de datos, contrato y una necesidad verificable. |
| ¿Quién autoriza un despacho? | Un actor vinculado a Supabase Auth con asignación interna vigente. El ensayo remoto confirmó la denegación por sede y revocación con un JWT vigente. | Google y MFA siguen pendientes de validar. |
| ¿Qué datos se pueden reutilizar desde caché? | Recursos estáticos y, en futuros recorridos, vistas con tolerancia explícita a desactualización. | La confirmación y las consultas de saldo y permisos requieren el dato vigente. |
| ¿Cómo simular la jornada? | La sede define su zona y la API fija la fecha operativa por transacción. El perfil sintético usa las reglas DP-01 a DP-03. | Los perfiles reales y los formatos de vencimiento requieren validación operativa. |

Fuentes del proyecto: [resultados remotos](../../docs/spikes/pl-003-worker/ensayo-remoto.md#resultados-remotos-30-nov-2026),
[decisiones de negocio](../analisis/08-gestion/26-decisiones-y-cierre-de-negocio.md)
y [criterios de calidad](../analisis/06-calidad-y-validacion/16-drivers-y-escenarios-de-calidad.md).
Cuotas, presupuesto, carga y reversión del despliegue se conservan como
verificaciones pendientes del ADR.
