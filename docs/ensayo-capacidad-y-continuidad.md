# Ensayo de capacidad y continuidad de MedStock

Este procedimiento prepara la validación de PL-006 y PL-017 para la entrega.
El [perfil CP-01 y el volumen VD-01](../specs/analisis/06-calidad-y-validacion/16-drivers-y-escenarios-de-calidad.md#cp-01--perfil-candidato-de-carga)
definen la meta y los criterios candidatos. El [ensayo remoto de PL-003](spikes/pl-003-worker/ensayo-remoto.md)
aporta evidencia funcional de otro montaje. La capacidad del sistema completo sigue pendiente.

## Límites que condicionan el ensayo

| Componente | Evidencia y verificación pendiente |
| --- | --- |
| Workers | [Workers Free](https://developers.cloudflare.com/workers/platform/limits/#daily-requests) publica 100 000 peticiones diarias por cuenta. Verificar el plan y el saldo diario antes de ensayar. Las 120 000 acciones del tramo pico de CP-01 exceden ese límite si cada acción llama al Worker al menos una vez. |
| Hyperdrive y PostgreSQL | [Hyperdrive Free](https://developers.cloudflare.com/hyperdrive/platform/limits/#connection-limits) publica unas 20 conexiones al origen por configuración. [Supabase Nano](https://supabase.com/docs/guides/platform/compute-and-disk#postgres-replication-slots-wal-senders-and-connections) publica 60 conexiones máximas a la base, compartidas con los demás consumidores. Confirmar cómputo, región, tipo de conexión, límite efectivo y consumo observado. Medir espera del pool y duración y bloqueos de transacciones. |
| Supabase Auth | Cada petición protegida con JWT válido intenta consultar `/auth/v1/user`. La [tabla de límites de Auth](https://supabase.com/docs/guides/auth/rate-limits) incluye esa ruta en el grupo limitado por IP. Confirmar cómo se aplica al `GET` autenticado desde el Worker y observar `429` en el proveedor. Evitar una proyección a partir de una sola IP, una sola sesión o una cuota publicada sin validar. |

Fuentes de cuotas consultadas el 8 de diciembre de 2026. Los valores de la
cuenta y el margen para otras aplicaciones deben confirmarse en los paneles.

## Orden de comprobación

1. **PL-006, acceso real.** Completar [el recorrido con una cuenta de ensayo](acceso-google.md).
   Registrar inicio, sede permitida, sede denegada y cierre con sus estados HTTP.
   `/api/health` comprueba la respuesta del Worker. La petición autenticada a
   `/api/sesion` y la consulta de ubicaciones comprueban Auth y PostgreSQL.
2. **PL-006, fallo controlado.** Ejecutar
   `node --test apps/api/tests/sesion-vigente.test.mjs`. Se simulan `429` y `503`
   de Auth y un fallo del repositorio de datos. Verificar `503` sin datos protegidos
   ni caché, ausencia de consulta SQL durante el fallo de Auth y retorno a `200`
   tras recuperar las dependencias. La simulación comprueba el contrato HTTP,
   mientras la prueba remota mide el comportamiento de la infraestructura.
3. **PL-017, línea base remota acotada.** Con entorno aislado y presupuesto aprobado,
   fijar versión, dataset, planes, región, ventana, volumen máximo de peticiones y
   criterio de interrupción. Empezar con peticiones secuenciales a las rutas
   disponibles y aumentar ritmo solo mientras haya margen. Medir Google OAuth
   por separado con cuentas consentidas. Usar sesiones de ensayo ya emitidas para
   la medición de las rutas protegidas.
4. **PL-017, capacidad del sistema completo.** Cuando existan las rutas que exige
   CP-01, ejecutar su mezcla y el ensayo de contención con VD-01 o documentar la
   variante aprobada. Aplicar los criterios candidatos de ESC-002, reconciliar las
   existencias y comprobar que los reintentos conservan un solo movimiento por
   clave. Registrar la carga ofrecida y completada para detectar saturación del
   generador. El [plan de entrega](plan-entrega-2026-12-04.md#hitos-y-respuesta-ante-desvíos)
   exige aprobación de presupuesto para carga remota y planes de pago.

## Evidencia para la exposición

- **Worker:** solicitudes y errores de plataforma, CPU por petición, p50/p95/p99
  y estados por ruta. Separar `401`/`403` esperados, `429`, `5xx` y timeouts.
- **Auth y PostgreSQL:** latencia y `429`/`5xx` en Auth, conexiones al origen y
  espera en Hyperdrive, CPU, memoria, I/O y bloqueos en PostgreSQL. Registrar un
  identificador de corrida y la hora UTC para cruzar las gráficas. Excluir tokens,
  secretos y datos personales de la evidencia.
- **Recuperación:** distinguir Auth de base de datos antes de actuar. Tras una
  interrupción, repetir acceso permitido y denegado. Para un movimiento con
  respuesta incierta, recuperar el resultado mediante la misma clave de
  idempotencia y comprobar el saldo antes de repetir la demostración.

Ante un fallo remoto durante la exposición, presentar la evidencia versionada
del ensayo PL-003 y explicar qué dependencias fallaron y qué partes se habían
verificado. Mantener como propuesta el inicio con Google OIDC y sesión propia
hasta decidir su política de expiración y revocación. Esa arquitectura puede
desacoplar las sesiones vigentes de Auth externo y sigue dependiendo de la
disponibilidad del Worker y del almacén de sesiones.
