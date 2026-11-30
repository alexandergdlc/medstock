# Acceso por sede — PL-006

La API valida sesiones Supabase Auth firmadas con ES256. El emisor configurado
determina las claves públicas de confianza. Tras verificar el JWT, el backend
busca el sujeto y su vínculo activo en PostgreSQL. Los permisos salen de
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
   con el emisor HTTPS del proyecto de ensayo terminado en `/auth/v1`.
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

## Evidencia y alcance

La CI prueba JWT ES256 con llaves efímeras y PostgreSQL desechable con rol
SQL de lectura. Comprueba sesión válida, sin vínculo, rol ajeno, sede ajena,
firma, emisor, audiencia, expiración y revocación de la asignación con el mismo
token. Prueba también que el rol SQL del API carece de permiso de escritura.

La prueba con un nuevo login de Supabase en las rutas de la aplicación,
el cierre de sesión del proveedor, la administración auditada de permisos y
la configuración completa de la red de custodia quedan para los siguientes
incrementos de PL-006. La [prueba remota PL-003](spikes/pl-003-worker/ensayo-remoto.md)
aporta evidencia del proveedor para el Worker de ensayo.
