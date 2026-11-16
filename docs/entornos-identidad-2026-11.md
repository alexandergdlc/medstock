# Identidad, usuarios de ensayo y entornos — propuesta de implementación

Corte: 2026-11-15. Recoge la actualización de Alexander, no una configuración existente.
React/TypeScript y Workers siguen propuestos; PostgreSQL/Supabase y Supabase Auth con
Google son preferidos para evaluar, no decisiones implementadas. Ver [ADR-001](adr/0001-orientacion-stack-y-entornos.md).

## Matriz real de roles

[04 — Actores y permisos](../specs/analisis/02-negocio/04-interesados-actores-y-permisos.md)
contiene ocho perfiles en su matriz: Administrador, Gestor de catálogo, Responsable
de sede, Almacenero, Solicitante, Farmacia, Responsable farmacéutico y Auditor.
Receptor de destino es una responsabilidad textual que se vinculará a un permiso de
recepción y ámbito destino; el rol técnico definitivo se decide en LLD. Mantener
separación de funciones aunque una persona acumule perfiles. El asistente de IA solo
contempla cuatro de ellos en su primera versión; eso no reduce el RBAC completo.

## Autenticación y autorización que debe satisfacer el diseño

- Google valida identidad mediante proveedor: no acredita empleo, rol ni ámbito.
  Permitir operar únicamente si existe vínculo interno activo con trabajador y
  permisos/sedes. Un registro OAuth sin vínculo no obtiene acceso al inventario.
- No desarrollar contraseñas propias. Si el proveedor permite crear identidad sin
  acceso, bloquearla en backend; evaluar también control de altas/admisión. No usar
  solo coincidencia de dominio Gmail como autorización.
- Backend valida firma, emisor, audiencia, caducidad y sesión según contrato del
  proveedor; cada operación verifica vínculo activo y permisos/ámbito actuales.
  Token firmado puede tener claims antiguos: la revocación debe cumplir RNF-002,
  no esperar pasivamente a que expire. Definir consulta/caché invalidable de permisos.
- No tomar roles de user_metadata editable ni del selector de frontend. Las claves
  secret/service_role jamás llegan al navegador; un backend con privilegios elevados
  no elimina la obligación de comprobar actor/sede y limitar SQL.
- Si se usa Supabase Data API, controlar toda vía de acceso: esquemas expuestos con
  RLS, permisos mínimos y funciones revisadas. Una llamada directa fuera de Workers
  no debe saltarse invariantes/roles. Evitar mutaciones de stock directas desde UI.
- MFA para perfiles/acciones sensibles se evalúa en ADR: administración de privilegios,
  ajustes/bajas y liberaciones. Candidato TOTP con comprobación de nivel de sesión
  en servidor; no basta ocultar botón. Su adopción queda por decidir el 17, no se
  presenta como requisito de producto ya aprobado ni se añade SMS de pago.

## Usuarios y pruebas

Sembrar usuarios ficticios con identificadores estables y asignaciones en tres sedes,
con actor solicitante, autorizador y receptor distintos cuando el flujo lo requiera.
Identidades Auth de ensayo deben existir en el proveedor de DEV/QA, creadas mediante
herramientas autorizadas; una fila en la tabla trabajadores no fabrica una sesión.
No crear decenas de Gmail. Para prueba OAuth humana bastan cuentas existentes
consentidas; luego mapearlas a roles autorizados de ensayo. Para integración/carga,
cuentas sintéticas del proveedor con sesiones reales, sin automatizar el login Google
1500–2000 veces. Medir flujo OAuth por separado; no saturar un proveedor de identidad.

Selector de perfiles solo DEV aislado con datos locales: no debe incluirse ni
activarse por parámetro en builds QA/STAGING/DEMO/PROD, ni admitir tokens ficticios
contra backend remoto. El mecanismo debe ser inaccesible también por peticiones
manuales. QA/E2E prueba sesiones reales, usuario no autorizado, rol ajeno, sede ajena,
revocación, expiración y la vía directa de API. Selector DEV no demuestra seguridad.

Cada semilla tiene idempotencia/reset, etiquetas de entorno y precondición que impide
limpiar PROD. No subir contraseñas, tokens, datos de Google o pacientes a GitHub.

## Entornos lógicos y aislamiento físico candidato

Son destinos de ejecución, no carpetas de análisis. El análisis y los diagramas
se versionan; no requieren un servidor «ANÁLISIS».

| Entorno | Propósito | Aislamiento y candidato económico | Identidad y datos | Promoción |
|---|---|---|---|---|
| DEV | Desarrollo de cada incremento | Local, servicios y base local | Ficticios; selector local permitido | PR hacia QA |
| QA | Pruebas automatizadas/integración | Contenedores/base efímeros en CI o local independiente de DEV | Identidad de ensayo y seed controlada | Suite aprobada |
| STAGING | Validar despliegue parecido a PROD | Worker/frontend y proyecto BD no productivos | OAuth de prueba, fixtures sintéticos | Aceptación de versión candidata |
| DEMO | Sustentación estable | Puede reutilizar STAGING con ventana reservada y sin resets/carga simultáneos | Dataset sintético preparado, sin usuarios productivos | Release congelada |
| PROD | Destino operativo | Worker/frontend y BD/credenciales separados de STAGING | En entrega académica solo datos sintéticos y acceso restringido | Aprobación, migración y smoke |
| Sandbox | Spikes desechables | Local/efímero con recursos propios; no BD productiva | Solo fixtures | Eliminar al terminar |

Compartir hardware no equivale a compartir base. DEV/QA no usan el mismo volumen ni
credenciales; reinicializar QA no borra DEV. Si DEMO reutiliza STAGING, se documenta
que no hay aislamiento físico entre esos dos: no afirmar seis infraestructuras
separadas. No probar carga durante demo. Si se necesitan uso simultáneo/reset,
separar físicamente o crear snapshots/datasets independientes antes.

La documentación Supabase consultada indica dos proyectos Free activos y ofrece un
flujo local/CI más staging/producción. No asumir seis proyectos gratuitos ni branching
de pago. Candidato: DEV/QA/sandbox local/efímero, dos proyectos remotos staging/prod,
DEMO reutiliza staging. No se inspeccionó cuántos proyectos tiene Alexander ni si
hay cuota disponible; no borrar/suspender otras apps para conseguirla. Si no cabe,
revisar presupuesto o asignación sin degradar aislamiento. R2 se incorpora solo si
los documentos/evidencias necesitan objetos; no se habilita por costumbre.

## Inventario de configuración que deberá existir

Por entorno registrar (sin valores secretos): URL frontend/API, destino BD e identidad,
callbacks OAuth permitidos, origen CORS exacto, nombres de bindings/buckets, secreto
CI por destino, versión desplegada, dataset, política de reset y responsable. Namespaces
propios para caché/cola; token de un emisor QA no debe aceptarse en PROD. Si se usa
la misma aplicación OAuth, registrar callbacks de cada entorno; no comodines abiertos.
PROD no guarda secretos de QA ni UI de diagnóstico. El diseño de IAM/roles y el
bootstrap de admin debe documentarse sin una cuenta maestra en el código.

## Evidencias mínimas

E-05/06: cuenta real de ensayo, denegación/revocación y no bypass por selector.
E-12: build único promovido por ambientes, configuración separada y reversión.
E-14: migraciones y seeds reproducibles sin secretos. Capturar configuración
redactada/huellas de versión, nunca credenciales. PROD académico no acredita uso real
en clínica; la habilitación sanitaria/productiva requiere pendientes externos.

## Fuentes verificadas el 15 de noviembre de 2026

- [Google Sign-In](https://supabase.com/docs/guides/auth/social-login/auth-google).
- [Entornos](https://supabase.com/docs/guides/deployment/managing-environments).
- [Cuotas de proyectos](https://supabase.com/docs/guides/platform/billing-faq).
- [MFA de aplicación](https://supabase.com/docs/guides/auth/auth-mfa).
- [RLS y límites de metadata](https://supabase.com/docs/guides/database/postgres/row-level-security).

El changelog se consultó como índice; no se implementa SDK/CLI ni se elige versión
en esta tarea. Revalidar cambios incompatibles y documentación al escribir código.
