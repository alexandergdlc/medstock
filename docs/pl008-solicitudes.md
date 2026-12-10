# PL-008 · Solicitud y autorización por línea

El primer recorrido de backend implementa creación y seguimiento de solicitudes
y autorización por línea, según [el contrato del circuito](diseno/circuito-solicitud-despacho.md).
La sede se toma de la ruta. La cuenta solicitante necesita una asignación
vigente al servicio de destino. Farmacia y el responsable farmacéutico pueden
autorizar en su sede con una ubicación de origen activa.

La decisión registra la versión, el actor, el origen y las cantidades por
línea. Un rechazo exige motivo. La transacción bloquea la solicitud y rechaza
una versión obsoleta o una decisión superior al saldo por decidir.

La prueba de integración con PostgreSQL parte de 120 unidades físicas de un
producto sintético. Crea una solicitud de 100, autoriza 80, comprueba los 20 por
decidir y compara las existencias antes y después. También verifica alcance
por sede y servicio y decisiones concurrentes sobre la misma versión.

La migración 004 y el [rol de solicitudes](../db/roles/solicitudes-api.sql)
preparan el esquema. Cada entorno de ensayo requiere sus propias sedes,
servicios y asignaciones sintéticas. Quedan pendientes la pantalla operativa,
la validación externa y las decisiones de negocio listadas en el plan.
