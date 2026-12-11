# PL-013 · Controles de lotes, ajustes, bajas y auditoría

El flujo aplica [RN-021 a RN-025 y RN-040](../specs/analisis/02-negocio/07-reglas-del-negocio.md),
[RF-026 a RF-033](../specs/analisis/03-requisitos/08-requisitos-funcionales.md#rf-026--registrar-conteo)
y [RF-055 a RF-058](../specs/analisis/03-requisitos/08-requisitos-funcionales.md#rf-055--solicitar-autorización-vinculada).

- **Control del lote.** Responsable farmacéutico bloquea, registra retiro o
  libera con motivo y evidencia. Cada control afecta todas las ubicaciones
  de la sede seleccionada. En un retiro se pueden consultar saldos, traslados
  en tránsito y despachos anteriores del lote en las sedes asignadas. El
  bloqueo segrega la disponibilidad, mientras que el saldo físico conserva
  el lugar y la condición registrados.
- **Conteo, ajuste y baja.** El conteo guarda cantidad física y saldo de corte.
  La propuesta fija sede, ubicación, producto, lote, condición, diferencia,
  motivo y evidencia. Un responsable distinto decide. El operador confirma
  en una operación posterior, con revalidación del permiso del aprobador,
  saldo, compromisos y devoluciones aún por evaluar. Un cambio de contenido
  exige otra propuesta y decisión. La baja descuenta unidades en cuarentena.
- **Auditoría.** El auditor puede consultar los eventos de los controles
  y cambios de asignaciones registrados desde la migración 010. Los filtros
  de búsqueda no limitan la revisión de la cadena de la sede. Para verificar
  un cierre, conserva su secuencia y huella en un medio independiente y
  proporciónalas en una consulta posterior. El verificador informa el primer
  punto de anomalía que puede localizar y distingue el resultado sin referencia
  independiente. La huella detecta alteraciones frente a ese cierre.

En **Mi acceso → Controles de inventario**, selecciona una sede y consulta
el producto y lote. El mismo panel muestra propuestas y los botones de
decisión y ejecución según los permisos de la cuenta.

| Ruta dentro de la sede | Operación |
| --- | --- |
| `GET /controles/lotes` | Consultar historial, saldos, tránsito, despachos y propuestas del lote. |
| `POST /controles/lotes` | Bloquear, liberar o registrar retiro con Idempotency-Key. |
| `POST /controles/operaciones` | Registrar conteo o proponer ajuste/baja con Idempotency-Key. |
| `POST /controles/operaciones/{id}/decision` | Aprobar o rechazar la propuesta. |
| `POST /controles/operaciones/{id}/ejecucion` | Aplicar el movimiento aprobado. |
| `GET /controles/auditoria` | Filtrar eventos y comprobar la cadena por sede. |

Antes de publicar, aplicar la migración 010 y
[los permisos del Worker](../db/roles/controles-api.sql).
