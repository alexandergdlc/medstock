# PL-004 — Modelo lógico y transacción de despacho FEFO

Diseño candidato para el circuito de [solicitud y despacho](../../docs/diseno/circuito-solicitud-despacho.md).
Las [reglas de negocio](../analisis/02-negocio/07-reglas-del-negocio.md) son
la referencia normativa. Los nombres de tablas son propuestas de LLD.

## Entidades y restricciones

| Entidad | Identidad y relaciones | Datos y restricciones |
|---|---|---|
| Sede, ubicación, servicio | Ubicación y servicio pertenecen a una sede. | La sede registra su zona horaria. El origen autorizado y el destino de una solicitud se resuelven en backend. |
| Actor, identidad, asignación | Identidad única por emisor y sujeto. Asignación vincula actor, acción y alcance. | Permisos con vigencia. El identificador de sede recibido en la petición se valida contra la asignación. |
| Solicitud y líneas | Solicitud por sede. Línea única en su solicitud y vinculada a un producto. | Versión positiva. Cantidades enteras. Los acumulados cumplen `entregadas + canceladas_autorizadas ≤ autorizadas ≤ solicitadas`. Distinguir rechazo explícito de demanda aún por decidir. |
| Autorización, propuesta y consentimiento | Referencias a solicitud, líneas y versión. Consentimiento vinculado a propuesta, cantidades exactas, aceptante y registrador. | Autorización vigente y origen obligatorio para atender. Propuesta preliminar. Consentimiento exigido para el parcial según el contrato. |
| Ámbito y existencia por lote | Ámbito único por ubicación y producto. Saldo por ubicación y lote. | Saldo físico no negativo. Lote con identidad de catálogo, condición, vencimiento y primera recepción en esa ubicación. El índice de selección debe apoyar alcance y orden FEFO. |
| Despacho, asignaciones y evento | Documento ligado a solicitud. Asignaciones ligan línea y lote. Evento de confirmación ligado al documento. | Unidades mayores que cero. La constancia conserva referencia, actor, fecha, sede y cantidades confirmadas. La edición o borrado del historial se excluye de operaciones ordinarias. |
| Operación idempotente | Clave única por sede, actor y clave de idempotencia. | Contenido canónico, estado HTTP y resultado terminal. El resultado conserva la versión y el pendiente en el momento de la confirmación. |

El pendiente autorizado se calcula como
`autorizadas - entregadas - canceladas_autorizadas`. Ejemplo CA-066: autorizar
80 de 100 y entregar 40 deja 40 autorizadas pendientes y 20 unidades de demanda
por decidir si no hubo rechazo explícito. Reservar modifica el compromiso
y no el saldo físico. El modelo detallado de reservas corresponde a PL-010.

## Secuencia de confirmación

```mermaid
sequenceDiagram
    actor F as Farmacia
    participant API as Worker
    participant PG as PostgreSQL
    F->>API: Confirmar con versión y clave
    API->>PG: Abrir transacción y validar permiso
    API->>PG: Resolver clave y bloquear solicitud y ámbitos
    API->>PG: Revalidar autorización, lotes y cantidades
    alt Despacho válido
        PG-->>API: Commit de saldo, constancia, evento y operación
        API-->>F: 201 con la constancia
    else Conflicto de negocio
        PG-->>API: Revertir el despacho y guardar el rechazo terminal
        API-->>F: 409 y motivo
    else Fallo de infraestructura
        PG-->>API: Error o confirmación incierta
        API-->>F: 503 y recuperación por la misma clave
    end
```

1. Validar estructura, autenticación y alcance. Resolver el actor por emisor y
   sujeto. Dentro de la transacción revalidar permiso con lectura que coordine
   con su revocación. Antes de revelar una constancia recuperada, comprobar
   permiso vigente y alcance del recurso.
2. Registrar o adquirir la fila de idempotencia por sede, actor y clave. El
   contenido canónico incluye operación, solicitud, versión, propuesta,
   consentimiento aplicable y líneas ordenadas por ID. Rechazar líneas
   duplicadas al validar. Si existe un resultado terminal idéntico, devolverlo
   antes de validar la versión actual. Un contenido distinto con la misma
   clave devuelve `409 CLAVE_REUTILIZADA`.
3. Bloquear la solicitud y los ámbitos de inventario en orden ascendente por
   `(ubicacion_id, producto_id)`. Cada escritor de inventario debe bloquear el
   mismo ámbito antes de actualizar existencias. Revalidar versiones, autorizaciones,
   pendiente y consentimiento después de adquirir los bloqueos.
4. Asignar existencias libres elegibles por vencimiento, primera recepción y
   luego ID del lote. Evaluar la fecha operativa de la sede, fijada al inicio de
   la transacción. Excluir vencidos según DP-02 y lotes bloqueados, en cuarentena
   o tránsito. Si un lote cambió, volver a evaluar el conjunto bajo bloqueo.
   Respetar las cantidades exactas autorizadas y aceptadas. Si no alcanzan,
   devolver conflicto sin efectuar una entrega menor por iniciativa del sistema.
5. Confirmar saldo, movimiento por lote, cantidades entregadas, versión,
   documento, evento y resultado de la operación en una transacción. Un
   conflicto de negocio puede revertir las escrituras de despacho a un
   savepoint y registrar el rechazo terminal. Un fallo inesperado revierte
   la transacción si aún no se confirmó. Si se pierde la respuesta, recuperar
   por clave o reenviar el mismo contenido con la misma clave.

El evento de confirmación cubre el vínculo causal con la salida. La
verificación independiente de la cadena de auditoría (RN-025) queda pendiente
del diseño de su referencia confiable. La retención de claves y el horizonte
de reintentos se deben cerrar antes de exponer este contrato en producción.
