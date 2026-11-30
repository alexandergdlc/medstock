# ADR-001 — Orientación tecnológica y aislamiento para la entrega académica

Fecha: 2026-11-15. Estado: PROPUESTO, no aceptado ni implementado.
Responsable de decisión: Alexander con evidencia de PL-003. Revisión prevista: 17 nov.
Este número identifica el primer archivo ADR existente; los ADR-01 a ADR-06 del
[documento 27](../../specs/analisis/08-gestion/27-transicion-hld-lld.md) eran preguntas
planificadas, no decisiones aceptadas. Abrir ADR separados si se cierran por separado.

## Contexto

Main solo tiene análisis. La fecha objetivo es 4 diciembre; el núcleo exige atomicidad,
FEFO, reservas, concurrencia y auditoría. Inicialmente D1 fue candidato; Alexander
ahora prioriza evaluar PostgreSQL/Supabase y Google Sign-In. No hay esquema físico
que migrar. El presupuesto no está autorizado para servicios de pago; no seleccionar
arquitectura fingiendo que el interés previo en planes Pro es compra aprobada.

## Propuesta a comprobar

React/TypeScript, API modular en Workers y una fuente SQL de verdad. Preferencia de
ensayo: PostgreSQL/Supabase + Supabase Auth/Google; alternativas D1 u otro PostgreSQL
si el spike evidencia incompatibilidad/cuota. Empezar por un backend modular y
extraer servicios solo con propiedad/contrato y necesidad demostradas; si docente
exige microservicios explícitos, registrar esa exigencia y reevaluar, no inferirla
por número de Workers. IA como ayuda aislada, caché para lecturas tolerantes y
estáticos; no caches para confirmar stock. Colas, si se justifican, para trabajo
posterior al commit con publicación recuperable e idempotencia; no una transacción
distribuida implícita entre servicios.

Identidad de proveedor separada de vínculo laboral y RBAC por sede. Google no es
rol, ni empleador. Preferir sesiones reales para pruebas. DEV/QA/sandbox efímeros,
STAGING y PROD separados, DEMO puede reservar STAGING con datos sintéticos.

## Alternativas y costo de decisión

| Alternativa | Beneficio a evaluar | Riesgo a comprobar |
|---|---|---|
| Cloudflare + D1 + proveedor identidad | Pocos límites de integración en nube | Modelo de transacción, contención y elección adicional de identidad |
| Cloudflare + PostgreSQL/Supabase/Auth | SQL relacional y proveedor identidad integrado | Latencia entre servicios, conexión/transacciones, RLS, cuotas/proyectos |
| Multiplicar servicios y almacenes de datos desde inicio | Despliegue independiente si hay frontera real | Tiempo individual, propagación de errores y consistencia distribuida |

## Pruebas y condiciones de aceptación

1. Probar transacción SQL real de hasta diez líneas que una saldo, documento y evento.
   Dos escritores sobre lote escaso, fallo entre pasos, reintento con misma identidad
   y contenido distinto. Conciliar sin negativos/dobles efectos. Medir ejecución.
2. Verificar vía de conexión desde Worker al motor seleccionado; no simular transacción
   con peticiones HTTP independientes. Si se encapsula operación en función/RPC,
   verificar identidad, privilegios y rollback; documentar qué puede llamarse directo.
3. Login Google de prueba + trabajador no autorizado; dos roles/sedes con sesiones
   reales; revocar rol y volver a pedir operación. Registrar claims válidos y control
   de permisos actual, sin tokens en evidencia. Evaluar MFA sensible con prueba AAL.
4. Preparar migración/seed desde cero y probar que la API no ofrece bypass directo
   de invariantes. RLS y funciones expuestas deben revisarse si se usa Supabase.
5. Calcular consumo/quota por entorno y CP-01, estimar almacenamiento del dataset;
   obtener acceso y presupuesto antes de ejecutar. Elegir modelo IA dentro del límite.
6. Documentar resultado por alternativa, límites, versión, decisión, consecuencias
   y plan de reversión. Si falla la opción preferida, no llamarla aceptada.

## Evidencia parcial de PL-003 (29 nov 2026)

El [ensayo SQL local](../spikes/pl-003-postgresql/README.md) pasó tres ejecuciones
en PostgreSQL 18.6. Dos despachos concurrentes de 7 unidades compitieron por 10
unidades repartidas en dos lotes. El primero confirmó 7 por FEFO. El segundo
esperó al primero y, al encontrar 3, rechazó el despacho completo. Repetir cada
clave devolvió su resultado previo. Cambiar el contenido con la misma clave fue
rechazado. Un error previo al commit revirtió saldo, documento, líneas, estado de
solicitud, auditoría y clave de operación.

La ampliación local confirmó diez líneas de una solicitud en un documento, con
un evento de auditoría y 20 asignaciones por FEFO. La falta de stock en la última
línea y un fallo antes del commit revirtieron todas las escrituras. El reintento
confirmó una sola vez. En la siguiente prueba, dos despachos de diez líneas
compitieron por los mismos productos en orden inverso. PostgreSQL observó el
bloqueo. Tras confirmar A, B recalculó y revirtió todas sus líneas al faltar
stock en la última.

**Recomendación**. Mantener PostgreSQL como primer candidato para el despacho.
Conservar la transacción única y documentar en LLD el protocolo de bloqueo que
deberán seguir todos los escritores del ámbito ubicación/producto. Confirmar
desde Workers el acceso transaccional, repetir la contención multilínea y
comprobar los permisos sobre el motor de ensayo. En ese punto quedaban por probar
la identidad real y el presupuesto. PL-004 depende de la evidencia de las
decisiones que vaya a utilizar.

## Evidencia del Worker local

El [ensayo HTTP](../spikes/pl-003-worker/README.md) pasó tres ejecuciones con
workerd, Postgres.js 3.4.8 y PostgreSQL 18.6. Se comprobaron la contención entre
solicitudes de diez líneas, la repetición concurrente de la misma clave,
la recuperación del documento, el rechazo por sede, la revocación de un permiso
sintético y el rollback ante un fallo al confirmar.

La [variante de PL-003](../spikes/pl-003-worker/README.md#variante-con-hyperdrive-local-y-jwt)
repitió el ensayo con el binding local de Hyperdrive y JWT ES256 firmados por
un emisor de prueba. Confirmó la resolución de identidad por emisor y sujeto,
la denegación de tokens inválidos y el permiso vigente por sede.

## Evidencia del Worker remoto (30 nov 2026)

El [ensayo remoto de PL-003](../spikes/pl-003-worker/ensayo-remoto.md#resultados-remotos-30-nov-2026)
confirmó Workers, Hyperdrive y PostgreSQL/Supabase en el flujo sintético de
despacho. La evidencia incluye sesiones reales de Supabase Auth, control por sede,
revocación, contención de diez líneas, idempotencia y conciliación del inventario.

**Recomendación**. Llevar PostgreSQL/Supabase como candidato preferente al diseño
del núcleo transaccional y conservar el bloqueo por ubicación y producto en el LLD.
El ADR sigue **PROPUESTO**. Quedan pendientes cuotas, presupuesto, medición de carga,
Google/MFA y las verificaciones de fallo controlado y reversión en remoto.

El aprovisionamiento de PROD, la contratación de planes, los cambios en otras
aplicaciones y cualquier carga contra Google requieren autorización específica.
