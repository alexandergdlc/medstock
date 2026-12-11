# PL-012 · Devolución y evaluación por línea

Se aplican [RF-024 y RF-025](../specs/analisis/03-requisitos/08-requisitos-funcionales.md#rf-024--registrar-devolución),
[RF-059 a RF-061](../specs/analisis/03-requisitos/08-requisitos-funcionales.md#rf-059--documentar-causas-y-conservación-del-retorno)
y [RN-020 y RN-041](../specs/analisis/02-negocio/07-reglas-del-negocio.md).

Desde **Mi acceso → Devoluciones**, Farmacia consulta la constancia del
despacho y recibe por línea y lote. Se usa la ubicación del despacho con
condición cuarentena. El saldo retornable descuenta todas las devoluciones
previas, incluso las rechazadas. Si la causa o la evidencia no están
disponibles al recibir, la constancia muestra qué falta documentar.

El Responsable farmacéutico registra por subcantidad una liberación, un
rechazo o una decisión de mantener en evaluación. Liberar requiere causa,
origen, evidencia revisada y un lote vigente en una ubicación activa. El
rechazo sigue en cuarentena y el remanente queda evaluable. El modelo de
bloqueo operativo de lotes y la disposición final corresponden a PL-013.

| Ruta dentro de la sede | Operación |
| --- | --- |
| `GET /despachos/{id}/devoluciones` | Consultar lotes, saldo retornable, devoluciones y evaluaciones. |
| `POST /despachos/{id}/devoluciones` | Recibir en cuarentena con Idempotency-Key. |
| `POST /despachos/{id}/devoluciones/{retorno}/evaluaciones` | Registrar una decisión con Idempotency-Key. |

Antes de publicar, aplicar la migración 009 y actualizar los permisos con
[despachos-api.sql](../db/roles/despachos-api.sql).
