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

No se ejecutaron estas pruebas en esta tarea. Fecha prevista no significa decisión
cerrada; PL-004 depende de estos resultados. El ADR no autoriza aprovisionar PROD,
contratar planes, tocar otras aplicaciones ni iniciar carga contra Google.
