# PL-009 · Despacho FEFO

El backend implementa un primer recorrido del [contrato del circuito](diseno/circuito-solicitud-despacho.md)
con propuesta, consentimiento para cantidades parciales, confirmación e
identificación de una operación por clave. Los reintentos con el mismo
contenido recuperan la constancia confirmada y se revalida el acceso por sede.
Una propuesta no reserva existencias.

La confirmación bloquea la solicitud y los ámbitos de stock por
sede, ubicación y producto. Recepción usa el mismo bloqueo de stock. Se
recalculan las unidades bajo bloqueo y se consume primero el lote con menor
fecha de vencimiento, luego la primera recepción y el código de lote. Se
excluyen cuarentena y vencidos. La migración 005 proyecta el stock físico
desde recepciones y salidas confirmadas.

El escenario de QA crea dos solicitudes autorizadas por 20 unidades cada una.
Ambas propuestas ven las mismas 12 unidades elegibles. Con los consentimientos
registrados, dos peticiones simultáneas compiten por ese stock. Se espera una
salida de 12, otra petición en conflicto, 8 autorizadas pendientes en la
solicitud atendida y cero unidades disponibles. Se verifica la constancia
recuperada y la ausencia de una segunda salida al repetir la clave.

Desde el seguimiento de una solicitud, Farmacia puede evaluar cantidades
contra el saldo autorizado pendiente, revisar los lotes y confirmar. Para
un parcial debe registrar el aceptante y la referencia de su evidencia.
La pantalla conserva la clave y el contenido de la confirmación en la pestaña
para reintentar tras una respuesta perdida o consultar la constancia.

En Edge a 390 px, con respuestas simuladas, se comprobó el orden de dos
lotes y el parcial de 12 sobre 20. Después de perder la respuesta y recargar,
la aplicación reenvió la misma clave y el mismo contenido, recuperó la
constancia y mostró 8 unidades pendientes.

El primer recorrido opera con un solo origen autorizado por despacho. Quedan
pendientes la validación de la pantalla en el Worker de ensayo, la validación operativa de la evidencia
de aceptación.

## Auditoría por sede

La consulta `GET /api/sedes/{sedeId}/despachos/{despachoId}/auditoria`
lee el evento confirmado y sus movimientos por lote. Comprueba la identidad
y la asignación activa de Auditor o Farmacia en la sede de origen. Una sede
distinta, una asignación revocada y una constancia fuera de alcance reciben
la misma respuesta HTTP 403. La pantalla consulta por número de constancia
desde **Mi acceso**. La verificación independiente de la integridad de la
cadena de auditoría (RN-025) sigue pendiente.
