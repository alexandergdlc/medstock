# Casos de uso y recorridos del usuario

**Proyecto:** MedStock · **Versión:** 0.3.0 · **Fecha:** 2026-10-15

**Estado:** borrador de análisis para revisión del propietario. Decisiones del propietario aceptadas; detalles operativos pendientes según 14.

## Catálogo y uso

Los criterios principales están en 08; los casos amplían precondiciones, pasos y
alternativas sin duplicar reglas normativas. Todos comparten postcondición mínima:
un rechazo conocido no cambia inventario; un resultado incierto requiere consulta.
Los pasos describen negocio, no contratos API ni clases de implementación.

## CU-001 — Acceder y operar con seguimiento

**Actor:** Usuario.

**Precondiciones:** Cuenta activa; servicio disponible.

**Entrada/disparador:** Credenciales o sesión. **Postcondición:** Acceso autorizado o rechazo informado.

**Requisitos:** RF-001, RF-040.

**Flujo principal:**

1. Identificar usuario.
2. Seleccionar ámbito permitido.
3. Ejecutar operación y conservar referencia de seguimiento.

**Alternativas y errores:**

- Credenciales inválidas: informar sin revelar stock.
- Sesión cerrada/revocada: impedir nueva operación.
- Resultado incierto: ofrecer consulta, no inventar cancelación.

## CU-002 — Administrar identidades y permisos

**Actor:** Administrador.

**Precondiciones:** Permiso administrativo vigente.

**Entrada/disparador:** Alta/cambio de rol o baja de usuario. **Postcondición:** Asignación vigente y evento de auditoría.

**Requisitos:** RF-002, RF-038.

**Flujo principal:**

1. Seleccionar usuario y ámbito.
2. Validar rol y separación de facultades.
3. Confirmar cambio y registrar autor/instante.

**Alternativas y errores:**

- Sin permiso: rechazar.
- Usuario revocado: siguiente operación rechazada.
- Evitar que un cambio administrativo implique facultad clínica no asignada.

## CU-003 — Gestionar establecimientos

**Actor:** Administrador o responsable de sede.

**Precondiciones:** Identidad y permiso de configuración.

**Entrada/disparador:** Nueva sede/ubicación o solicitud de cierre. **Postcondición:** Estructura vigente y referencias conservadas.

**Requisitos:** RF-003, RF-004, RF-036, RF-065.

**Flujo principal:**

1. Validar código único y zona horaria.
2. Vincular ubicaciones y servicios.
3. Guardar sin crear cantidades de inventario.

**Alternativas y errores:**

- Código duplicado: no crear otra entidad.
- Cierre con stock/tránsito: impedir y listar pendientes.

## CU-004 — Mantener catálogo y políticas

**Actor:** Gestor de catálogo o responsable central.

**Precondiciones:** Permiso específico y unidad definida.

**Entrada/disparador:** Producto, presentación o parámetro. **Postcondición:** Versión utilizable del catálogo.

**Requisitos:** RF-005, RF-006, RF-037.

**Flujo principal:**

1. Identificar producto/fabricante.
2. Definir unidad base y conversiones.
3. Guardar y registrar cambios.

**Alternativas y errores:**

- Factor inválido: rechazar.
- Producto con historia: desactivar, no borrar.
- Cambio no recalcula cantidades históricas.

## CU-005 — Recibir productos por lote

**Actor:** Almacenero autorizado.

**Precondiciones:** Sede/ubicación activa; catálogo y procedencia.

**Entrada/disparador:** Documento, líneas y evaluación física. **Postcondición:** Entrada confirmada y constancia.

**Requisitos:** RF-007, RF-008, RF-009.

**Flujo principal:**

1. Registrar documento y detalle con lotes.
2. Clasificar aceptación u observación.
3. Convertir a unidad base y revisar totales.
4. Confirmar entrada, balances y evento como unidad de negocio.

**Alternativas y errores:**

- Lote contradictorio: revisión, sin confirmar.
- Observado: cuarentena.
- Reintento: recuperar recepción original.
- Fallo anterior a confirmar: sin efecto.

## CU-006 — Consultar stock e historial

**Actor:** Usuario autorizado.

**Precondiciones:** Ámbito autorizado.

**Entrada/disparador:** Filtros y producto/lote. **Postcondición:** Saldo por condición e historial con corte.

**Requisitos:** RF-010, RF-011, RF-012.

**Flujo principal:**

1. Validar ámbito.
2. Aplicar filtros y paginar.
3. Mostrar disponible separado de no disponible.
4. Consultar movimientos del lote.

**Alternativas y errores:**

- Sin permiso: rechazar sin filtrar datos después de entregarlos.
- Saldo puede cambiar: no prometer asignación desde consulta.
- Alertas no generan movimientos.

## CU-007 — Solicitar insumos al servicio

**Actor:** Solicitante.

**Precondiciones:** Servicio de la sede; producto activo.

**Entrada/disparador:** Líneas positivas en unidad base. **Postcondición:** Solicitud enviada o remanente cancelado.

**Requisitos:** RF-013, RF-014, RF-042, RF-043.

**Flujo principal:**

1. Crear borrador sin datos personales clínicos.
2. Revisar cantidades y enviar sin comprometer stock; consultar decisión y saldo autorizado.
3. Consultar avance y cancelar pendiente cuando proceda.

**Alternativas y errores:**

- Enviar no reserva stock en PP-006.
- Línea atendida no se edita ni se cancela retroactivamente.
- Cantidad inválida: corregir antes de enviar.

## CU-008 — Despachar mediante FEFO

**Actor:** Farmacia.

**Precondiciones:** Solicitud autorizada vigente y permiso de salida.

**Entrada/disparador:** Identidad de operación, cantidad y aceptación parcial. **Postcondición:** Despacho confirmado con remanente y constancia.

**Requisitos:** RF-015, RF-016, RF-017, RF-018, RF-019, RF-041.

**Flujo principal:**

1. Revisar servicio, autorización vigente, pendiente autorizado y elegibilidad.
2. Proponer asignación FEFO de lotes.
3. Registrar aceptación parcial si corresponde.
4. Revalidar permisos, lotes y saldos al confirmar.
5. Confirmar documento, cantidades y auditoría como unidad.
6. Emitir constancia con los lotes realmente entregados.

**Alternativas y errores:**

- Stock cambió: recalcular o rechazar, no usar propuesta obsoleta.
- Bloqueo/vencimiento: excluir.
- Fallo parcial: sin salida confirmada incompleta.
- Respuesta perdida: consultar la misma operación.
- Misma identidad y contenido diferente: rechazar.

## CU-009 — Expedir traslado

**Actor:** Responsable de origen y operador autorizado.

**Precondiciones:** Ubicaciones de custodia activas distintas, de la misma sede o de establecimientos diferentes.

**Entrada/disparador:** Solicitud, autorización y líneas. **Postcondición:** Unidades en tránsito y salida de origen.

**Requisitos:** RF-020, RF-021.

**Flujo principal:**

1. Registrar demanda y destino.
2. Autorizar en origen.
3. Asignar lotes elegibles y confirmar salida a tránsito.
4. Emitir detalle para recepción.

**Alternativas y errores:**

- Sin stock: no expedir.
- Sin autorización: no confirmar.
- Reintento no duplica tránsito.
- Salida confirmada no se cancela como borrador.

## CU-010 — Recibir y resolver traslado

**Actor:** Receptor de destino y responsable autorizado.

**Precondiciones:** Traslado expedido con cantidades pendientes.

**Entrada/disparador:** Conteo, condición y evidencia. **Postcondición:** Recepción registrada o diferencia pendiente.

**Requisitos:** RF-022, RF-023.

**Flujo principal:**

1. Identificar traslado y lotes.
2. Registrar recibidas aceptadas/observadas.
3. Reducir tránsito por lo efectivamente recibido.
4. Registrar faltantes y resolver con autorización si aplica.

**Alternativas y errores:**

- Nunca recibir más del pendiente.
- Daño recibido: segregar en destino.
- Faltante: sigue pendiente, no ajuste implícito.
- Repetir confirmación devuelve el resultado original.

## CU-011 — Recibir y evaluar devolución

**Actor:** Receptor y responsable farmacéutico.

**Precondiciones:** Despacho identificado y saldo retornable.

**Entrada/disparador:** Cantidad/lote devuelto y evidencia. **Postcondición:** Cuarentena y decisión documentada.

**Requisitos:** RF-024, RF-025, RF-059, RF-060, RF-061.

**Flujo principal:**

1. Verificar relación con despacho original.
2. Registrar devolución física en cuarentena.
3. Evaluar condiciones y vigencia.
4. Liberar lo aprobado o mantener segregado para baja.

**Alternativas y errores:**

- Exceso acumulado: rechazar.
- Lote no coincide: investigar, sin acreditar utilizable.
- Vencido: no liberar.
- No asumir estado clínico desde datos de inventario.

## CU-012 — Contar y ajustar

**Actor:** Operador y aprobador distinto.

**Precondiciones:** Permisos, corte y ámbito definidos.

**Entrada/disparador:** Conteo, motivo y evidencia. **Postcondición:** Ajuste confirmado o rechazado.

**Requisitos:** RF-026, RF-027.

**Flujo principal:**

1. Registrar corte y cantidades físicas.
2. Comparar con saldo y proponer diferencia.
3. Otro usuario revisa evidencia y saldo vigente.
4. Autorizar compensación y registrar el vínculo.

**Alternativas y errores:**

- Autoaprobación: rechazar.
- Saldo cambió: revalidar diferencia, no aplicar delta obsoleto.
- Ajuste negativo excesivo: rechazar.

## CU-013 — Bloquear, liberar o retirar lote

**Actor:** Responsable farmacéutico/central.

**Precondiciones:** Permiso sobre alcance.

**Entrada/disparador:** Lote, motivo, evidencia y sedes afectadas. **Postcondición:** Elegibilidad restringida y seguimiento.

**Requisitos:** RF-028, RF-029.

**Flujo principal:**

1. Identificar lote y ámbito.
2. Registrar bloqueo.
3. Localizar saldo, tránsito y salidas previas.
4. Documentar acciones y eventual liberación permitida.

**Alternativas y errores:**

- Lote ya despachado: mantener historia y localizar, no borrar.
- Propuesta de despacho anterior: revalidar bloqueo.
- Vencido: no liberar para salida ordinaria.

## CU-014 — Registrar baja o compensación

**Actor:** Responsable autorizado.

**Precondiciones:** Documento original/conteo y autorización.

**Entrada/disparador:** Motivo, evidencia, cantidades y condición. **Postcondición:** Movimiento vinculado de salida o corrección.

**Requisitos:** RF-030, RF-031, RF-062.

**Flujo principal:**

1. Seleccionar origen de la corrección.
2. Revisar efectos posteriores y elegibilidad de cantidades.
3. Autorizar y confirmar movimiento.
4. Conservar historia y evidencia de aprobación.

**Alternativas y errores:**

- No revertir recepción consumida creando negativos.
- No confundir baja informática con destrucción física.
- Reintento produce una sola compensación.

## CU-015 — Auditar, verificar y conciliar

**Actor:** Auditor.

**Precondiciones:** Permiso de lectura y referencia de verificación.

**Entrada/disparador:** Periodo, ámbito y cierre esperado. **Postcondición:** Informe de resultados y anomalías.

**Requisitos:** RF-032, RF-033, RF-039, RF-063, RF-064.

**Flujo principal:**

1. Recorrer operaciones y documentos.
2. Comparar saldos con movimientos y tránsito.
3. Verificar historial frente a referencia confiable.
4. Registrar alcance, limitaciones y anomalías.

**Alternativas y errores:**

- Referencia no disponible: resultado incompleto/no concluyente.
- Cadena reescrita sin referencia independiente no prueba integridad.
- No autocorregir discrepancias ni permitir al auditor editar stock.

## CU-016 — Consolidar y exportar

**Actor:** Responsable central o auditor.

**Precondiciones:** Permiso y fecha de corte.

**Entrada/disparador:** Filtros y ámbito. **Postcondición:** Reporte/exportación con corte y permisos.

**Requisitos:** RF-034, RF-035.

**Flujo principal:**

1. Seleccionar sedes permitidas y periodo.
2. Consolidar sin duplicar tránsito.
3. Mostrar filtros, unidades y corte.
4. Exportar el mismo conjunto autorizado.

**Alternativas y errores:**

- No sumar unidades incompatibles como stock único.
- Corte inconsistente: advertir o rechazar reporte, no presentar exactitud falsa.
- Sin permiso de sede: excluir antes de producir salida.

## Relación con historias de usuario

Las historias priorizadas están en la especificación Spec Kit y se prueban con
fixtures controladas de sus dependencias. No se necesita repetir un catálogo completo
de requisitos dentro de cada historia. El mantenimiento del producto requiere seguir
la relación historia → CU → RF → RN → CA de 15.

## CU-017 — Reservar, consumir y liberar cantidades

**Actor:** Farmacia autorizada; expiración disparada por tiempo operativo.

**Precondiciones:** Solicitud autorizada vigente, sede habilitada, duración finita configurada y lotes elegibles.

**Entrada/disparador:** Cantidad a comprometer, identidad y fin de reserva. **Postcondición:** Compromiso o consumo/liberación coherente sin efecto duplicado.

**Requisitos:** RF-044, RF-045, RF-046, RF-047, RF-048, RF-049, RF-050.

**Flujo principal:**

1. Comprobar autorización de la demanda, saldo autorizado pendiente y libre elegible sin usar una vista antigua como garantía.
2. Crear explícitamente reserva por lote mediante FEFO; confirmar compromiso y registro juntos.
3. Mostrar asignación, fin, remanente y propietario de la solicitud.
4. Al despachar, revalidar identidad, tiempo, lote y cantidad y consumir físico/compromiso juntos.
5. Cancelar remanente o reconocer expiración/invalidación; registrar una sola liberación.

**Alternativas y errores:**

- Solicitar por sí solo no reserva; no crear reserva con plazo indefinido.
- Dos reservas compiten por diez: no se apartan más de diez en total.
- En T o después no se consume, aunque limpieza todavía no haya actualizado la etiqueta.
- Un lote bloqueado no queda libre al invalidar su reserva.
- Cancelación y consumo concurrentes se resuelven una sola vez por cantidad remanente.

## CU-018 — Interpretar fechas e identificar vencimientos

**Actor:** Responsable farmacéutico y operador autorizado.

**Precondiciones:** Política de fecha y zona identificadas; producto dentro de alcance.

**Entrada/disparador:** Valor del rótulo, precisión, versión de política y umbrales. **Postcondición:** Fecha operativa interpretable y decisión trazable.

**Requisitos:** RF-051, RF-052, RF-053, RF-054.

**Flujo principal:**

1. Capturar fecha tal como se declara y precisión día o mes/año.
2. Aplicar solo una interpretación autorizada para el producto y conservar referencia.
3. Si cambia la política, registrar revisión y evaluar lotes afectados sin reescribir historia.
4. Identificar próximos a vencer según umbral y corte.
5. Al reservar o despachar, volver a comprobar elegibilidad con el tiempo operativo actual.

**Alternativas y errores:**

- Formato imposible o mes/año sin política: retener para revisión y no habilitar despacho.
- Alerta de proximidad no equivale a vencido.
- Cambiar hora del navegador no prolonga elegibilidad.
- No afirmar que el corte <= hoy es un mandato de MINSA: continúa propuesto en PP-003.

## CU-019 — Solicitar y ejecutar autorizaciones operativas

**Actor:** Operador solicitante y responsable con permiso específico.

**Precondiciones:** Tipo de operación configurado para aprobación y ámbito asignado.

**Entrada/disparador:** Documento/versiones, cantidades, lotes, motivo y evidencia. **Postcondición:** Decisión recuperable y ejecución sobre contenido vigente.

**Requisitos:** RF-055, RF-056, RF-057, RF-058, RF-066.

**Flujo principal:**

1. Preparar solicitud de aprobación identificando versión y contenido.
2. Presentar a un aprobador autorizado por tipo y sede.
3. Registrar aprobación o rechazo con autor, instante y motivo.
4. Antes de ejecutar, comprobar contenido, permiso vigente y stock/condiciones actuales.
5. Ejecutar la operación vinculada con su identidad y auditoría; aprobación sola no cambia stock.

**Alternativas y errores:**

- Para ajuste/baja, creador y aprobador deben diferir según política; roles acumulados no exceptúan.
- Otra sede o permiso revocado: no aprobar/ejecutar.
- Cambia cantidad/lote/contenido significativo: nueva revisión, no reutilizar aprobación.
- Saldo insuficiente al ejecutar: rechazo coherente aunque hubiera aprobación previa.

## CU-020 — Evaluar riesgo y redistribución

**Actor:** Responsable de farmacia o cadena.

**Precondiciones:** Permisos de lectura, periodo y política de indicadores identificados.

**Entrada/disparador:** Revisión de sobrestock, vencimientos o demanda pendiente.
**Postcondición:** Riesgos informados y propuesta decidida, sin movimiento automático.

**Requisitos:** RF-067, RF-068.

**Flujo principal:**

1. Consultar saldos, demanda, salidas finales y vencimientos con corte y ámbito.
2. Evaluar historial y señalar cobertura no calculable cuando corresponda.
3. Comparar origen libre elegible con necesidad y restricciones del destino.
4. Revisar propuesta y registrar aceptación o descarte con motivo.
5. Si se acepta, iniciar traslado vinculado, sujeto a autorización y revalidación al expedir.

**Alternativas y errores:**

- Historial insuficiente o cero demanda: mostrar limitación, no falsa cobertura segura.
- Lote bloqueado, reservado o tiempo de traslado incompatible: excluir o pedir revisión.
- Stock cambia después de propuesta: revalidar antes de expedir.
- No incrementar consumo aparente con traslados, bajas o ajustes.


Diagramas complementarios: [actividades de cada caso](21-diagramas-de-casos-de-uso.md) y [vista UML por módulo](23-diagramas-uml-de-casos-de-uso.md).

## CU-021 — Obtener ayuda contextual por rol

**Actor principal:** Solicitante, farmacia, almacenero o auditor habilitado.
**Actor secundario técnico propuesto:** Servicio de inferencia; proveedor pendiente
de prueba. La guía interna es información del sistema, no un actor externo.
**Precondiciones:** Sesión válida, rol autorizado, documentación publicada para ese rol.
**Requisito:** RF-069. **Disparador:** Pregunta sobre una pantalla o procedimiento.
**Postcondición:** Guía informada o alternativa estática; inventario y permisos sin cambios.

1. Abrir Ayuda y formular la consulta.
2. Servidor valida identidad/ámbito y selecciona únicamente guías autorizadas vigentes.
3. Si hay fuente suficiente y presupuesto, enviar al modelo la pregunta sanitizada y
   fragmentos mínimos; no enviar existencias, nombres de pacientes ni credenciales.
4. Responder en español con pasos y enlaces permitidos, marcando que es ayuda generada.
5. Usuario consulta la guía o vuelve al formulario; toda operación usa su autorización normal.

**Alternativas:** sesión revocada: denegar; rol no habilitado: ayuda estática permitida;
sin fuente: abstenerse; instrucción maliciosa: no alterar permisos/contexto; cuota/error:
guía estática. No guardar historial conversacional persistente en el primer alcance.
