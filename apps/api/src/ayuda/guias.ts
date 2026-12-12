export const rolesIa = ["solicitante", "farmacia", "almacenero", "auditor"];
export const versionGuias = "1.0.0";

type Guia = {
  id: string; titulo: string; pantalla: string; roles: string[];
  temas: string[]; pasos: string[];
};

export const guias: Guia[] = [
  {
    id: "solicitar", titulo: "Crear una solicitud interna", pantalla: "Solicitudes", roles: ["solicitante"],
    temas: ["crear solicitud","solicitud nueva","solicitar","servicio","registrar pedido"],
    pasos: ["Elige la sede y abre Solicitudes.", "Selecciona tu servicio asignado y registra cada producto con sus unidades.",
      "Envía la solicitud y conserva la referencia para consultar su seguimiento. El envío no reserva stock."],
  },
  {
    id: "seguimiento", titulo: "Consultar el seguimiento", pantalla: "Solicitudes", roles: ["solicitante"],
    temas: ["seguimiento","consultar solicitud","ver solicitud","estado de mi solicitud"],
    pasos: ["En Solicitudes, abre el formulario de seguimiento.", "Ingresa la referencia de una solicitud de tu ámbito.",
      "Revisa el estado y las cantidades por línea."],
  },
  {
    id: "saldo-parcial", titulo: "Entender el saldo parcial", pantalla: "Solicitudes", roles: ["solicitante"],
    temas: ["saldo pendiente","saldo parcial","entrega parcial","autorizadas pendientes","cuanto falta","pendiente"],
    pasos: ["Consulta la referencia en el seguimiento de Solicitudes.", "Compara el total solicitado, el autorizado y el entregado por línea.",
      "Revisa las autorizadas pendientes. Una reserva y una entrega parcial representan estados diferentes."],
  },
  {
    id: "autorizar-solicitud", titulo: "Revisar y autorizar por línea", pantalla: "Solicitudes", roles: ["farmacia"],
    temas: ["autorizar","autorizacion","rechazar linea","cantidad autorizada"],
    pasos: ["Selecciona la sede en la que tienes el rol de Farmacia y consulta la solicitud.",
      "Indica las unidades autorizadas y la ubicación de origen por línea. Documenta un rechazo cuando corresponda.",
      "Registra la decisión. Una autorización conserva el stock físico hasta el despacho."],
  },
  {
    id: "reservar", titulo: "Registrar y consultar una reserva", pantalla: "Solicitudes", roles: ["farmacia"],
    temas: ["reservar","reserva","caduca la reserva","stock comprometido","liberar reserva"],
    pasos: ["Abre Reservas de la solicitud autorizada.", "Indica las unidades pendientes que vas a reservar y revisa el vencimiento de la reserva.",
      "Para un despacho con reserva, selecciona la reserva vigente. El sistema vuelve a comprobar la elegibilidad de los lotes."],
  },
  {
    id: "despachar-fefo", titulo: "Despachar por FEFO", pantalla: "Solicitudes", roles: ["farmacia"],
    temas: ["fefo","despacho","despachar","confirmar salida"],
    pasos: ["Desde una solicitud autorizada, prepara el despacho y revisa la propuesta de lotes.",
      "Si se requiere una entrega parcial, registra la conformidad antes de confirmar.", "Confirma por la vía normal de la pantalla y conserva la constancia."],
  },
  {
    id: "recepcion-lote", titulo: "Registrar una recepción por lote", pantalla: "Inventario", roles: ["almacenero","farmacia"],
    temas: ["registrar recepcion","recepcion por lote","presentacion","procedencia","rotulo","mes ano","vencimiento"],
    pasos: ["En Inventario, abre Recepción y registra ubicación, procedencia y documento.",
      "Selecciona producto y presentación. Copia el lote y el vencimiento tal como se declararon.",
      "Para mes/año, conserva MM/AAAA. La elegibilidad depende de una interpretación autorizada. Revisa condición y cantidad antes de confirmar."],
  },
  {
    id: "expedir-traslado", titulo: "Expedir un traslado autorizado", pantalla: "Traslados", roles: ["almacenero","farmacia"],
    temas: ["expedir","expedicion","enviar traslado","traslado de origen"],
    pasos: ["Selecciona la sede de origen y consulta la referencia en Traslados.", "Comprueba que el documento figure autorizado y revisa sus líneas.",
      "Usa Expedir total autorizado. El sistema recalcula FEFO y registra el tránsito por lote."],
  },
  {
    id: "recibir-traslado", titulo: "Recibir por lote y consultar el tránsito", pantalla: "Traslados", roles: ["almacenero","farmacia"],
    temas: ["recibir traslado","transito","recepcion parcial","danadas","recibir por lote","faltante"],
    pasos: ["Selecciona la sede de destino y consulta la referencia.", "Indica cantidades aceptadas y dañadas por lote. Agrega la observación de daños.",
      "Revisa el saldo en tránsito tras confirmar. Las unidades pendientes permanecen en tránsito y las dañadas ingresan en cuarentena."],
  },
  {
    id: "verificar-auditoria", titulo: "Consultar eventos y comprobar su integridad", pantalla: "Controles de inventario", roles: ["auditor"],
    temas: ["auditoria","huella","integridad","secuencia","truncado","evento"],
    pasos: ["En Auditoría de controles, elige la sede y los filtros de actor, documento, lote o periodo.",
      "Si tienes un cierre conservado de forma independiente, indica su secuencia y huella.",
      "Revisa el resultado y la primera anomalía, si existe. Sin referencia independiente, el resultado se limita a la consistencia interna."],
  },
  {
    id: "exportar-csv", titulo: "Exportar el corte consultado a CSV", pantalla: "Alertas y planeamiento", roles: ["auditor","responsable_sede","responsable_farmaceutico"],
    temas: ["exportar","csv","mismo corte","descargar reporte"],
    pasos: ["En Alertas y planeamiento, elige el producto y las sedes autorizadas.", "Consulta el reporte y revisa el corte y los filtros.",
      "Usa Exportar mismo corte a CSV. Verifica el producto, las sedes y el corte en el encabezado del archivo."],
  },
  {
    id: "conciliar", titulo: "Conciliar existencias y tránsito", pantalla: "Alertas y planeamiento", roles: ["auditor","responsable_sede","responsable_farmaceutico"],
    temas: ["conciliar","conciliacion","existencias y transito","total del ambito"],
    pasos: ["Consulta un producto y el ámbito autorizado en Alertas y planeamiento.", "Revisa físico, tránsito y total del ámbito en Conciliación.",
      "Al seleccionar origen y destino, el tránsito de cada lote del traslado se cuenta una sola vez."],
  },
  {
    id: "controles", titulo: "Consultar controles de lote", pantalla: "Controles de inventario",
    roles: ["responsable_sede","responsable_farmaceutico","almacenero","farmacia","auditor"],
    temas: ["controles","consultar bloqueo"],
    pasos: ["Consulta el producto y el lote en la sede seleccionada.", "Revisa el historial de controles y las constancias de las operaciones del lote.",
      "Usa las acciones disponibles según el rol de tu sesión."],
  },
  {
    id: "catalogo", titulo: "Registrar un producto en el catálogo", pantalla: "Inventario", roles: ["gestor_catalogo"],
    temas: [],
    pasos: ["Elige la sede con tu asignación de Gestor de catálogo y abre Inventario.", "En Catálogo, abre el formulario de producto.",
      "Completa la ficha y la presentación y revisa los datos antes de registrar."],
  },
  {
    id: "redistribucion", titulo: "Revisar una propuesta de redistribución", pantalla: "Alertas y planeamiento", roles: ["responsable_sede"],
    temas: [],
    pasos: ["Consulta el producto y revisa las alertas de las sedes en tu ámbito.", "Abre Redistribución y revisa origen, destino, cantidad y motivo.",
      "Si aceptas la propuesta, sigue el traslado creado. La aceptación conserva el saldo físico."],
  },
  {
    id: "vencimiento", titulo: "Interpretar el vencimiento de un lote", pantalla: "Alertas y planeamiento", roles: ["responsable_farmaceutico"],
    temas: [],
    pasos: ["En Alertas y planeamiento, revisa la versión vigente de la política de vencimiento de tu sede.",
      "Consulta el producto y el lote y verifica el rótulo original.", "Confirma la interpretación cuando corresponda. Conserva el rótulo para la trazabilidad."],
  },
  {
    id: "acceso", titulo: "Elegir una sede y un contexto de ayuda", pantalla: "Mi acceso", roles: [],
    temas: ["elegir sede","mi acceso","cambiar contexto","mis roles"],
    pasos: ["Revisa tus asignaciones en Mi acceso.", "Selecciona la sede en la que necesitas trabajar.",
      "En Ayuda, elige uno de los roles asignados a esa sede y consulta sus guías."],
  },
];

export function guiasPorRol(rol: string) {
  return guias.filter(g => !g.roles.length || g.roles.includes(rol));
}

export function guiaPublica(guia: Guia) {
  return { id: guia.id, titulo: guia.titulo, pantalla: guia.pantalla, pasos: guia.pasos,
    version: versionGuias, enlace: "#guia-" + guia.id };
}
