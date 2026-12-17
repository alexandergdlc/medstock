# Acceso por sede — PL-006

La API valida sesiones Supabase Auth firmadas con ES256. El emisor configurado
determina las claves públicas de confianza. Tras verificar el JWT, el backend
confirma con Supabase que la sesión sigue activa y busca el sujeto y su vínculo
activo en PostgreSQL. Los permisos salen de
`medstock.asignaciones_sede` y se consultan en cada petición.

| Ruta | Respuesta con acceso |
|---|---|
| `GET /api/sesion` | Identificador del trabajador y sus asignaciones activas en sedes activas. |
| `GET /api/sedes/{sedeId}/ubicaciones` | Ubicaciones activas en una sede asignada. Permite Administrador, Responsable de sede, Almacenero, Farmacia, Responsable farmacéutico y Auditor en ese ámbito. |

Una sesión ausente, inválida o expirada recibe `401`. Una sesión válida sin
vínculo activo, sin rol permitido o fuera de su sede recibe `403` para la
operación protegida. Una dependencia sin configurar o no disponible produce
`503`. La respuesta usa `Cache-Control: no-store`. Los perfiles de esta ruta
se basan en la [matriz de actores](../specs/analisis/02-negocio/04-interesados-actores-y-permisos.md).

## Configurar el Worker para ensayo

1. Aplica [las migraciones](desarrollo-local.md#postgresql-local). Prepara una
   identidad en el proveedor de ensayo y vincula su emisor y su UUID `sub`
   en `medstock.identidades` a un trabajador de ensayo. Registra el rol y su
   sede en `medstock.asignaciones_sede` desde la cuenta administradora de la
   base. Una identidad válida gana acceso únicamente mediante ese vínculo.
2. Crea un rol PostgreSQL de inicio de sesión dedicado. Asigna su contraseña
   de forma interactiva. Aplica `db/roles/lectura-api.sql` como administrador
   con `-v rol_api=NOMBRE_DEL_ROL`. Usa ese usuario para el binding
   `HYPERDRIVE`. Conserva `medstock` como esquema privado.
3. Para comprobar en local, copia `apps/api/wrangler.jsonc` a
   `apps/api/wrangler.local.jsonc`. Agrega `MEDSTOCK_AUTH_ISSUER` a `vars`
   con el emisor HTTPS del proyecto de ensayo terminado en `/auth/v1` y
   `MEDSTOCK_AUTH_PUBLIC_KEY` con la clave publicable de ese mismo proyecto.
   Agrega un binding Hyperdrive `HYPERDRIVE` con conexión local según la
   documentación de Cloudflare. Guarda la cadena de conexión en configuración
   local ignorada por Git. Ejecuta
   `npm exec -w @medstock/api -- wrangler dev --config wrangler.local.jsonc`.
4. Si se configura un entorno remoto, usa su propio emisor y Hyperdrive con
   caché de consultas desactivada para que la revocación se refleje en la
   siguiente petición. Presenta el token de acceso del proveedor como
   `Authorization: Bearer …` y conserva los secretos fuera de evidencias.

[JWT y JWKS de Supabase](https://supabase.com/docs/guides/auth/jwts) ·
[Hyperdrive local](https://developers.cloudflare.com/hyperdrive/configuration/local-development/) ·
[Caché de Hyperdrive](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/)

## Iniciar y cerrar sesión desde la web

Copia `apps/web/.env.example` como `apps/web/.env.local` y completa la URL
HTTPS del proyecto Supabase y su clave publicable `sb_publishable_…`. Usa
los valores del mismo entorno que el Worker. Las variables `VITE_` forman
parte del código que recibe el navegador. Usa únicamente una clave
publicable en ese archivo. Carga la configuración antes de compilar la web
para el entorno que vas a probar.

Sigue la [configuración de la cuenta de ensayo](acceso-por-correo-y-publicacion.md) y abre la web
en `http://127.0.0.1:5173`. Inicia sesión con el correo y la contraseña. **Mi acceso**
muestra las asignaciones que devolvió MedStock. Al pulsar **Cerrar sesión**,
la aplicación vuelve a la pantalla de acceso.

La sesión permanece en memoria. Durante el retorno de Google la pestaña
conserva temporalmente los datos de verificación de PKCE. Al recargar la
aplicación después de entrar, se requiere iniciar sesión otra vez.


El Worker confirma el estado de la sesión mediante `/auth/v1/user`
después de la validación criptográfica. Si el proveedor informa que la
sesión terminó, el mismo JWT recibe `401`. Si el proveedor falla, la API
responde `503` y no consulta datos protegidos. El fallo del cierre remoto
se informa en la pantalla.

[Sesiones de Supabase](https://supabase.com/docs/guides/auth/sessions) ·
[Validación de la sesión con el proveedor](https://supabase.com/docs/guides/auth/server-side/advanced-guide)

## Evidencia y alcance

La CI prueba JWT ES256 con llaves efímeras y PostgreSQL desechable con rol
SQL de lectura. Comprueba sesión válida, sin vínculo, rol ajeno, sede ajena,
firma, emisor, audiencia, expiración y revocación de la asignación con el mismo
token. Prueba también que el rol SQL del API carece de permiso de escritura.

La prueba de cierre simula al proveedor para comprobar que un JWT aún vigente
se rechaza después de cerrar su sesión. Queda pendiente repetir el recorrido
contra un proyecto Supabase de ensayo con el proveedor Google habilitado. La administración auditada de permisos y
la configuración completa de la red de custodia se implementarán en PL-006. La [prueba remota PL-003](spikes/pl-003-worker/ensayo-remoto.md)
aporta evidencia del proveedor para el Worker de ensayo.

La [guía de capacidad y continuidad](ensayo-capacidad-y-continuidad.md) vincula esta
prueba con la verificación de fallo controlado y el perfil de carga de PL-017.
