# PL-004 — Recorrido de validación del despacho

La primera parte reproduce evidencia existente de PL-003 en un entorno de
ensayo. La matriz describe la aceptación de la aplicación cuando se implemente
el [contrato HTTP](../../docs/diseno/circuito-solicitud-despacho.md).

## Ejecutar el ensayo existente

Usar PostgreSQL local desechable, `psql`, Node.js y workerd. Preparar la base
`medstock_pl003` y las variables siguiendo la [guía del ensayo](../../docs/spikes/pl-003-worker/README.md).
Desde la raíz del repositorio:

```powershell
Set-Location docs/spikes/pl-003-worker
npm ci --ignore-scripts
python probar.py --jwt
```

Debe terminar con `PL-003 HTTP: comprobaciones superadas.` El
[registro remoto](../../docs/spikes/pl-003-worker/ensayo-remoto.md#resultados-remotos-30-nov-2026)
permite revisar los resultados ya observados. Una nueva prueba de escritura
remota requiere una semilla limpia y un entorno de ensayo autorizado.

## Recorrido de aceptación de la aplicación

1. Un solicitante de la sede envía una solicitud. Puede localizarla mediante
   su seguimiento y ver las cantidades por línea.
2. Farmacia registra la autorización y el origen. Envía la consulta de
   propuesta FEFO y revisa lotes, cantidades y saldo pendiente.
3. Si confirma un parcial, registra la aceptación para esa propuesta y las
   cantidades exactas. Al confirmar, la pantalla muestra una constancia
   con las unidades entregadas y el remanente autorizado.
4. Si el envío pierde su respuesta, la pantalla conserva la clave de esa
   operación y consulta el resultado. Una nueva decisión sobre cantidades
   utiliza una clave nueva.
5. Un auditor autorizado verifica documento, movimiento por lote y evento de
   auditoría. Una cuenta de otra sede recibe la denegación que corresponda.

| Caso | Trazabilidad | Evidencia o criterio de salida |
|---|---|---|
| Envío y autorización | HU-002, CU-007, CU-019, CA-013, CA-066 | 100 solicitadas, 80 autorizadas y 20 por decidir. Enviar y autorizar conservan el saldo físico. Pendiente en la aplicación. |
| Propuesta y consumo FEFO | CU-008, CA-015, RN-008 a RN-011 | Empate por recepción e ID. Un lote que vence hoy o se bloquea deja de ser elegible. Verificar límites de fecha y propuesta que queda obsoleta en la aplicación. |
| Contención y rollback | CU-008, CA-016, AM-02 | Remoto: una confirmación, un rechazo por stock y conciliación. El rollback inducido pasó localmente. Repetir ambos casos contra la API de aplicación. |
| Parcial con consentimiento | CU-008, CA-017, CA-041 | De 20 autorizadas, 12 entregadas solo tras aceptación y 8 pendientes. Verificar también rechazo sin aceptación y tras cambio de cantidades. Pendiente en la aplicación. |
| Recuperación y constancia | CU-008, CA-018, CA-019 | Remoto: la misma clave recuperó la constancia y cambiar cantidades devolvió conflicto. En la aplicación, recuperar también después de perder la respuesta. |
| Permisos y auditoría | HU-003, CU-015, AM-01, CA-032 | El ensayo remoto comprobó sede y revocación. En la aplicación, verificar la consulta de auditoría y los permisos de escritura del rol Auditor. |

La aceptación del recorrido requiere pruebas unitarias de las reglas puras,
integración HTTP con transacciones reales y un recorrido en navegador con
roles sintéticos. La prueba de carga se gestiona por separado de la aceptación
funcional. Los comandos de la aplicación se agregarán con sus tareas de
implementación.
