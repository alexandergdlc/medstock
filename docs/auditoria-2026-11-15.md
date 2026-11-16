# Auditoría de línea base — MedStock

Fecha de corte: 2026-11-15, America/Lima. Commit de main inspeccionado:
[`9733a24`](https://github.com/alexandergdlc/medstock/commit/9733a248956be5adaac90030b66c75ee8822afe7),
integrado el 5 de noviembre de 2026. Los PR #7 a #10 están integrados; cero PR abiertos
al corte. Issues abiertos: #4, #5 y #6. GitHub Actions: cero ejecuciones devueltas.
No hay cambios remotos posteriores en main al consultar. Esto no prueba ausencia de
trabajo local/no publicado ni ausencia de recursos en cuentas de nube.

## Método y límites

Se consultaron árbol recursivo, commit, PR, Issues y Actions mediante GitHub;
se contrastó su contenido con el árbol local idéntico, se leyó la documentación
normativa de negocio/calidad/gestión y se ejecutó scripts/validar_analisis.py.
Resultado base: 39 MD examinados, 214 enlaces locales válidos; 69 RF, 46 RN, 27 RNF,
21 CU, 95 CA, 10 AM y 17 EV/E/K definidos. Catorce BPMN con referencias/carriles
coherentes. No hay pruebas de producto ejecutables que correr. No se inspeccionaron
cuentas Cloudflare/Supabase, Figma/Notion, datos reales ni un despliegue externo.
La revisión estructural de XML no valida XSD BPMN ni corrección sanitaria.
No se repitió una inspección visual exhaustiva de los 18 SVG; pasar el validador no
acredita legibilidad de cada imagen.

## Componentes existentes y ausentes

| Área | Evidencia de main | Estado |
|---|---|---|
| Análisis | 30 documentos numerados + README de interoperabilidad; IDs y modelos | Avanzado, pendiente revisión de detalles y validación externa |
| Diagramas | 4 fuentes PUML y 4 SVG UML de CU, 14 BPMN y 14 SVG; Mermaid en MD | Artefactos de análisis; CU-021 solo actividad textual/Mermaid, sin vista UML equivalente |
| SDD | Spec Kit, constitución, spec y checklist | Preparado; faltan plan y tasks técnicos |
| Seguimiento | docs/tablero-analisis.md, K-01–K-17 e Issues #4–#6 | Tablas históricas mezcladas; sin cronograma operativo previo ni Projects acreditado |
| Frontend/API | No package.json, lockfile, app src ni endpoints | No implementados en main |
| Persistencia | Sin esquema físico, migraciones, seed o pruebas SQL | Motor y transacción por validar |
| Identidad/seguridad | Matriz y requisitos; sin sesiones/OAuth/RBAC implementados | Propuesta, no autenticación real |
| Entornos/IaC | Sin wrangler config, destinos ni pipeline de despliegue | Pendiente |
| Pruebas/observabilidad | Validador documental; sin suites, k6, reportes ni métricas de producto | Pendiente ejecución |
| Asistente | Documento 29 y trazabilidad EV-17 | Especificación solamente |

## Matriz de los 17 criterios

Los nombres y aceptación normativos están en [24](../specs/analisis/06-calidad-y-validacion/24-matriz-criterios-evaluacion.md).
No hay puntajes definidos por el PDF ni porcentaje de implementación calculable.
Responsable de cada cierre: Alexander, con asistencia de Codex; PL son tareas del
[plan](plan-entrega-2026-12-04.md), E identifica evidencia, no un archivo ya producido.

| Criterio / evidencia | Estado real | Existente | Brecha | Tarea |
|---|---|---|---|---|
| EV-01 / E-01 | Base avanzada | Problema/objetivos/69 RF y 27 RNF trazados | Revisar perfil académico y decisiones; validación externa abierta | PL-002 |
| EV-02 / E-02 | Análisis avanzado; diseño pendiente | 21 CU, actividades, dominio/estados y 14 BPMN | Diseño concreto de API/datos/errores y UX | PL-004 |
| EV-03 / E-03 | Preparación solamente | Documento 27 describe entregables HLD/LLD | C4 de contenedores/despliegue y LLD ejecutables; no confundir UML CU con arquitectura | PL-003/004 |
| EV-04 / E-04 | Parcial | Spec Kit y spec + checklist 12/15 | No hay plan.md ni tasks.md de capacidad; recorrer SDD hasta pruebas | PL-004 |
| EV-05 / E-05 | Pendiente | CA/AM y plan de pruebas escritos | No hay suites unitarias/integración de aplicación | PL-005–018 |
| EV-06 / E-06 | Pendiente | Recorridos especificados | No hay aplicación ni suite navegador E2E | PL-007–018 |
| EV-07 / E-07 | Pendiente implementación | RNF de UX y casos definidos | Pantallas, estados y pruebas por rol/teclado/tamaño | PL-006–016 |
| EV-08 / E-08 | Pendiente evidencia | CP-01 y VD-01 candidatos | Frontend/backend no construidos ni medidos | PL-016/017 |
| EV-09 / E-09 | Pendiente evidencia | Integridad y concurrencia definidas | Sin migraciones/motor validado/índices ni medición | PL-003/017 |
| EV-10 / E-10 | No verificable desde repositorio | RNF-019 | No hay configuración de app/DNS/CDN en main; no se inspeccionó cuenta Cloudflare | PL-016 |
| EV-11 / E-11 | Pendiente | RNF-020 | Sin política implementada ni evidencia hit/miss | PL-016 |
| EV-12 / E-12 | Pendiente | RNF-021 | No hay .github/workflows y API de Actions devuelve 0 ejecuciones | PL-005/016 |
| EV-13 / E-13 | Pendiente | Perfil candidato y presupuesto advertido | Sin script k6 ni resultados; 2000 VU no demostrado | PL-017 |
| EV-14 / E-14 | Parcial | Repositorio con documentación y validador | Sin código de producto, esquema, migraciones, seed ni lockfile | PL-005–018 |
| EV-15 / E-15 | Pendiente final | Plan E-15 | No hay informe final versionado en repo; no se auditaron archivos externos | PL-019 |
| EV-16 / E-16 | Pendiente final | Guion E-16 | No hay ensayo/presentación final verificable en main | PL-020 |
| EV-17 / E-17 | Especificado; no implementado | RF-069/CU-021/CA-069 y documento 29 | Sin modelo integrado, corpus desplegado, benchmark ni evidencia por rol | PL-015/016 |

## Hallazgos de consistencia y decisiones

1. **Alta: arquitectura no cerrada.** README/constitución priorizan D1 como candidato
   inicial, mientras la actualización de Alexander propone PostgreSQL/Supabase.
   No hay migraciones que obliguen a D1. Registrar propuesta nueva y decidir por
   spike; no cambiar la constitución como si ya existiera decisión final.
2. **Alta: permisos no son cuatro roles.** La matriz 04 contiene ocho columnas de
   perfiles operativos; su texto añade receptor de destino como responsabilidad.
   Diseñar permisos/asignaciones de receptor sin inventar automáticamente un noveno
   rol o reducirlos a cuatro. Véase [identidad](entornos-identidad-2026-11.md).
3. **Alta: no hay evidencia de escala.** CP-01 contempla 2000 VU con mezcla/pausas;
   presupuesto gratuito no permite asumir toda la prueba remota. Mantener resultados
   locales/remotos separados y resolver presupuesto antes de ejecución.
4. **Media: checklist 12/15.** No hay validación clínica/operativa externa ni perfil
   de carga/presupuesto aprobados. DP permite un prototipo sintético; no cerrar
   casillas de preparación productiva por producir más MD.
5. **Media: referencias de estado antiguas.** Documento 04 aún dice rúbrica pendiente;
   la rúbrica ya está en 24 y la fecha ahora es 4 diciembre. Documento 14/26 tiene
   PN-008 parcialmente abierto por fecha. Este PR corrige esas menciones y agrega
   el cierre de fecha, manteniendo pendiente hora/puntajes/aclaraciones docentes.
6. **Media: vistas UML no cubren aún CU-021.** Actividades sí tienen los 21 casos;
   las cuatro vistas UML son históricas de 0.3.0. Completar vista coherente en diseño,
   sin afirmar que ya existe un quinto SVG.
7. **Media: los estados K no reflejan avance de producto.** Permanecen pendientes
   hasta producir evidencia. PL desglosa ejecución con dependencias y fechas; no
   cerrar #4–#6 en bloque. Kanban no usa estados de cantidades de medicamentos.

## Cierre de los Issues al corte

| Issue | Resuelto documentalmente | Sigue abierto |
|---|---|---|
| [#4](https://github.com/alexandergdlc/medstock/issues/4) | DP de ensayo: reserva 30 min, fechas/umbrales configurables | Revisar aceptación del perfil y no atribuir validación clínica |
| [#5](https://github.com/alexandergdlc/medstock/issues/5) | Matriz de ensayo y fuentes disponibles | Validación real, autoridades y aplicabilidad sanitaria |
| [#6](https://github.com/alexandergdlc/medstock/issues/6) | Rúbrica y fecha 4 diciembre identificadas | Confirmación de perfil/ritmo/duración, presupuesto y medición de carga |

Conclusión: existe una base de análisis sustancial, pero no una aplicación parcialmente
terminada que solo requiera desplegarse. El plan es una propuesta acelerada y medible,
con puertas de salida y riesgo explícito; no una garantía de completar todas las fases
por asignarles fechas.
