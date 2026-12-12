# MedStock · Manual de operación

## Acceso y sede de trabajo

Abre la [vista de ensayo](https://medstock-app-ensayo.alexander-gomez-27.workers.dev/)
e inicia sesión con el correo y la contraseña de tu cuenta asignada. En **Mi
acceso**, comprueba el perfil y selecciona **Sede de trabajo**. Cada operación
se valida con las asignaciones vigentes a esa sede. Usa **Cerrar sesión** al
terminar. La recarga completa requiere volver a iniciar sesión.
[Acceso por correo](../acceso-por-correo-y-publicacion.md).

| Rol de la prueba | Tareas habituales |
|---|---|
| Gestor de catálogo | Mantener las fichas y presentaciones autorizadas. |
| Almacenero o Farmacia | Registrar recepción y consultar existencias dentro de su sede. |
| Solicitante | Crear una solicitud para su servicio, conservar la referencia y consultar su seguimiento. |
| Farmacia | Autorizar por línea, revisar FEFO, gestionar reservas y confirmar despachos. |
| Responsables y Auditor | Actuar o consultar según su asignación. Algunos ajustes, bajas y controles requieren aprobación de otra persona. |

Las acciones visibles dependen del perfil. La referencia normativa de
permisos es la [matriz de actores del proyecto](../../specs/analisis/02-negocio/04-interesados-actores-y-permisos.md).

## Recorrido base del informe

Ejecuta este recorrido en ensayo con datos sintéticos y dos cuentas. Mantén
una sesión de Solicitante y otra de Farmacia. Conserva las referencias de los
documentos para comprobar el resultado en **Seguimiento** y **Existencias**.

1. En **Inventario → Recepción**, la cuenta operadora elige la ubicación,
   identifica el documento y la procedencia, y registra producto, presentación,
   cantidad, lote, vencimiento y condición. Antes de confirmar, verifica el
   factor de la presentación. Una caja de 10 equivale a 10 unidades base.
2. En **Solicitudes → Nueva solicitud**, el Solicitante elige su servicio y
   solicita 8 unidades. Guarda la referencia de la solicitud.
3. Farmacia busca esa referencia en **Seguimiento**, elige la ubicación de
   origen y guarda la autorización de 8 unidades.
4. En **Despacho FEFO**, Farmacia evalúa entregar 5 unidades y revisa los
   lotes propuestos. Si el despacho es parcial, registra la conformidad y su
   referencia antes de confirmar. Guarda la constancia.
5. En **Existencias**, comprueba el saldo del lote y su condición. En
   **Seguimiento**, compara las cantidades solicitadas, autorizadas,
   entregadas y autorizadas pendientes. Con 10 unidades iniciales y una
   entrega de 5, quedan 5 en el lote y 3 autorizadas pendientes.

En **Existencias**, revisa el saldo físico, elegible, comprometido y libre.
Una reserva compromete unidades y un despacho confirmado descuenta físico.
Si una petición de despacho se interrumpe, usa **Recuperar constancia**
con la clave de operación antes de iniciar otro movimiento. Conserva la
referencia original para cualquier revisión. [Recepción](../pl007-catalogo-recepcion.md) ·
[Solicitudes](../pl008-solicitudes.md) · [FEFO y recuperación](../pl009-despacho-fefo.md) · [Reservas](../pl010-reservas.md).

## Otros recorridos

| Pantalla | Comprobación útil |
|---|---|
| Traslados | Al expedir se registra tránsito. En destino se distingue lo aceptado, lo dañado y el lote que sigue en tránsito. Los faltantes siguen su circuito de aprobación. [Traslados](../pl011-traslados.md) |
| Devoluciones | Registra por línea y revisa qué unidades están en evaluación, fueron liberadas o siguen en cuarentena. [Devoluciones](../pl012-devoluciones.md) |
| Controles de inventario | Consulta la condición del lote y las constancias. Para ajustes y bajas, comprueba propuesta, decisión y ejecución. [Controles y auditoría](../pl013-controles.md) |
| Alertas y planeamiento | Revisa el corte antes de exportar a CSV. La redistribución aceptada genera un traslado, cuyo circuito determina cuándo cambia el stock. [Planeamiento](../pl014-planeamiento.md) |
| Ayuda | Selecciona un rol autorizado, consulta un procedimiento y abre su guía citada. La vista de ensayo puede ofrecer la guía estática según su configuración. [Ayuda por rol](../pl015-ayuda.md) |

Para una sesión vencida, vuelve a iniciar sesión. Para una sede o acción
denegada, confirma tus asignaciones en **Mi acceso** con la persona
administradora del entorno. Si el sistema no responde después de confirmar,
conserva la referencia y comprueba la constancia antes de repetir una escritura.
