# Ampliaciones de requisitos y aceptación

Fecha: 2026-11-05. Mantiene los 68 RF y sus CA existentes. Esta tabla identifica y
especializa verificaciones adicionales; AM no sustituye los CA canónicos ni añade
capacidades silenciosamente. Todo AM debe enlazarse a una prueba en diseño.

| ID | Requisitos afectados | Ampliación / aceptación adicional | Criterios |
|---|---|---|---|
| AM-01 | RF-001, RF-002, RF-038; RNF-002 | Separar identidad de rol. Una identidad válida sin asignación no opera; modificar sede en la petición no eleva permisos; revocar rol impide la próxima operación. Registrar acceso denegado sin token ni contraseña. | EV-05, EV-06 |
| AM-02 | RF-009, RF-016, RF-018, RF-039; RNF-001, RNF-008 | Interrumpir entre pasos de confirmación: documento, saldo y auditoría quedan todos confirmados o ninguno. Repetir identidad de operación devuelve el mismo resultado; cambiar contenido la rechaza. | EV-03, EV-05, EV-09 |
| AM-03 | RF-015, RF-044, RF-047, RF-048, RF-054; RNF-013, RNF-014 | Dos actores compiten por el mismo lote; no se sobrecompromete. En T exacto no se consume reserva vencida, aunque no haya ejecutado el job de limpieza. Bloqueo concurrente se revalida. | EV-05, EV-13 |
| AM-04 | RF-017, RF-041, RF-042, RF-043, RF-066 | Autorizar 100, entregar 40: saldo pendiente 60. Cancelar 20 del remanente: entregado 40, cancelado 20, pendiente 40. Reservar no cuenta como entregar ni disminuye físico. | EV-02, EV-06 |
| AM-05 | RF-021, RF-022, RF-023; RNF-001 | Expedir 20 y recibir 12: quedan 8 en tránsito. Repetir recepción no acredita otras 12. Daño entra segregado; faltante no se da de baja automáticamente. | EV-05, EV-06 |
| AM-06 | RF-024, RF-025, RF-059, RF-060, RF-061 | Dos devoluciones concurrentes no superan saldo retornable. Retorno entra en cuarentena; aceptación requiere responsable y evidencia; una línea pendiente no libera stock. | EV-05, EV-06 |
| AM-07 | RF-027, RF-030, RF-055, RF-057, RF-058 | Autoaprobación de ajuste/baja rechazada; cambio de versión o revocación invalida ejecución. Una segunda cuenta de prueba representa otro usuario, no una validación profesional real. | EV-05, EV-06 |
| AM-08 | RF-010, RF-034, RF-035, RF-040; RNF-009, RNF-017 | Consultas/exportaciones respetan ámbito, corte y paginación. Mostrar vacío/carga/error y datos desactualizados; impedir fórmulas ejecutables al abrir CSV. | EV-07, EV-11 |
| AM-09 | RF-032, RF-033, RF-039, RF-064; RNF-007 | Alterar, quitar y truncar eventos en una copia de ensayo; verificar contra referencia independiente. Conciliar físico, compromisos y tránsito antes/después de restauración. | EV-05, EV-09 |
| AM-10 | RF-065, RF-067, RF-068; RNF-006 | Agregar sede sin recompilar. Demanda cero/insuficiente indica no calculable; traslados no se cuentan como consumo; propuesta de redistribución no mueve stock. | EV-05, EV-08 |

## Calidad especializada

Se incorporan RNF-019 a RNF-025 al [catálogo de calidad](09-requisitos-de-calidad-y-restricciones.md):
DNS/CDN, caché, CI/CD, reproducción de datos, prueba de carga, observabilidad y
estrategia de pruebas. Son obligaciones verificables del proyecto académico, no
SLA de producción. Los objetivos p95 previos conservan su estado propuesto hasta
medición y aceptación de perfil/presupuesto.

## Ampliaciones diferidas de alcance

La integración CSV/API de demostración necesita especificación propia con actor
externo, permisos, formato, duplicados, errores y aceptación antes de crear nuevos
RF/CU. [Interoperabilidad](../07-interoperabilidad/README.md) conserva ese estado.
RAG requerirá fuentes autorizadas, citas, control de acceso, abstención y evaluación
con preguntas conocidas. No se incorpora prescripción ni modificación de stock por IA.
Esto identifica el trabajo pendiente sin declarar que sus contratos o pruebas existen.
