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
una sola salida y un solo crédito. Quedan pendientes la pantalla y la
resolución documentada de faltantes.
