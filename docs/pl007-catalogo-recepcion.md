# PL-007 · Catálogo, recepción y existencias

El incremento se rige por [RF-005 a RF-011 y CA-005 a CA-011](../specs/analisis/03-requisitos/08-requisitos-funcionales.md#rf-005--gestionar-catálogo), la [matriz de permisos](../specs/analisis/02-negocio/04-interesados-actores-y-permisos.md) y las [reglas RN-002 a RN-014](../specs/analisis/02-negocio/07-reglas-del-negocio.md). El primer recorrido cubre productos discretos, fechas completas y recepciones confirmadas. Las fechas parciales y el flujo de autorización para liberar cuarentena requieren su propio recorrido.

| Ruta | Operación y criterio |
| --- | --- |
| `GET /api/sedes/{sedeId}/catalogo` | Catálogo común activo para un trabajador autorizado en la sede. RF-005 y RF-006. |
| `POST /api/sedes/{sedeId}/catalogo` | El gestor asignado registra un producto y su primera presentación con un factor entero positivo. RF-005 y RF-006. |
| `POST /api/sedes/{sedeId}/recepciones` | El almacenero o farmacia de la sede confirma con origen, documento y líneas revisadas. La clave `Idempotency-Key` identifica el intento lógico. RF-007 a RF-009 y AM-02. |
| `GET /api/sedes/{sedeId}/existencias` | Consulta por ubicación, producto, lote y condición con paginación por cursor. RF-010. |

Cada recepción conserva el actor, la ubicación, las cantidades y el factor aplicado. El documento y las líneas se escriben en una sola transacción. Las existencias de este recorrido se calculan desde las líneas confirmadas. Cuarentena y vencimiento se excluyen del saldo disponible. El vencimiento se evalúa con la fecha operativa de la sede. El historial integral de RF-011 incorpora los enlaces de salida y recepción cuando se implemente el traslado.

La migración 003 y los permisos de [inventario](../db/roles/inventario-api.sql) se aplican en el entorno de ensayo antes de probar estas rutas. La cuenta PostgreSQL conserva su acceso de lectura a identidad y permisos. Las escrituras de inventario se habilitan de forma explícita para el entorno y se limitan a inserciones. La incorporación de salidas y reservas necesitará ampliar la proyección de existencias de acuerdo con el [modelo del circuito FEFO](../specs/001-trazabilidad-inventario/data-model.md).

## Pantalla operativa

En **Mi acceso**, selecciona la sede de trabajo. Las operaciones visibles se
ajustan a los roles de esa sede y la API comprueba los permisos en cada
solicitud. Catálogo muestra las presentaciones y permite al gestor registrar
productos. Recepción registra hasta 25 líneas y conserva la clave de
idempotencia al reintentar el mismo envío. Existencias muestra el total y el
saldo disponible por ubicación, lote y condición.

El ensayo de interfaz en Edge, a 390 px, usó respuestas simuladas para verificar
el alta, la confirmación de una recepción, el reintento con la misma clave y la
consulta posterior de un lote en cuarentena. La validación con el Worker y la
base de ensayo sigue pendiente.
