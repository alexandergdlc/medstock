# PL-004 — Diseño técnico del circuito de solicitud y despacho

Estado: borrador del primer recorrido de diseño. Fecha: 2026-11-30.
Alcance: HU-002, autorización de demanda RF-066 y permisos por sede de HU-003.
Incluye la constancia y la lectura de su evento de auditoría. La
[especificación base](spec.md) conserva el alcance transversal de MedStock.

## Contexto técnico

| Aspecto | Propuesta para este recorrido |
|---|---|
| Interfaz | React y TypeScript. Solicitante envía y sigue su solicitud. Farmacia autoriza, propone y confirma. Auditor consulta con permiso. |
| API | Un Worker modular con módulos de acceso, solicitudes, inventario/despachos y auditoría. Hono y Zod son candidatos. |
| Identidad | Supabase Auth como emisor de ensayo. MedStock vincula identidad con actores y permisos vigentes por sede, servicio o farmacia. |
| Persistencia | PostgreSQL/Supabase vía Hyperdrive como candidato preferente del ADR-001. La API coordina una transacción PostgreSQL por confirmación. |
| Calidad | Probar integridad, revocación, idempotencia y conciliación con datos sintéticos. Las metas de usuarios concurrentes y latencia requieren medición. |

## HLD — Contexto, contenedores y confianza

```mermaid
flowchart LR
    Operadores["Solicitante, Farmacia y Auditor"]
    Auth["Supabase Auth"]
    subgraph MedStock["MedStock"]
        Web["Interfaz web"]
        API["API modular en Workers"]
        PG["PostgreSQL"]
    end
    Operadores -->|Solicitudes, autorización y consulta| Web
    Web -->|Inicio de sesión| Auth
    Web -->|HTTPS y sesión| API
    API -->|Valida firma con claves públicas| Auth
    API -->|SQL mediante Hyperdrive| PG
```

La API verifica sesión, asignación actual y alcance del recurso. El navegador
recibe vistas y respuestas autorizadas de la API. Las credenciales SQL se
gestionan fuera del navegador y la base conserva el estado operativo de
solicitudes, lotes, despachos y auditoría. El módulo de consultas entrega
constancias a partir de lo confirmado. El Worker puede escalar por instancias
sin depender de memoria compartida para bloquear ni deduplicar.

| Entorno | Uso y aislamiento |
|---|---|
| DEV | Frontend y API locales, base desechable y datos sintéticos. |
| QA | CI prueba migraciones, reglas y API sobre datos nuevos. Ejecuta el navegador en el entorno de prueba cuando exista la interfaz. |
| Ensayo remoto PL-003 | Worker desplegado, acceso restringido por Cloudflare Access, Hyperdrive y proyecto Supabase aislado. Evidencia de integración del proveedor. |
| STAGING / DEMO | Destino previsto para una versión candidata de la aplicación con datos sintéticos y un entorno separado de PROD. |
| PROD | Destino futuro sujeto a arquitectura, cuotas, presupuesto y aprobación. Credenciales, datos y despliegue separados. |

Para lecturas operativas de autorización, saldo y elegibilidad se consulta la
fuente vigente. Se puede cachear la entrega de recursos estáticos. La
observabilidad debe correlacionar estado HTTP, duración, espera de bloqueo y
referencia de operación sin guardar JWT, contraseñas ni datos de pacientes.
La publicación de una versión debe conservar identificación de commit y versión
para reproducir el ensayo y probar su reversión.

## LLD, contrato y validación

- [Modelo de datos y secuencia transaccional](data-model.md).
- [Contrato HTTP del circuito](../../docs/diseno/circuito-solicitud-despacho.md).
- [Recorrido y matriz de validación](quickstart.md).
- [Decisiones, alternativas y brechas del ensayo](research.md).
- [Tareas de implementación por dependencias](tasks.md).

Las rutas y respuestas de la API se definen en el contrato enlazado. El
límite de diez líneas del ensayo es una característica del conjunto probado.
El máximo operativo y el formato final de la evidencia de parciales se revisan
antes de fijarlos en una migración o contrato publicado.

## Comprobación de la constitución

| Principio | Aplicación al primer recorrido |
|---|---|
| Especificaciones y evidencia | Se enlazan HU, CU, RF, RN, CA y AM a casos comprobables en la guía de validación. |
| Integridad | Una transacción confirma inventario, documento, auditoría e idempotencia. El modelo define el protocolo de bloqueos. |
| Seguridad | Los permisos se evalúan en backend y se revalidan antes de confirmar. |
| Rendimiento | El ensayo remoto respalda integración funcional. Las pruebas de carga y la definición de objetivos siguen en el plan de validación. |
| Simplicidad y costo | API modular y una fuente SQL. Elección tecnológica y presupuesto pendientes de decisión formal. |

PL-005 prepara el esqueleto y las migraciones. PL-006 y PL-007 aportan identidad,
sedes y existencias. PL-008 implementa demanda y autorización. PL-009 implementa
el despacho diseñado aquí. El consumo de reservas se detalla en PL-010. El
diseño pendiente de los demás recorridos y criterios de HLD/LLD continúa
registrado en la [transición de arquitectura](../analisis/08-gestion/27-transicion-hld-lld.md).
