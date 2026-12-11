# PL-011 · Traslados entre ubicaciones

El primer incremento implementa la solicitud (RF-020) y la autorización
de origen de RF-021. El responsable activo de la sede de destino solicita;
el responsable de origen autoriza. Ambos pueden consultar desde su ámbito,
al igual que el auditor asignado a una de las sedes del documento. El origen
y el destino se comparan como pares de sede y ubicación. Solicitar y
autorizar conservan el saldo físico. La repetición de una solicitud con la
misma clave y contenido devuelve la referencia original.

| Ruta | Operación |
| --- | --- |
| `POST /api/sedes/{destino}/traslados` | Solicitar con Idempotency-Key y líneas por producto. |
| `GET /api/sedes/{sede}/traslados/{id}` | Consultar el documento dentro de su ámbito. |
| `POST /api/sedes/{origen}/traslados/{id}/autorizacion` | Autorizar desde el origen y conservar el actor de la primera decisión. |

La expedición y recepción siguen RN-018 y RN-019. Farmacia y Almacén
expiden o reciben únicamente en su sede asignada. La expedición usa el
stock libre por FEFO y registra tránsito por lote. La recepción descuenta
del tránsito lo aceptado y dañado y acredita el destino como utilizable o
en cuarentena. Lo no recibido sigue en tránsito. Ambas escrituras toman
los bloqueos de inventario y se pueden repetir con la misma clave.

| Ruta | Operación |
| --- | --- |
| `POST /api/sedes/{origen}/traslados/{id}/expedicion` | Expedir el total autorizado con Idempotency-Key. |
| `POST /api/sedes/{destino}/traslados/{id}/recepciones` | Recibir por lote con Idempotency-Key y observación para daños. |

La prueba parte de 30 en origen. Expide 20 y recibe 12 (10 utilizables y 2
en cuarentena), dejando 8 en tránsito. Los reenvíos concurrentes conservan
una sola salida y un solo crédito.

Desde **Mi acceso**, selecciona una sede y abre la consulta de **Traslados**
con la referencia del documento. Farmacia y Almacén pueden expedir el total
autorizado desde el origen y recibir por lote en el destino. La tabla muestra
las unidades expedidas, aceptadas, dañadas y aún en tránsito. Una recepción
parcial conserva el remanente y la pantalla actualiza las existencias de la
sede tras confirmar una operación. Si se pierde la respuesta, el reintento
usa la misma clave y los mismos datos dentro de la sesión del navegador.

## Resolución de faltantes por lote

[RF-023 y CA-023](../specs/analisis/03-requisitos/08-requisitos-funcionales.md#rf-023--resolver-diferencia-de-traslado)
aplican [RN-019, RN-021 y RN-031](../specs/analisis/02-negocio/07-reglas-del-negocio.md).
Farmacia, Almacén o un responsable autorizado de destino registra la cantidad
faltante por lote con motivo y referencia de evidencia. La propuesta conserva
el saldo en tránsito. Un responsable de sede o responsable farmacéutico de
destino, distinto del solicitante, puede aprobarla. Al aprobar, se vuelve a
comprobar el saldo bajo el mismo bloqueo que usa recepción. El ajuste reduce
el tránsito y conserva la constancia y los saldos físicos de origen y destino.

| Ruta desde la sede de destino | Operación |
| --- | --- |
| `POST /api/sedes/{sede}/traslados/{id}/faltantes` | Registrar con Idempotency-Key, producto, lote, unidades, motivo y evidencia. |
| `POST /api/sedes/{sede}/traslados/{id}/faltantes/{faltante}/aprobacion` | Aprobar una vez con un usuario autorizado distinto. |

La migración 008 agrega las constancias y los ajustes de tránsito. Antes de
publicar este cambio, aplicar la migración y los permisos de
[traslados-api.sql](../db/roles/traslados-api.sql).
