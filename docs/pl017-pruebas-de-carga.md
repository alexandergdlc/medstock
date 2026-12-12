# PL-017 · Preparación de pruebas de carga

El perfil candidato [CP-01 y VD-01](../specs/analisis/06-calidad-y-validacion/16-drivers-y-escenarios-de-calidad.md#cp-01--perfil-candidato-de-carga)
define la mezcla de operaciones y el volumen sintético. Esta primera prueba
mide lecturas por capa para E-08 y prepara la instrumentación para E-13.

| Capa | Operación | Medición |
|---|---|---|
| `web` | Portada y JS/CSS referenciados por el build | HTTP y latencia por recurso. El renderizado se mide aparte en navegador. |
| `worker` | `GET /api/health` | Trayecto HTTP al Worker. |
| `datos` | `GET /api/sedes/{sede}/existencias` | Trayecto completo con sesión QA, autorización de sede, Hyperdrive y consulta. La medición incluye todas esas dependencias. |

## Ejecución preparada

El [script k6](../tests/carga/medstock.k6.js) usa tres iteraciones en el smoke.
Los escalones locales de 100, 500, 1500 y 2000 VU usan cinco minutos de rampa,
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

## Evidencia pendiente

- E-08. Medir renderizado de navegador y demostrar incorporación de una cuarta sede.
- E-09. Generar VD-01 en una base aislada y medir planes, contención y duración de
  transacciones de una prueba separada con escrituras. Usar el
  [ensayo PostgreSQL existente](../apps/api/tests/despacho.integration.test.mjs)
  como punto de partida para comprobar saldos, idempotencia y auditoría.
- E-13. Implementar y medir la mezcla CP-01 con solicitudes, confirmaciones y
  reportes. Antes y después de las escrituras, conciliar por sede, producto y
  lote. Una prueba de lecturas separadas solo caracteriza esas lecturas.
- La corrida remota de 2000 VU requiere presupuesto y recursos aprobados.
