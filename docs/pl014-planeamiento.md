# PL-014 · Alertas, vencimientos, reportes y redistribución

Se implementan [RF-012, RF-034, RF-035 y RF-037](../specs/analisis/03-requisitos/08-requisitos-funcionales.md),
[RF-051 a RF-053](../specs/analisis/03-requisitos/08-requisitos-funcionales.md#rf-051--capturar-precisión-del-vencimiento)
y [RF-067 y RF-068](../specs/analisis/03-requisitos/08-requisitos-funcionales.md#rf-067--analizar-cobertura-y-riesgo-de-merma).
Los parámetros iniciales de ensayo provienen de
[DP-09](../specs/analisis/08-gestion/26-decisiones-y-cierre-de-negocio.md).

- **Alertas y cobertura.** Las alertas se calculan al consultar el reporte.
  Se aplican umbrales de 90, 60 y 30 días, incluidos los límites exactos, y
  un mínimo solo si está configurado. El cálculo de cobertura divide el
  libre elegible por el promedio diario de salidas finales de los últimos
  30 días completos de la sede. La primera observación de inventario debe
  preceder el inicio de la ventana y las salidas deben ser mayores que cero.
  Los límites iniciales son menos de 7 y más de 60 días. La demanda
  solicitada y pendiente se presenta por sede porque la solicitud aún puede
  carecer de ubicación de origen.
- **Fecha operativa.** Recepción conserva fecha exacta o rótulo mes/año.
  Un rótulo sin interpretación queda fuera de la disponibilidad. El Responsable
  farmacéutico registra la política por sede y producto con evidencia y
  confirma por lote una interpretación con la versión vigente. Cambiar solo
  los umbrales conserva la interpretación anterior. Cambiar la regla exige
  una nueva revisión antes de reutilizar el lote. La constancia de despacho
  conserva la fecha usada al confirmar.
- **Reporte y exportación.** El reporte calcula un corte transaccional por
  producto para las sedes autorizadas elegidas y, opcionalmente, una ubicación.
  El tránsito se cuenta una vez aunque se seleccionen ambas sedes. El CSV
  exporta el mismo resultado en memoria, conserva alcance y corte, y neutraliza
  los prefijos de fórmula. El detalle de movimientos muestra hasta los 500
  más recientes del periodo. La cobertura usa todo el periodo.
- **Redistribución.** La persona responsable de ambas sedes declara capacidad,
  conservación, tiempo de transporte y fundamento. Se comparan cantidad libre,
  lote FEFO elegible, fechas de origen y destino, y demanda pendiente. Aceptar
  crea una solicitud de traslado por el lote propuesto, sin reservar ni mover
  unidades. Autorizar y expedir siguen el flujo de traslados. Para modificar
  cantidades se descarta la propuesta original y se registra una nueva.

La pantalla está en **Mi acceso → Alertas y planeamiento**. Antes de publicar,
aplicar la migración 011 y [los permisos del Worker](../db/roles/planeamiento-api.sql).
