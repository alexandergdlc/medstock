# Transición controlada a HLD y LLD

Fecha: 2026-11-05. Preparación del diseño, no arquitectura implementada.
HLD describe límites, componentes, comunicaciones y decisiones de conjunto.
LLD concreta contratos, datos, algoritmos y manejo de errores para construirlos.

## Entrada al diseño

Usar [24](../06-calidad-y-validacion/24-matriz-criterios-evaluacion.md),
[25](../03-requisitos/25-ampliaciones-y-aceptacion.md),
[26](26-decisiones-y-cierre-de-negocio.md) y los RF/RN/CA originales como base.
Se puede diseñar el prototipo sintético con DP. No se puede presentar producción
sanitaria lista ni seleccionar un motor por preferencia sin resolver PN-009.

## Entregables HLD y puertas de salida

| ID | Entregable previsto | Contenido mínimo | Aceptación |
|---|---|---|---|
| HLD-01 | Contexto C4 | Actores, frontera y sistemas externos confirmados/propuestos diferenciados | Cada relación tiene propósito y datos; caché/BD no son actores |
| HLD-02 | Contenedores y despliegue | Frontend, API, persistencia, tareas asíncronas; desarrollo/ensayo/producción | Cada componente justifica RF/RNF, propietario de datos y fallo |
| HLD-03 | Seguridad | Identidad, roles, sedes, secretos, amenazas y límites de confianza | Pruebas de denegación, revocación y exportación definidas |
| HLD-04 | Datos y consistencia | Una fuente de verdad, atomicidad local, auditoría y recuperación | No depender de transacción implícita entre dos servicios |
| HLD-05 | Calidad y operación | Latencia, crecimiento, observabilidad, cuota, caché y CI/CD | Escenario + medida + presupuesto + forma de reproducir |

## Decisiones arquitectónicas por resolver mediante ADR

| ADR previsto | Pregunta | Evidencia de selección |
|---|---|---|
| ADR-01 | Monolito modular o servicios desplegables separados | Complejidad individual, fronteras de datos, costo de fallos; microservicios no se deducen del PDF |
| ADR-02 | Motor SQL y unidad transaccional | Spike: diez líneas, dos usuarios sobre mismo lote, reintento y fallo tras cada escritura; conciliación final |
| ADR-03 | Identidad/autenticación | Compatibilidad, cuotas, asignación independiente de roles y revocación; identidad externa no concede rol |
| ADR-04 | Colas y caché | Eventos posteriores al commit, idempotencia, reintentos, mensajes fallidos; matriz de datos cacheables |
| ADR-05 | Despliegue y costo | Configuración versionada, ambientes separados, límites actuales comprobados antes de aprovisionar |
| ADR-06 | Auditoría y recuperación | Referencia fuera del alcance de edición operativa, restauración comprobada, límites frente a administrador privilegiado |

Cloudflare sigue prioritario; no se contrata servicio ni cambia el presupuesto aquí.
No fijar APIs/versiones actuales sin documentación oficial al diseñar. IA/RAG se
trata como capacidad posterior de consulta, aislada de la confirmación de inventario.
Si se exige microservicio académico, definir propiedad y contrato de un servicio
concreto; múltiples Workers por sí solos no demuestran independencia arquitectónica.

## Entregables LLD

| ID | Entregable previsto | Detalle obligatorio | Aceptación |
|---|---|---|---|
| LLD-01 | Modelo lógico/físico y migraciones | Claves, índices, unidades, lotes, saldos, reservas, documentos, eventos | Restricciones impiden estados inválidos; semilla y migración repetibles |
| LLD-02 | Contratos API | Entrada/salida, autorización, validación, errores, paginación y clave de idempotencia | Positivos/negativos por operación; sin campos de paciente |
| LLD-03 | Secuencias críticas | Recepción, despacho, reserva/expiración, traslado, devolución | Actor principal/secundarios, transacción y rollback visibles |
| LLD-04 | Algoritmos | FEFO determinista, cálculo de saldo y cobertura, conflictos/reintentos | Fixtures límite AM-01 a AM-10 y CA existentes |
| LLD-05 | Asincronía | Registro de intención junto al commit si se publican eventos; envío recuperable, deduplicación y reintentos acotados | Caída entre commit y publicación no pierde trabajo ni duplica efecto |
| LLD-06 | UX y pruebas | Pantallas por rol, errores/carga/vacío, recorridos y matriz de pruebas | Cada recorrido apunta a RF/CA y EV |

## Secuencia SDD y Kanban

1. Revisar este PR y resolver observaciones sobre DP.
2. Preparar HLD y ADR iniciales; ejecutar spikes de datos/identidad/costos.
3. Aplicar speckit-plan a la capacidad activa con resultados reales; luego speckit-tasks.
4. Ejecutar speckit-analyze cuando existan spec, plan y tasks; no simularlo antes.
5. Revisar LLD y pruebas antes de implementar el incremento I1; bloquear I2 hasta
   demostrar PN-009. I3 conserva las cinco capacidades especificadas.
6. Cada tarea pasa Pendiente → Preparado → En curso → En revisión → Terminado.
   WIP: una activa y dos iniciadas como máximo. Terminado exige evidencia revisada.

Salida de HLD: ADR coherentes y riesgos explícitos. Salida de LLD: contratos,
restricciones, secuencias y pruebas que permiten implementar sin inventar políticas.
Un documento con casillas vacías no supera ninguna de esas puertas.

## Casos de uso que pasan al diseño técnico

El [catálogo](../04-casos-de-uso/10-casos-de-uso-e-historias.md) tiene 21 casos,
cada uno con una [actividad](../04-casos-de-uso/21-diagramas-de-casos-de-uso.md)
y cobertura en las [vistas UML](../04-casos-de-uso/23-diagramas-uml-de-casos-de-uso.md).
El [contrato candidato del primer recorrido](../../../docs/diseno/circuito-solicitud-despacho.md)
especifica las operaciones HTTP de solicitud, autorización y despacho, su
recuperación por clave y la consulta de auditoría. Quedan estos entregables:

| Casos | Trabajo técnico pendiente |
|---|---|
| CU-005 y CU-007 | Contratos y pantallas de recepción por lote y solicitud. Vincular estados, cantidades y autorización por sede. |
| CU-008 y CU-017 | Validar el contrato HTTP y la recuperación por clave. Detallar consumo y vencimiento de reservas y probar desde Workers. El [ensayo local](../../../docs/spikes/pl-003-postgresql/README.md) aporta evidencia de concurrencia y rollback. |
| CU-015 | Diseñar la consulta de constancia, la verificación de auditoría frente a una referencia independiente y la conciliación. |
| CU-021 | Situar la ayuda, el corpus y el proveedor en el HLD. Diseñar las pruebas por rol, guía estática y presupuesto de inferencia de E-17. |

## Extensión HLD/LLD para EV-17

HLD: componente de ayuda aislado del núcleo; corpus versionado por rol, proveedor
de inferencia reemplazable, controles de acceso y presupuesto antes de la llamada.
RAG mínimo puede recuperar fragmentos por etiquetas/búsqueda textual; no exige
base vectorial ni otro servicio de pago. Cada fragmento conserva ID/versión/enlace.

LLD: contrato de consulta (sesión, pantalla permitida, pregunta acotada), límites
de entrada/salida, timeout, sanitización, estado sin fuente y fallback. Revalidar
rol en cada petición; no confiar en permisos del historial. Renderizar texto/enlaces
con destinos permitidos, sin ejecutar HTML del modelo. No tools de escritura ni SQL.
El diseño debe impedir acceder directamente al proveedor con credenciales del navegador.
Medir calidad en español, costo y latencia antes de cerrar el modelo. La carga del
asistente se ensaya aparte de CP-01: 2000 VU de inventario no implica 2000 generaciones.
