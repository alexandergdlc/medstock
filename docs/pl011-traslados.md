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

El diseño de expedición y recepción sigue RN-018 y RN-019. La expedición
debe consumir únicamente libre elegible en origen bajo los bloqueos de
inventario existentes y acreditar tránsito por lote. La recepción debe
descontar del tránsito lo aceptado y observado, acreditar por condición y
conservar lo faltante. La prueba de cierre de PL-011 exige expedir 20,
recibir 12, dejar 8 en tránsito, segregar daños y verificar el reintento sin
doble crédito. La expedición, recepción, resolución de diferencias y
pantalla quedan pendientes.
