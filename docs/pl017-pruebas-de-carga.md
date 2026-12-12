# PL-017 · Preparación de pruebas de carga

La entrega usa el [perfil mínimo CP-01](../specs/analisis/06-calidad-y-validacion/16-drivers-y-escenarios-de-calidad.md#cp-01--perfil-candidato-de-carga)
con 1 VU y dos sesiones QA. VD-01 puede conservarse como volumen de datos
sintéticos para repetir la prueba. El alcance cubre verificación funcional y
registro de latencias. La capacidad máxima sigue sin determinarse.

| Capa | Operación | Medición |
|---|---|---|
| `web` | Portada y JS/CSS referenciados por el build | HTTP y latencia por recurso. El renderizado se mide aparte en navegador. |
| `worker` | `GET /api/health` | Trayecto HTTP al Worker. |
| `datos` | `GET /api/sedes/{sede}/existencias` | Trayecto completo con sesión QA, autorización de sede, Hyperdrive y consulta. La medición incluye todas esas dependencias. |

## Ejecución preparada

El [script k6](../tests/carga/medstock.k6.js) usa tres iteraciones en el smoke.
Para reproducir diagnósticos previos, el script conserva los escalones locales
de 100, 500, 1500 y 2000 VU con cinco minutos de rampa,
diez en el pico y dos de descenso. Hay una espera ajustada para iniciar
aproximadamente una acción cada diez segundos por VU cuando la latencia lo
permite. Cada escalón se ejecuta por separado. [Ejecutor ramping-vus](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/ramping-vus/).

```powershell
$env:MEDSTOCK_ORIGEN = 'http://127.0.0.1:8787'
$env:MEDSTOCK_CAPA = 'worker'
$env:MEDSTOCK_VU = '1'
k6 run --out json="$env:TEMP/pl017-worker-smoke.json" tests/carga/medstock.k6.js
```

Para `web`, usa un servidor local que sirva la compilación con sus recursos.
Para `datos`, usa un Worker con base e identidad de QA y establece
`MEDSTOCK_IDENTIDADES` con la ruta absoluta de un archivo privado JSON fuera
del repositorio. Cada elemento contiene `sede` y `token` de una sesión QA
vigente. Prepara una identidad distinta por VU. No adjuntes ese archivo ni
actives volcado HTTP en la evidencia.

El smoke remoto admite un VU y exige `MEDSTOCK_AUTORIZAR_ENSAYO=si`. Los
escalones de carga permanecen locales en este perfil. Por ejecución conserva
commit, versión de k6, ambiente, capa, dataset, VU, peticiones, iteraciones
completadas, errores por estado (incluido 429), p95/p99 y el JSON crudo. Los
checks del smoke verifican el contrato HTTP. Los objetivos p95/p99 de capacidad
se evalúan con un ensayo autorizado.

## VD-01 y mezcla de operaciones CP-01

En PostgreSQL aislado, crea una base vacía `medstock_vd01`, ejecuta
`psql -X -d medstock_vd01 -f db/migrate.sql` y luego
`psql -X -d medstock_vd01 -f db/seeds/vd01.sql`. El generador comprueba 50 sedes,
5 000 productos, 50 000 lotes y 500 000 movimientos de recepción en una
transacción. Hay un producto en cuarentena por sede y 49 500 saldos utilizables
por lote. El historial de la semilla contiene recepciones. Los despachos del
perfil agregan salidas reales a través de la API.

Aplica los permisos del Worker a la base local y vincula las identidades de QA
de un proveedor aislado a los trabajadores generados según el procedimiento
de [acceso por sede](acceso-por-sede.md). La semilla crea 40 pares de
Solicitante y Farmacia por sede y no genera contraseñas ni tokens.
Para CP-01, cada elemento del archivo privado de perfiles contiene `sede`,
`solicitante` y `farmacia`. Los dos últimos campos son tokens de sesiones QA.
Distribuye los pares entre sedes y conserva un par distinto por VU.

Ejecuta `tests/carga/cp01.k6.js` con `MEDSTOCK_DATASET=VD-01`,
`MEDSTOCK_IDENTIDADES`, `MEDSTOCK_ORIGEN` local y el escalón elegido.
El smoke ejecuta una acción de cada tipo. Los escalones reparten cada 100
acciones de un VU en 80 lecturas paginadas, 10 solicitudes con seguimiento,
8 confirmaciones y 2 reportes acotados. Una confirmación incluye crear,
autorizar, proponer y despachar una unidad. Las métricas
`acciones_cp01` y `duracion_accion_cp01` separan las acciones de los
requests HTTP. Conserva las métricas crudas por tipo de acción.

Antes y después del bloque agrupa `medstock.movimientos_planeamiento`
por sede, ubicación, producto, lote y condición. Verifica que el saldo de
cada grupo coincida con su saldo inicial menos las salidas de las constancias,
que cada grupo utilizable sea no negativo y que el número de constancias
coincida con las acciones `confirmacion` completadas. Investiga las acciones
fallidas antes de repetir el ensayo.

Los puntos `despachos_cp01` del JSON crudo incluyen la clave de operación,
el estado HTTP y el código de error de k6 para cada intento de confirmación.
Una respuesta perdida puede haber dejado una constancia persistida. Cruza la
clave con `medstock.despachos.clave` en la base aislada, o consulta el recurso
`operaciones-despacho/{clave}` de la solicitud con la misma cuenta de Farmacia.
Para un reintento usa la clave original. Conserva el JSON crudo en un
directorio de pruebas privado y publica solo resultados agregados.

## Evidencia pendiente

- E-08. Medir renderizado de navegador y demostrar incorporación de una cuarta sede.
- E-09. Cargar VD-01 en una base aislada y medir planes, contención y duración de
  transacciones de una prueba separada con escrituras. Usar el
  [ensayo PostgreSQL existente](../apps/api/tests/despacho.integration.test.mjs)
  como punto de partida para comprobar saldos, idempotencia y auditoría.
- E-13. La [prueba mínima integrada](https://github.com/alexandergdlc/medstock/pull/48#issuecomment-7645096701)
  acredita el recorrido con conciliación por lote. Los [fallos a 100 VU](https://github.com/alexandergdlc/medstock/pull/48#issuecomment-7645836219)
  se conservan como diagnóstico. 50 VU y la capacidad máxima siguen sin comprobarse.
