# PL-003 · Despacho FEFO en PostgreSQL local

Fecha de ejecución: 29 de noviembre de 2026 (Lima). Base de `main`: `2be7068`,
que incorpora el PR #11. Esta prueba aporta evidencia al
[ADR-001](../../adr/0001-orientacion-stack-y-entornos.md) para
RF-015, RF-016, RN-010, RN-012, RN-015, AM-02 y PN-009. Consultar los
[requisitos](../../../specs/analisis/03-requisitos/08-requisitos-funcionales.md),
las [reglas de negocio](../../../specs/analisis/02-negocio/07-reglas-del-negocio.md)
y la [aceptación ampliada](../../../specs/analisis/03-requisitos/25-ampliaciones-y-aceptacion.md).

## Preparación y ejecución

El [SQL](despacho.sql) crea tablas, función y semilla sintética. El
[guion de prueba](probar.py) usa Python 3 y `psql`. Abre sesiones independientes,
falla si una comprobación difiere y elimina su esquema temporal al terminar.

Con PostgreSQL local y una conexión de prueba configurada para `psql`, ejecutar
desde la raíz del repositorio:

```sh
createdb medstock_pl003
python3 docs/spikes/pl-003-postgresql/probar.py
```

Si la base de ensayo ya existe, basta con ejecutar Python. El usuario de ensayo
requiere permiso para crear un esquema en esa base. En Windows, con Docker Desktop
y Python 3, se puede usar el `psql` incluido en el contenedor:

```powershell
docker run -d --rm --name medstock-pl003 --network none -e POSTGRES_DB=medstock_pl003 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:18.6
docker exec medstock-pl003 pg_isready -h 127.0.0.1 -d medstock_pl003
py -3 docs/spikes/pl-003-postgresql/probar.py --docker medstock-pl003
docker stop medstock-pl003
```

Ejecutar Python cuando `pg_isready` indique que acepta conexiones. El ejemplo con
Docker usa un contenedor desechable sin red ni puertos publicados. La ejecución
registrada usó PostgreSQL nativo en Linux mediante TCP de loopback, con un clúster
temporal y autenticación SCRAM.

## Escenario y resultados observados

Una farmacia de ensayo, un producto ficticio y dos lotes de 5 unidades cada uno.
El lote próximo vence el 1 de enero de 2027 y se recibió después del lote posterior,
que vence el 1 de marzo. La fecha operativa se fija en el 29 de noviembre de 2026
para reproducibilidad. A y B tienen solicitudes autorizadas de 7 unidades cada una.
Ambas piden su cantidad completa, sin consentimiento para entrega parcial.

| Comprobación | Resultado observado en las tres ejecuciones |
|---|---|
| Dos sesiones concurrentes | El guion retuvo el `COMMIT` de A hasta observar en `pg_blocking_pids` que B esperaba a A. Ambas sesiones usaron `READ COMMITTED`. |
| Despacho A | Confirmó 7 unidades, primero 5 del lote próximo y después 2 del posterior. Persistió un documento, dos líneas de lote y un evento de auditoría. |
| Despacho B | Tras el `COMMIT` de A, vio 3 unidades disponibles y devolvió `stock_insuficiente`. Quedaron 7 autorizadas pendientes para B, sin descuento, documento ni evento de despacho para esa solicitud. |
| Conciliación | El stock de 10 terminó en 3 después de A y B. Los saldos finales fueron 0 y 3. La suma de las líneas del documento confirmó el descuento de 7. |
| Idempotencia | Repetir A y B con su clave y contenido originales devolvió el mismo resultado. Reutilizar la clave de A cambiando de 7 a 6 unidades devolvió SQLSTATE `22023`. El estado persistido fue idéntico tras las tres llamadas. |
| Fallo antes de confirmar | Una tercera operación para 2 unidades dejó dentro de la transacción el saldo provisional en 1, con documento, línea, actualización de la solicitud, clave de operación y auditoría visibles. La división por cero produjo SQLSTATE `22012` antes del `COMMIT`. Otra sesión comprobó que el estado completo volvió al de A y B. |
| Reintento tras rollback | La tercera operación pudo usar su misma clave y confirmar una sola vez. El lote posterior terminó en 1 unidad. |

PostgreSQL reportó **18.6**. Tiempos totales del guion, incluidos arranque de
clientes, creación del esquema y comprobaciones: **0,218 s**, **0,262 s** y
**0,207 s**. Son tiempos de reproducción local. [Salida completa de la primera ejecución](salida-local.txt).

## Ampliación de CU-008 a diez líneas

El mismo comando ejecuta también el [escenario multilínea](despacho_multilinea.sql).
Se sembró una solicitud de diez líneas de 3 unidades, cada una con un producto
distinto y dos lotes elegibles. Ambas pruebas llaman a la misma función SQL para
descontar lotes por FEFO. La prueba multilínea toma los bloqueos de inventario
por ubicación y producto en orden estable, y procesa después las líneas por número.

| Ensayo adicional | Resultado observado en PostgreSQL 18.6 local |
|---|---|
| Stock insuficiente en la línea 10 | La última línea tenía 2 de las 3 unidades pedidas. El rechazo revirtió los descuentos y registros de las nueve líneas anteriores. |
| Fallo tras escribir las diez líneas | Se comprobó desde la transacción el saldo descontado, 20 asignaciones, 10 líneas atendidas, el documento y su evento. Una división por cero antes de confirmar revirtió ese estado completo. |
| Confirmación y reintento | La misma clave confirmó después del rollback. Quedaron 30 unidades entregadas, 20 asignaciones por FEFO, un documento y un evento. Repetir la operación devolvió el ID del mismo documento. La misma clave con otra cantidad fue rechazada. |

La [primera ampliación del guion](salida-multilinea-local.txt) comprobó las
escrituras y el rollback de un documento de diez líneas. La prueba de dos
sesiones simultáneas sobre ese documento se añadió en el siguiente escenario.

### Dos despachos multilínea simultáneos

El guion vigente enfrenta dos solicitudes de diez líneas sobre los mismos diez
productos. A pide 3 unidades de cada uno. B procesa los productos en orden inverso
y pide 4 de `producto-01` en su línea 10. Hay 6 unidades de cada producto al comienzo.
El guion retiene el commit de A y verifica mediante `pg_blocking_pids` que B espera
en PostgreSQL.

Al confirmar A, quedan 3 unidades de cada producto. B puede asignar sus primeras
nueve líneas pero falla en la décima. Tras el rollback, B tiene cero unidades
atendidas y el inventario, el documento, las 20 asignaciones FEFO y el evento
coinciden con lo escrito exclusivamente por A. Ambas transacciones adquieren los
bloqueos de inventario en el mismo orden, independientemente del orden de las
líneas de la solicitud. Pasaron tres ejecuciones en PostgreSQL 18.6 local.
[Salida de una ejecución con concurrencia multilínea](salida-contencion-multilinea-local.txt).

## Lectura para el ADR

La restricción única registra la clave antes de tocar stock y conserva el resultado
de éxito o rechazo por disponibilidad. Después, la operación bloquea primero la
solicitud y luego el ámbito `(ubicación, producto)`. Con dos escritores sobre ese
ámbito, el segundo recalcula el saldo cuando el primero confirma y libera el bloqueo. El orden FEFO es
vencimiento, primera recepción en la ubicación e identificador. Los escritores que
afecten el mismo ámbito deberán compartir ese protocolo. Para operaciones de varios
productos, el diseño debe definir un orden de bloqueo común y comprobar interbloqueos.

**Recomendación**. Mantener PostgreSQL como primer candidato para la siguiente
prueba del ADR. La evidencia local cubre concurrencia y atomicidad en escenarios
de una y diez líneas. Quedan pendientes las carreras con reservas y cambios de
estado de lote, la parcialidad consentida, la autorización por sede y la verificación
de la cadena de auditoría. La ejecución local aporta evidencia de
integridad funcional en este escenario. El perfil remoto y la meta de 2 000 usuarios
requieren pruebas propias.

### Verificaciones pendientes desde Workers

1. En un Worker de ensayo, probar un cliente `pg` con Hyperdrive hacia PostgreSQL
   de prueba, incluida la versión mayor del motor que se use en el destino.
   Confirmar TLS, compatibilidad del runtime, conexión al origen y que
   `BEGIN`, la llamada SQL y `COMMIT` usan el mismo cliente. Ejecutar rollback
   ante fallo y liberar el cliente. Mantener sin caché las lecturas que deciden stock.
2. Repetir los escenarios desde dos peticiones al Worker y comprobar que PostgreSQL
   observa la contención. Añadir el caso de respuesta perdida tras el `COMMIT`,
   reconciliar por clave y medir tiempos de espera, p95 y errores. Probar también
   dos despachos multilínea con productos compartidos y una desconexión durante la transacción.
3. Verificar autenticación y autorización reales. El Worker debe validar identidad,
   rol y sede antes de invocar el despacho. Comprobar que la ruta SQL y, si se
   expone una RPC, sus privilegios y RLS impiden saltarse el ámbito o las reglas.
4. Comprobar cuotas, latencia y costo de la ruta elegida. Documentar el resultado
   para el ADR antes de aceptar PostgreSQL/Supabase como arquitectura de despliegue.

Referencias técnicas:

- [PostgreSQL 18 · aislamiento de transacciones](https://www.postgresql.org/docs/18/transaction-iso.html)
- [PostgreSQL 18 · bloqueos de fila](https://www.postgresql.org/docs/18/explicit-locking.html)
- [Cloudflare Hyperdrive · conexión a PostgreSQL](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/)
