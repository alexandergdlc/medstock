# PL-003 · Despacho desde un Worker local

Ensayo técnico de CU-008 basado en el
[contrato de despacho](../../diseno/circuito-solicitud-despacho.md) y el
[ensayo PostgreSQL](../pl-003-postgresql/README.md). El Worker expone la
confirmación y la consulta por clave sobre solicitudes sintéticas ya autorizadas.
El ejecutor prepara una base de ensayo y abre la API únicamente en loopback.

## Cómo reproducirlo

Se usaron Python 3, PostgreSQL 18.6, Postgres.js 3.4.8 y
[workerd 2026-11-29](https://github.com/cloudflare/workerd/releases/tag/v1.20261129.1).
Instalar `psql`, `npm` y el binario de workerd correspondiente al sistema.
Poner `workerd` en `PATH` o indicar su ruta en `PL003_WORKERD`.
La base debe llamarse `medstock_pl003` y estar en `127.0.0.1` con un
usuario de ensayo con permiso para crear esquemas. Configurar
`PL003_DATABASE_URL` únicamente en el entorno de ejecución, incluyendo el
puerto, usuario y contraseña de esa base local. El guion genera el esquema,
las identidades y los tokens de ensayo en cada ejecución y borra su esquema al
terminar.

Desde la raíz del repositorio:

```powershell
cd docs/spikes/pl-003-worker
npm ci --ignore-scripts
python probar.py
```

El [guion](probar.py) carga las tablas y la función FEFO del trabajo anterior
antes de instalar los [datos y controles de ensayo](fixtures.sql). Los módulos
de Postgres.js corresponden al mismo paquete fijado en el lockfile. La
ejecución registrada obtuvo el código del tag
[`v3.4.8`](https://github.com/porsager/postgres/tree/v3.4.8/cf) y
comprobó su integridad respecto a los blobs de ese tag.

## Resultados observados

Tres ejecuciones completas en el runtime local de Cloudflare con PostgreSQL
18.6. El guion verificó desde una conexión independiente el stock, el estado
de ambas solicitudes, los documentos, las asignaciones y la auditoría. Véase
la [salida de una ejecución](salida-local.txt).

| Caso | Resultado observado |
|---|---|
| Contención entre dos despachos | A y B enviaron solicitudes de diez líneas con los mismos productos en orden inverso. PostgreSQL confirmó la espera de B por A con `pg_blocking_pids`. A respondió `201`. B respondió `409 STOCK_INSUFICIENTE` y sus diez líneas quedaron sin atender. Se conciliaron un despacho, 20 asignaciones FEFO, 30 unidades y un evento de auditoría. |
| Misma clave en paralelo | La repetición de A esperó a la original y respondió con el mismo documento. Se mantuvo un solo descuento de stock. |
| Recuperar una respuesta | El cliente descartó el cuerpo de la respuesta original tras leer sus cabeceras. La consulta de la clave devolvió el documento y el reintento con la clave original mantuvo el resultado. La misma clave con cantidades distintas devolvió `409 CLAVE_REUTILIZADA`. El rechazo por stock también quedó recuperable. |
| Acceso y revocación | Se observaron `401` sin sesión, `403` al intentar operar en otra sede y `404` al referenciar una solicitud ajena desde una sede autorizada. Revocar el permiso en la base bloqueó la siguiente consulta y el despacho con `403`. El estado del inventario permaneció intacto ante los intentos denegados. |
| Fallo al confirmar | Un trigger diferido de la base de ensayo lanzó `P0030` al intentar el commit. La API respondió `503`. La consulta independiente confirmó el rollback del stock, documento, detalle, auditoría, versión y registro de la clave. |

## Decisiones de diseño verificadas

El [Worker](worker.mjs) usa una transacción por petición que accede a la base.
Consulta el permiso vigente antes de tocar la operación y adopta la misma
clave dentro del ámbito sede y actor. El registro de la clave y la modificación
de inventario comparten transacción. Un rechazo por stock revierte el punto de
guardado del despacho y conserva el resultado terminal para consultas o reintentos.

La ejecución usó workerd directamente con el transporte de sockets de
Postgres.js y SCRAM en loopback. La elección del controlador y la conexión
son del ensayo. La ruta de Hyperdrive administrado, TLS y un proveedor real
de identidad se probarán juntos en el entorno remoto. El alcance de la API local usa identidades
sintéticas, solicitudes sembradas y un subconjunto del contrato HTTP. Los
flujos previos de solicitud, autorización y consentimiento tendrán su propia
implementación. PL-003 conserva pendientes de identidad real, preproducción
y presupuesto. La prueba cubre integridad funcional y deja pendiente la
medición de capacidad.

## Variante con Hyperdrive local y JWT

```powershell
python probar.py --jwt
```

La variante usa el binding Hyperdrive de workerd con un origen PostgreSQL
en loopback y un emisor de ensayo con claves ES256. Repite las pruebas de
contención, idempotencia y revocación, y verifica el rechazo de tokens con
firma, emisor, audiencia o vigencia inválidos, claves desconocidas y sujetos
sin vínculo interno. La [salida observada](salida-jwt-local.txt) registra el
resultado. El [ensayo remoto](ensayo-remoto.md) cubre el paso posterior con
recursos desplegados.

## Ejecución en GitHub Actions

El [workflow CI MedStock](../../../.github/workflows/ci.yml) ejecuta la variante
`--jwt` en un runner de GitHub con PostgreSQL 18.6 temporal. El job
`Ensayo HTTP del Worker con JWT` conserva la salida como artefacto
`pl003-worker-jwt`. Abre el run desde **Actions** para consultar el estado, los
pasos del job y el artefacto.

La prueba usa Hyperdrive local, identidades de ensayo y datos sintéticos. La
validación del servicio administrado, TLS al origen e identidad real se sigue
en la [guía del ensayo remoto](ensayo-remoto.md).
