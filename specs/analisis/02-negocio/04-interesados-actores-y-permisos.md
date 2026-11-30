# Interesados, actores y permisos

**Proyecto:** MedStock · **Versión:** 0.3.0 · **Fecha:** 2026-10-15

**Estado:** borrador de análisis para revisión del propietario. Decisiones del propietario aceptadas; detalles operativos pendientes según 14.

## Interesados

| Interesado | Interés | Participación disponible |
|---|---|---|
| Alexander | Definir y desarrollar el producto | Propietario confirmado; revisión de decisiones |
| Docente IS-488 | Evidencia de requisitos, drivers y decisiones | Sílabo y rúbrica documentada en 24; aclaraciones docentes pendientes |
| Dirección de cadena | Visibilidad y control transversal | Rol objetivo; representante real por identificar |
| Responsable farmacéutico | Elegibilidad y supervisión | Validación de políticas pendiente |
| Operadores y solicitantes | Flujo comprensible y rápido | Perfiles propuestos; no entrevistados |
| Auditoría | Reconstrucción y detección de cambios | Perfil objetivo |

## Actores y responsabilidades

Administrador gestiona identidad y organización; gestor de catálogo mantiene productos;
responsable de sede supervisa su ámbito; almacenero recibe y cuenta; solicitante
(médico o responsable de servicio autorizado) solicita; farmacia valida y despacha;
responsable farmacéutico libera o bloquea; receptor de destino confirma traslado;
auditor consulta y verifica. Una persona puede tener varios roles, pero una regla de
separación de funciones prevalece sobre la suma de permisos.

## Matriz propuesta de permisos

`S` = sedes asignadas; `C` = alcance de cadena asignado; `P` = propios; `—` = no
incluido por defecto. Cualquier permiso adicional exige asignación explícita.

| Operación | Administrador | Gestor catálogo | Responsable sede | Almacenero | Solicitante | Farmacia | Resp. farmacéutico | Auditor |
|---|---|---|---|---|---|---|---|---|
| Usuarios/roles | C | — | — | — | — | — | — | lectura C |
| Sedes/ubicaciones | C | — | S ubicaciones | — | — | — | — | lectura C |
| Productos/presentaciones | — | C | lectura S | lectura S | lectura S | lectura S | lectura C | lectura C |
| Recibir/conteo | — | — | supervisar S | S | — | S si asignado | supervisar S | lectura C |
| Solicitar | — | — | S | S reposición | P/S | S reposición | — | — |
| Despachar | — | — | — | — | — | S | S si asignado | — |
| Expedir/recibir traslado | — | — | autorizar S | S si asignado | — | S si asignado | supervisar S | lectura C |
| Proponer ajuste | — | — | S | S | — | S | S | — |
| Aprobar ajuste | — | — | S si asignado | — | — | — | S si asignado | — |
| Liberar cuarentena/bloquear | — | — | — | — | — | — | S/C asignado | lectura C |
| Reservar/consumir/cancelar compromiso | — | — | supervisar S | — | P seguimiento | S | supervisar S/C | lectura C |
| Auditoría/verificación | administrativa C | — | lectura S | — | P seguimiento | lectura S | lectura S/C | lectura C |
| Reportes/exportaciones | administrativa C | — | S | S si asignado | P | S | S/C | C |

La matriz es PP-011 y debe validarse con la organización; no concede al administrador
facultades clínicas automáticas. El permiso C no significa ver cualquier dato de
cualquier cadena: este proyecto gestiona una sola cadena, con sedes configurables.

## Restricciones transversales

Se comprueban permisos en cada operación, no solo ocultando botones. Un usuario
inactivo no opera. Un cambio de rol se audita y la revocación se aplica a la siguiente
operación protegida. En un traslado, origen autoriza/expide y destino confirma recepción;
los ajustes requieren otro aprobador (PP-009). El auditor carece de edición operativa.
No se pide aprobación obligatoria de otro desarrollador en GitHub, porque el equipo
es individual; la separación operativa se ensaya con usuarios distintos.

## Contexto del sistema

```mermaid
flowchart TD
    U["Solicitante de servicio"] -->|Solicitudes| M["MedStock"]
    F["Farmacia y almacén"] -->|Recepciones y movimientos| M
    G["Administración y responsables"] -->|Configuración y autorizaciones| M
    M -->|Seguimiento y constancias| U
    M -->|Existencias y alertas| F
    A["Auditor"] -->|Consulta y verifica| M
```

Este es contexto funcional de análisis; no fija contenedores ni proveedores.

## Rutas y responsabilidades aceptadas

Farmacia es el interlocutor principal del suministro farmacéutico. Los responsables
autorizados de Emergencia, Hospitalización, Consultorios y Centro Quirúrgico pueden
solicitar; el catálogo de servicios es configurable. Farmacia valida y autoriza
demanda dentro de su sede (RF-066); el almacén central/sede prepara reposiciones
entre ubicaciones mediante traslados (RF-020 a RF-023). El operador de origen
expide y el receptor de destino confirma; no se da permiso central a toda farmacia.
La autorización automática está deshabilitada inicialmente. La separación obligatoria
de usuarios para ajustes/bajas no se extiende sin decisión a toda solicitud ordinaria.

## Dirección de diseño de identidad — 2026-11-15

La [actualización 30](../08-gestion/30-actualizacion-y-plan-de-entrega.md) mantiene esta matriz como base. Google/identidad de proveedor no concede rol ni sede; ocho perfiles de matriz y responsabilidad de receptor se revisan en LLD. La autenticación concreta y MFA son propuestas, no configuración existente.
