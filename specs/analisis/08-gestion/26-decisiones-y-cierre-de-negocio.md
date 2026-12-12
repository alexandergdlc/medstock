# Decisiones críticas y cierre para el prototipo

Fecha: 2026-11-05. El propietario encargó completar el análisis. Se consolidan sus
decisiones explícitas y se fijan decisiones de ingeniería para un prototipo académico
con datos sintéticos. Estas últimas son revisables en PR y no representan validación
sanitaria, entrevistas ni aprobación de una organización real.

## Decisiones de producto confirmadas

| ID | Decisión | Referencia | Cierre |
|---|---|---|---|
| DN-01 | Una cadena ampliable; central, almacenes por sede y farmacia principal ampliable. Tres sedes son semillas. | RF-065, RN-043 | Alcance cerrado |
| DN-02 | Autorizar antes de reservar o despachar. Solicitar/consultar no reserva. | RF-066, RN-016, RN-044 | Secuencia cerrada |
| DN-03 | Parcialidad explícita; saldo autorizado separado de entregado/cancelado/pendiente. | RF-017, RF-041 a RF-043 | Alcance cerrado |
| DN-04 | Stock en almacenes/farmacias; salida a servicio abandona custodia gestionada. | RN-035, PP-014 | Frontera cerrada |
| DN-05 | Optimizar disponibilidad y merma, sin promover movimientos innecesarios ni consumo clínico. | RN-045, RN-046 | Objetivo cerrado |
| DN-06 | Pagos y facturación propios excluidos; interoperabilidad sencilla y gratuita de demostración por especificar. | Alcance 03, carpeta 07 | Límite cerrado |

## Base operativa del prototipo (DP)

Estas elecciones habilitan diseñar con un perfil explícito. Sus números son datos de
ensayo, no valores legales ni recomendaciones clínicas. Para operación real se
mantienen los validadores de PP y PN.

| ID | Política | Elección del prototipo | Verificación |
|---|---|---|---|
| DP-01 | Unidades/lotes | Unidades discretas enteras; identidad producto+fabricante+código; conflictos de fecha quedan en revisión. No fraccionamiento. | AM-02; rechazo de cantidad fraccionaria y lote conflictivo |
| DP-02 | Fecha | Sedes iniciales America/Lima; instantes UTC y zona registrada. Vencimiento <= fecha local no elegible. Mes/año sin normalización validada permanece no elegible. | Día anterior/igual/posterior y cambio de fecha local |
| DP-03 | FEFO | Primera fecha de vencimiento, luego primera recepción en ubicación, luego ID. Reserva conserva lote si elegible; no hay reasignación silenciosa ni excepción para vencidos. | AM-03 |
| DP-04 | Reserva | Perfil de ensayo: 30 minutos desde confirmación del servidor. Farmacia autorizada crea/cancela por sede; no prórroga automática. En T expira; la operación revalida aun sin limpieza. Reasignar exige nueva reserva y auditoría. | AM-03, RNF-014 |
| DP-05 | Parciales | No editar cantidades ya atendidas. Cancelar únicamente remanente con responsable y motivo; anular/liberar compromisos relacionados atómicamente. | AM-04 |
| DP-06 | Aprobaciones | Matriz 04 como perfil de ensayo; separación de usuarios obligatoria en ajustes y bajas. Administrador sin facultad clínica implícita. Farmacia autoriza demanda de su sede. | AM-01, AM-07 |
| DP-07 | Traslados | Origen expide, destino confirma. Faltante conserva tránsito pendiente; daño recibido se segrega; resolver faltante requiere procedimiento autorizado. | AM-05 |
| DP-08 | Devoluciones | Referencia salida/lote y saldo retornable; cuarentena al recibir. Responsable farmacéutico de ensayo decide por línea con evidencia; remanente sigue pendiente. | AM-06 |
| DP-09 | Alertas/cobertura | Semilla de ensayo: alertas 90/60/30 días antes de vencimiento; demanda en ventana 30 días completos; cobertura baja <7 días y alta >60. Se versionan por sede/producto; sin historial suficiente o demanda cero: no calculable. | AM-10; probar límites exactos y cambio de versión |
| DP-10 | Categorías | Semillas solo con productos discretos y caducables; categorías especiales y no caducables excluidas del primer prototipo hasta política específica. | Validación de catálogo y exclusiones |

## Estado real de pendientes

| Pendiente | Cierre logrado ahora | Lo que continúa y condición de cierre |
|---|---|---|
| PN-001 | Perfil sintético definido por DP-01/02/08/10 | Validación farmacéutica para productos reales; no inventar normalización mes/año |
| PN-002 | Parámetros de ensayo definidos por DP-03/04/05/09 | Aceptación operativa externa y ajuste con datos reales |
| PN-003 | Circuito del prototipo definido por DP-06/07 | Validación de autoridades de una organización real |
| PN-004 | Alcance DN-01/04 y matriz de ensayo definida | Identidades y asignaciones reales; proveedor de identidad en ADR |
| PN-005 | Alcance mínimo de entrega acordado el 12 de diciembre de 2026 | CP-01 con 1 VU y dos sesiones QA. La capacidad máxima queda pendiente y cualquier ampliación requiere autorización. |
| PN-006 | Restauración coherente y referencia independiente obligatorias | Retención, RPO/RTO de producción y ubicación confiable; spike de restauración antes de operar |
| PN-007 | Sin cierre externo | No hay profesional/organización validados; impide alegar aptitud sanitaria real |
| PN-008 | Rúbrica incorporada en 24; actualización del 15 nov confirma entrega 4 dic | Hora límite y detalle docente de diagramas/puntajes no proporcionados |
| PN-009 | Frontera transaccional: saldo+documento+auditoría juntos, una fuente de verdad | Elección de motor y prueba de concurrencia/fallos antes de implementar despacho |

No se marca PN completo cuando solo se resolvió su perfil académico. El [registro
original](14-supuestos-riesgos-y-pendientes.md) conserva origen e historia de las PP.
Este documento fija el estado actual por ámbito; las PP siguen pendientes para uso
real. Cualquier cambio posterior debe revisar RF, CA, modelos y evidencia.
