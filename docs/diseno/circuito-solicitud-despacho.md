# Contrato propuesto del circuito de solicitud y despacho

Primer diseño detallado de CU-007, CU-019, CU-008 y la consulta de auditoría de
CU-015 para el prototipo I2. Referencias normativas en el
[catálogo de requisitos](../../specs/analisis/03-requisitos/08-requisitos-funcionales.md)
y las [reglas de negocio](../../specs/analisis/02-negocio/07-reglas-del-negocio.md).
El [ensayo SQL local](../spikes/pl-003-postgresql/README.md) respalda el protocolo
de bloqueo. Los contratos HTTP y permisos de este documento son candidatos de diseño.
El [ensayo desde un Worker local](../spikes/pl-003-worker/README.md) y los
[resultados remotos](../spikes/pl-003-worker/ensayo-remoto.md#resultados-remotos-30-nov-2026)
validan un subconjunto de confirmación y recuperación por clave. El
[plan PL-004](../../specs/001-trazabilidad-inventario/plan.md) y su
[modelo lógico](../../specs/001-trazabilidad-inventario/data-model.md) completan
el diseño inicial de este circuito.

## Operaciones y permisos

Base común `/v1/sedes/{sedeId}`. Cada identificador es opaco. El backend valida la
sesión y las asignaciones vigentes. Un ID en la ruta o en el JSON sirve para buscar
un recurso. El alcance efectivo proviene del vínculo entre el actor, la sede y,
cuando corresponda, el servicio o la farmacia asignada. Cada escritura de negocio registra
`Idempotency-Key`, actor autenticado, fecha del servidor y sede efectiva.

| Operación | Quién interviene | Entrada y resultado |
|---|---|---|
| `POST /solicitudes` | Solicitante del servicio de destino | `servicioDestinoId` y `lineas[{productoId, unidadesSolicitadas}]`. Devuelve `201`, ID, versión y número de seguimiento. Registra demanda y conserva el stock. |
| `GET /solicitudes/{solicitudId}` | Solicitante de su servicio o Farmacia de la sede | Devuelve `200` con versión y cantidades por línea. |
| `POST /solicitudes/{solicitudId}/autorizaciones` | Farmacia o responsable con facultad de autorizar en la sede | `versionSolicitud`, `ubicacionOrigenId` y `lineas[{lineaId, unidadesAAutorizar, unidadesARechazar, motivoRechazo}]`. Devuelve `201` con ID de decisión, versión actual y saldos. Toda cantidad rechazada exige motivo. |
| `POST /solicitudes/{solicitudId}/propuestas-despacho` | Farmacia con permiso de salida en el origen autorizado | `versionSolicitud` y `lineas[{lineaId, unidadesSolicitadasParaSalida}]`. Devuelve `200` con `propuestaId`, cantidades evaluadas y lotes candidatos. Es una consulta con stock y reservas intactos. |
| `POST /solicitudes/{solicitudId}/consentimientos-parciales` | Farmacia de origen registra la aceptación del responsable del servicio de destino | `propuestaId`, `lineas[{lineaId, unidadesAceptadas}]`, `aceptanteId` y `referenciaEvidencia`. Verifica que el aceptante esté habilitado para ese servicio. Devuelve `201` con `consentimientoParcialId`. |
| `POST /solicitudes/{solicitudId}/despachos` | Farmacia con permiso de salida en el origen autorizado | Envía la versión, la propuesta y las cantidades exactas de confirmación. Devuelve `201` con ID y constancia del despacho, cantidades, lotes confirmados y saldo autorizado pendiente. |
| `GET /operaciones/{clave}` | Actor que originó la escritura, con permiso actual sobre el recurso | Devuelve `200` con el estado y resultado registrado de la operación original. Recupera el despacho o el rechazo si se perdió la respuesta. |
| `GET /despachos/{despachoId}/auditoria` | Auditor con alcance asignado o Farmacia de origen con permiso de lectura | Devuelve `200` con el evento y su referencia al documento, actor, instante, sede, motivo y lotes. |

La decisión de autorización se aplica a la demanda aún por decidir. Por ejemplo,
pedir 100 y añadir una autorización de 80 conserva 20 por decidir, salvo rechazo
explícito. El control de versión impide aplicar una decisión sobre una versión
distinta. Una entrega de 40 deja 40 autorizadas pendientes en ese ejemplo.

## Confirmación y consentimiento parcial

Ejemplo de confirmación tras una propuesta sobre 20 unidades autorizadas, con 12
disponibles. El operador registra la aceptación del responsable de servicio cuando
corresponde al perfil de ensayo. El backend vincula esa aceptación a la propuesta,
las cantidades exactas, quien aceptó, quien registró y el instante. Su formato de
evidencia queda pendiente de validación operativa.

```http
POST /v1/sedes/sede-01/solicitudes/sol-01/despachos
Idempotency-Key: b430c532-30e9-4ae7-bb6d-ea10a850ce89
Content-Type: application/json
```

```json
{
  "versionSolicitud": 3,
  "propuestaId": "prop-01",
  "lineas": [{"lineaId": "lin-01", "unidadesEntregar": 12}],
  "consentimientoParcialId": "cons-01"
}
```

En una salida completa se omite `consentimientoParcialId`. En una salida parcial
el backend debe encontrar evidencia válida para esa propuesta y sus cantidades.
La constancia de este ejemplo registra 12 entregadas y 8 autorizadas pendientes.
Si la disponibilidad cambia y ya no alcanza para las 12 aceptadas, el operador
recibe un conflicto y revisa una nueva propuesta. El cálculo del pendiente es
`autorizadas - entregadas - canceladasAutorizadas`. El futuro compromiso de
reserva se muestra como parte del pendiente y mantiene su saldo por separado.

Respuesta propuesta con `201 Created` y el nuevo estado de la solicitud:

```json
{
  "despachoId": "desp-01",
  "numeroConstancia": "DESP-0001",
  "solicitudId": "sol-01",
  "versionSolicitud": 4,
  "lineas": [
    {
      "lineaId": "lin-01",
      "unidadesEntregadasEnDespacho": 12,
      "unidadesAutorizadasPendientes": 8,
      "lotes": [{"loteId": "lt-01", "unidades": 12}]
    }
  ]
}
```

La consulta de operación devuelve HTTP 200 con `estado` (`confirmada` o
`rechazada`), `httpOriginal` y `resultado` para una clave registrada.
El resultado puede ser la constancia o el error terminal de la operación original.
Para una clave inexistente o de otro actor se devuelve
`404 RECURSO_NO_DISPONIBLE`. Si la clave aún no se encuentra tras un resultado
incierto, el cliente puede reenviar el mismo contenido con la clave original.

## Secuencia y unidad de confirmación

```mermaid
sequenceDiagram
    actor S as Solicitante
    actor F as Farmacia
    participant API as API MedStock
    participant PG as PostgreSQL candidato
    S->>API: Enviar solicitud
    API->>PG: Registrar demanda y auditoría
    F->>API: Autorizar cantidades y origen
    API->>PG: Registrar decisión y versión
    F->>API: Consultar propuesta FEFO
    API->>PG: Consultar lotes elegibles
    F->>API: Confirmar salida con clave
    API->>PG: Bloquear ámbitos y revalidar
    alt Salida válida
        PG-->>API: Confirmar stock, documento y evento
        API-->>F: Constancia y remanente
    else Estado cambió
        PG-->>API: Revertir cambios de despacho
        API-->>F: Conflicto y acción disponible
    end
```

1. Validar permisos activos y normalizar el contenido. La clave se compara dentro
   del ámbito de sede y actor. El tipo de operación y el recurso forman parte de
   la identidad del contenido. El mismo contenido recupera el resultado antes de
   comparar una versión que el despacho original ya cambió.
2. En la transacción revalidar permisos, versión, autorización vigente, elegibilidad
   y saldo. Bloquear la solicitud y luego sus ámbitos de inventario en orden
   estable por ubicación y producto. La propuesta sirve de referencia. La confirmación
   calcula las cantidades elegibles usando las reglas FEFO vigentes.
3. Confirmar juntos saldo por lote, cantidades atendidas, documento, constancia
   derivable, consentimiento cuando aplica, evento de auditoría y resultado de la
   operación. El resultado debe quedar recuperable si la respuesta HTTP se pierde.

Para conservar un rechazo de negocio como resultado terminal, se propone revertir
la unidad de trabajo del despacho y persistir el rechazo en el registro de
operaciones. Una nueva decisión de negocio usa una clave nueva. Cuando el resultado
sea incierto, consultar la clave o reenviar el mismo contenido con la clave original.
El ensayo multilínea actual revierte la clave junto con las escrituras si falla.
El Worker de ensayo ya verificó por HTTP la persistencia del rechazo por
stock y la consulta por clave. El contrato de consentimiento propone una
referencia verificable. Su mecanismo concreto requiere validación con el responsable.

## Errores que verá el operador

| HTTP y código | Cuándo | Acción |
|---|---|---|
| `400 DATOS_INVALIDOS` | JSON, cantidades, líneas o clave inválidos | Corregir los campos. |
| `401 SESION_INVALIDA` | Sesión ausente, caducada o revocada | Autenticarse. |
| `403 ACCESO_DENEGADO` | Falta permiso vigente para la acción en la sede | Revisar asignación. |
| `404 RECURSO_NO_DISPONIBLE` | Recurso inexistente o fuera del alcance permitido | Volver al listado autorizado. |
| `409 VERSION_OBSOLETA` | La solicitud cambió después de la lectura | Recargar solicitud y formular una nueva decisión. |
| `409 STOCK_INSUFICIENTE` | El inventario elegible actual queda por debajo de las cantidades por confirmar | Revisar una propuesta actualizada. |
| `409 SALDO_AUTORIZADO_INSUFICIENTE` | La salida excede el remanente autorizado | Consultar el saldo y la decisión vigente. |
| `409 CONSENTIMIENTO_REQUERIDO` | La cantidad parcial carece de evidencia válida | Registrar la aceptación para las cantidades exactas. |
| `409 CLAVE_REUTILIZADA` | La misma clave identifica otro contenido | Recuperar la operación original o usar otra clave para la nueva decisión. |
| `503 RESULTADO_INCIERTO` | La API pierde confirmación del resultado de la transacción | Consultar la clave o repetir el mismo contenido con esa clave. |

El cuerpo de error propone `codigo`, `mensaje`, `referencia` y, cuando es seguro
exponerlo, `detalles` por línea. Mantener la existencia de recursos ajenos y los
detalles internos de SQL fuera de esa respuesta.

## Verificaciones de aceptación

| Escenario | Referencia | Evidencia |
|---|---|---|
| Autorizar 80 de 100, entregar 40 y conservar 40 autorizadas pendientes | CA-066 | Prueba de integración HTTP pendiente. |
| Entregar 12 de 20 tras aceptar 12 y conservar 8 pendientes | CA-041 | Prueba de consentimiento, cambios concurrentes y constancia pendiente. |
| Competir por los mismos productos, ordenar FEFO y revertir un fallo | CA-015, CA-016, AM-02 | Contención verificada también en remoto. El fallo inducido se verificó en local. |
| Perder la respuesta y recuperar el mismo documento por identidad | CA-018, AM-02 | Verificado localmente descartando la respuesta. En remoto se verificaron la recuperación por clave y el reintento. |
| Revocar el rol o solicitar una sede ajena | AM-01 | Denegación y revocación verificadas con Supabase Auth en el ensayo remoto. |
| Verificar integridad de la cadena de auditoría ante alteraciones | RN-025 | Prueba con una referencia independiente pendiente. |

La edición de borradores y la cancelación de remanentes pertenecen a CU-007.
El consumo y la expiración de reservas pertenecen a CU-017. Su diseño detallado
continúa en incrementos específicos. La ruta Workers–PostgreSQL y la identidad se comprobaron en [PL-003](../spikes/pl-003-worker/ensayo-remoto.md#resultados-remotos-30-nov-2026).
Cuotas, presupuesto y medición de carga siguen pendientes en el
[ADR-001](../adr/0001-orientacion-stack-y-entornos.md).
