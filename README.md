# MedStock

**Sistema de Trazabilidad de Inventario Farmacéutico y Médico en una Cadena de Clínicas.**

Proyecto individual de **Alexander Gómez de la Cruz**, UNSCH, IS-488 Arquitectura de
Software, semestre 2026-II. Desarrollo guiado por especificaciones (SDD) con GitHub
Spec Kit y Codex, y gestión del flujo con Kanban.

## Estado actual

Corte de auditoría: **15 de noviembre de 2026**. Entrega objetivo: **4 de diciembre de
2026**. El corte documenta la fase de análisis. Consultar el
[plan basado en auditoría](docs/plan-entrega-2026-12-04.md), su
[matriz de tareas](docs/plan-entrega-tareas.json) y el
[informe de brechas](docs/auditoria-2026-11-15.md).


El dossier de análisis conserva los requisitos y criterios de aceptación. La
aplicación está publicada en ensayo y la regresión candidata tiene evidencia
de inventario, acceso por sede y CP-01 con 1 VU. El informe vincula los
resultados con el commit y el ambiente de cada prueba.
[Informe técnico](docs/entrega/informe-tecnico.md).

La cadena debe admitir nuevas sedes por configuración. Tres clínicas serán los datos
iniciales de demostración. La entrega verifica una prueba mínima con 1 usuario virtual.
La capacidad máxima queda pendiente de una evaluación posterior con un perfil
de carga y evidencia propios.

## Desarrollo local

El esqueleto PL-005 incluye una web, un Worker con ruta de salud y una base
PostgreSQL reproducible para desarrollo y CI. Consulta la
[guía de arranque](docs/desarrollo-local.md).

## Documentación para comenzar

- [Informe y matriz de evidencias](docs/entrega/informe-tecnico.md).
- [Manual de operación](docs/entrega/manual-operacion.md).
- [Manual técnico y de verificación](docs/entrega/manual-tecnico.md).
- [Comenzar por el análisis](specs/analisis/00-indice-y-estado.md).
- [Especificación base Spec Kit](specs/001-trazabilidad-inventario/spec.md).
- [Revisión del análisis](docs/revision-analisis.md).
- [Principios del proyecto](.specify/memory/constitution.md).
- [Preparación en Windows y uso de Spec Kit](docs/preparacion-spec-kit.md).
- [Skills de diseño, desarrollo, pruebas y despliegue](docs/skills-desarrollo.md).
- [Trabajo con ramas y pull requests](docs/flujo-github.md).
- [Mapa del próximo entregable de análisis](docs/mapa-analisis.md).
- [Registro de comprobaciones de la preparación](docs/verificacion-configuracion.md).
- [Instrucciones para asistentes](AGENTS.md).

## Alcance de negocio acordado

Sedes y ubicaciones; catálogo de medicamentos e insumos médicos; recepción por lote;
existencias; solicitudes internas; reservas explícitas; despacho FEFO; traslados; devoluciones; ajustes;
bloqueo y retiro de lotes; consultas consolidadas; auditoría verificable.

El análisis distinguirá alcance completo y entregas incrementales. Las historias
clínicas y la dispensación clínica completa no forman parte de la primera versión.

## Base tecnológica propuesta

TypeScript, React, Vite, Tailwind CSS, Hono, Zod, SQL y Drizzle. Cloudflare es la
plataforma prioritaria; Workers y D1 fueron candidatos iniciales. La actualización
del 15 de noviembre prioriza evaluar PostgreSQL/Supabase y Google vía proveedor,
sin decisión definitiva ni cambios de infraestructura; ver [ADR propuesto](docs/adr/0001-orientacion-stack-y-entornos.md). Los límites gratuitos,
la transacción de despacho y el rendimiento se validarán antes de cerrar decisiones.
Durable Objects, KV, R2 y Workers AI son opcionales y requieren justificación.

## Organización SDD

| Ubicación | Responsabilidad |
|---|---|
| `.specify/memory/constitution.md` | Principios del proyecto |
| `.specify/templates/` | Plantillas oficiales; no son requisitos de MedStock |
| `.specify/scripts/` | Automatización oficial de Spec Kit |
| `.agents/skills/` | Skills versionadas para Codex |
| `docs/` | Guías de trabajo y evidencias de preparación |
| `specs/analisis/` | Análisis transversal y sus modelos |
| `specs/<numero>-<funcionalidad>/` | Especificación base y futuras capacidades |

Las reglas y RF normativos están en el dossier de análisis; la especificación
base los incorpora por referencia, sin copias divergentes.

## Herramienta incorporada

Spec Kit **1.2.0**, origen `github/spec-kit`, etiqueta `v1.2.0`, commit
`4ca46a0706a662b1edc07086ef16f021820c2db0`. Integración `codex`, scripts Python y
fallback Bash. Sus archivos distribuidos conservan la
[licencia MIT de GitHub](.specify/UPSTREAM-LICENSE.txt).
Esta licencia de terceros no asigna una licencia al código propio de MedStock.

## Revisión logística 0.3.0

Decisiones aceptadas: central y almacenes por sede, farmacia principal ampliable,
saldo parcial autorizado y reserva posterior a autorización. Se añade prevención
de merma mediante indicadores y redistribución supervisada. El análisis incluye
20 actividades de casos de uso, 14 procesos BPMN con fuentes editables y cuatro
vistas UML por módulo, además de los modelos de dominio/estados.

- [Tablero Kanban e Issues](docs/tablero-analisis.md).
- [Atlas de actividades](specs/analisis/04-casos-de-uso/21-diagramas-de-casos-de-uso.md).
- [Atlas BPMN](specs/analisis/02-negocio/22-diagramas-de-procesos.md).
- [Casos de uso UML](specs/analisis/04-casos-de-uso/23-diagramas-uml-de-casos-de-uso.md).

Los parámetros operativos y la validación sanitaria continúan pendientes.

## Preparación de evaluación y diseño

Los [16 criterios del profesor](specs/analisis/06-calidad-y-validacion/24-matriz-criterios-evaluacion.md) están trazados a requisitos, entregables y evidencias. Se añaden siete RNF (total: 25), verificaciones AM y un perfil de negocio para el prototipo sintético. La [transición HLD/LLD](specs/analisis/08-gestion/27-transicion-hld-lld.md) tiene puertas de entrada/salida. Documentar no equivale a implementar o validar clínicamente. Los conteos de la revisión 0.3.0 anterior se conservan como hito histórico.

## Criterio complementario: ayuda con IA

Los 16 criterios originales se conservan y se añade EV-17: [asistente de ayuda por
rol](specs/analisis/03-requisitos/29-asistente-ia-por-rol.md), con guías autorizadas,
citas, modelo gratuito candidato y degradación a ayuda estática al agotar cuota.
Está especificado, no implementado. El asistente no modifica stock ni prescribe.
