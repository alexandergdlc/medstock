# PL-010 · Reserva finita y conciliación

El backend permite crear y consultar reservas explícitas desde una solicitud
autorizada, cancelar el remanente como Farmacia, invalidarlo como Responsable
farmacéutico y vincular una reserva a una propuesta de despacho. Auditoría
consulta el origen, fin, cierre y consumos por lote. La consulta de existencias
muestra el total físico, elegible, comprometido y libre.

La creación usa una clave de idempotencia. El cierre conserva el resultado
para un reintento con el mismo tipo y motivo. Crear, cancelar, invalidar o
expirar no mueve stock físico. La confirmación de despacho consume la reserva
y registra la salida en la misma transacción. El despacho libre excluye los
compromisos vigentes. La reserva y la confirmación comparten los bloqueos de
inventario del [despacho FEFO](pl009-despacho-fefo.md).

El reloj de PostgreSQL fija el fin. Al alcanzar T el compromiso deja de
aplicarse a la disponibilidad y a la confirmación, aunque no se haya escrito
un cierre. Antes de crear o consumir se revalida la fecha operativa y el
estado de la ubicación y del producto. No hay reasignación automática de los
lotes de una reserva.

La vigencia en segundos se suministra como
`MEDSTOCK_RESERVA_VIGENCIA_SEGUNDOS`. El ensayo usa 900 segundos como valor
sintético. El plazo operativo de PP-016 sigue pendiente. La migración 006 y
los permisos de [reservas](../db/roles/reservas-api.sql) deben aplicarse antes
de desplegar esta revisión.

La prueba de PostgreSQL parte de 30 unidades. Reserva 20, despacha 5, libera
las 15 restantes y comprueba expiración e invalidación por separado. Los
flujos de bloqueo de lotes y cierre de solicitudes, la alerta de discrepancias
y la pantalla de gestión de reservas quedan pendientes.
