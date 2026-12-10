# Acceso por correo y publicación de ensayo

MedStock permite iniciar sesión con una cuenta de trabajo creada por un administrador en Supabase Auth. El recorrido cubre [RF-001 y CA-001](../specs/analisis/03-requisitos/08-requisitos-funcionales.md#rf-001--acceder-y-cerrar-sesión) y reutiliza el [control de permisos por sede](acceso-por-sede.md). Correo y contraseña están disponibles para ensayos dentro de las cuotas de [Supabase Free](https://supabase.com/pricing).

## Preparar una cuenta de ensayo

1. En **Authentication → Sign In / Providers**, mantén habilitado **Email**. Para un entorno con cuentas administradas, desactiva **Allow new users to sign up**. Comprueba también que la clave de firma activa sea ES256 para el Worker de MedStock.
2. En **Authentication → Users → Add user → Create new user**, crea una cuenta de ensayo con un correo controlado y contraseña única. Confirma el correo desde la administración para esa cuenta. El recorrido usa una cuenta confirmada y evita depender de invitaciones, recuperación de contraseña o correo saliente. [Autenticación por contraseña](https://supabase.com/docs/guides/auth/passwords) · [Creación administrativa de usuarios](https://supabase.com/docs/reference/javascript/auth-admin-createuser)
3. Prepara el Worker y la base de ensayo de acuerdo con [acceso por sede](acceso-por-sede.md). Aplica las migraciones y la semilla en `medstock_dev` o `medstock_qa` cuando uses PostgreSQL local. Usa el **User UID** y el emisor `https://<ref>.supabase.co/auth/v1` para vincular la cuenta a un trabajador de prueba. Asigna solo `farmacia` en `sede-01`.
4. En la web, prueba contraseña incorrecta, acceso válido, ubicaciones de `sede-01` (`200`), denegación en `sede-02` (`403`) y cierre. Comprueba `401` sin sesión y registra por separado el resultado de una petición con el JWT anterior aún vigente tras el cierre. Evita incluir credenciales o tokens en la evidencia.

Si un entorno ya dispone de un cliente OAuth aprobado, `VITE_MEDSTOCK_GOOGLE=true` muestra también el botón de Google. Para ese botón se aplica la [guía OAuth](acceso-google.md) y el callback exacto del origen donde se publica la aplicación.

### Resultado del ensayo con cuenta real

La rama del PR #29 se probó con un Worker local en Wrangler 4.169.1, Hyperdrive en modo local y Supabase Auth y PostgreSQL remotos en `medstock-ensayo`. La base contenía las migraciones 001 y 002 y las tres sedes sintéticas. La cuenta de ensayo tenía el rol `farmacia` exclusivamente en `sede-01`.

| Comprobación | HTTP observado |
| --- | --- |
| Inicio con correo y contraseña en Supabase Auth | `200` |
| Consulta de ubicaciones de `sede-01` | `200` |
| Consulta de ubicaciones de `sede-02` con la misma sesión | `403` |
| Cierre de la sesión en Supabase | `204` |
| Repetición de la consulta a `sede-01` con el token anterior | `401` |

El ensayo usó el certificado CA descargado de **Database → Settings → SSL configuration**, con `sslmode=verify-full` y el parámetro `sslrootcert` apuntando al certificado local. El Worker pasa los campos del binding por separado al controlador para preservar los caracteres de la contraseña. Esta corrida verifica el recorrido funcional desde el Worker local. La publicación remota y la capacidad bajo carga se verifican en ensayos propios. [SSL en Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement)

## GitHub Actions y Cloudflare Workers Builds

GitHub Actions valida los PR y `main`. La CI compila también la configuración de ensayo mediante `--dry-run`. **Workers Builds** observa `main` y publica la web y `/api` con el mismo origen en un Worker separado, `medstock-app-ensayo`. El flujo `Publicar Worker de ensayo PL-003` corresponde al spike histórico. [Configuración oficial de Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Enrutamiento de aplicaciones SPA](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)

1. Prepara la base PostgreSQL de ensayo, un usuario de lectura para el API y un binding **Hyperdrive** que use ese usuario. Desactiva el caché de consultas de ese binding para que los cambios de permisos se reflejen en la siguiente petición. Aplica las migraciones antes de publicar. [Configuración de acceso por sede](acceso-por-sede.md) · [Caché de Hyperdrive](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/)
2. En GitHub, protege `main` y exige los checks de **CI MedStock** antes de integrar, si el plan y la visibilidad del repositorio lo permiten. Workers Builds se activa al recibir el commit en `main` y puede ejecutarse en paralelo con la CI de ese *push*. Si no puedes exigir los checks, revisa la CI de cada PR y mantén la integración manual como paso previo a la publicación. [Checks obligatorios en GitHub](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
3. Tras integrar el PR que contiene esta configuración, conecta el Worker `medstock-app-ensayo` al repositorio `alexandergdlc/medstock` desde **Workers & Pages → Settings → Builds**. Usa `main` como rama de publicación y la raíz del repositorio como directorio. Desactiva las compilaciones de ramas ajenas a `main` para este entorno. Usa Node.js 24 y los comandos siguientes. [Parámetros de Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

   | Campo | Valor |
   | --- | --- |
   | Comando de compilación | `npm run check && npm run build:ensayo` |
   | Comando de publicación | `npm exec -w @medstock/api -- wrangler deploy --config .wrangler/ensayo.json` |
   | `VITE_SUPABASE_URL` | Origen HTTPS del proyecto de ensayo |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Clave `sb_publishable_…` de ese proyecto |
   | `MEDSTOCK_APP_HYPERDRIVE_ID` | ID del binding dedicado de ensayo |
   | `VITE_MEDSTOCK_GOOGLE` | `false` para el ensayo por correo |

4. En el primer despliegue, abre la URL `workers.dev` del Worker y comprueba `/api/health`, luego repite el recorrido de la cuenta de ensayo. Registra el commit, la versión desplegada y los estados HTTP. El empaquetado de CI verifica el artefacto. La ejecución remota comprueba además el binding real, las claves y el comportamiento del proveedor.

### Evidencia del despliegue de ensayo · 8 de diciembre de 2026

Workers Builds publicó `medstock-app-ensayo` desde `alexandergdlc/medstock`, rama `main`, cuya revisión al desplegar era `418404b`. El build `70a90fa9` terminó correctamente a las 20:53:34 de Lima. Cloudflare confirmó la versión activa `faca1c64-d198-4371-8cf2-31e95d5df082` y el binding `HYPERDRIVE` de `medstock-app-ensayo` con caché de consultas desactivada y TLS `verify-full`. La web y `/api/health` respondieron `200`. [Build en Cloudflare](https://dash.cloudflare.com/9842b1319791be7c5155fe1b01bb6d83/workers/services/view/medstock-app-ensayo/production/builds/70a90fa9-9a70-48f0-af93-0e35a71fbca4) · [Revisión de `main`](https://github.com/alexandergdlc/medstock/commit/418404b1b787c18c16d39dbb73a7c5a5df28913b) · [Worker de ensayo](https://medstock-app-ensayo.alexander-gomez-27.workers.dev/)

Se ejecutó el recorrido con una cuenta confirmada y el rol `farmacia` únicamente en `sede-01`, sobre sedes sintéticas. Los eventos del Worker corroboran las tres peticiones protegidas. El inicio y el cierre, enviados directamente a Supabase Auth, se registraron a partir de la salida del operador.

| Comprobación | HTTP | Fuente |
| --- | --- | --- |
| Inicio con correo y contraseña | `200` | Salida del ensayo |
| Ubicaciones de `sede-01` con la sesión vigente | `200` | Worker, 20:56:16 Lima |
| Ubicaciones de `sede-02` con la misma sesión | `403` | Worker, 20:56:17 Lima |
| Cierre de esa sesión | `204` | Salida del ensayo |
| Ubicaciones de `sede-01` reutilizando el token anterior | `401` | Worker, 20:56:18 Lima |

La corrida verifica el acceso por sede y el rechazo del token después del cierre. La capacidad, los percentiles y la recuperación ante interrupciones requieren ensayos adicionales. [Escenarios de calidad y perfil de carga](../specs/analisis/06-calidad-y-validacion/16-drivers-y-escenarios-de-calidad.md)

### Despliegue de PL-007 y reconexión

La integración del [PR #31](https://github.com/alexandergdlc/medstock/pull/31)
publicó PL-007 manualmente en `medstock-app-ensayo` porque Workers Builds
indicaba que la aplicación de GitHub estaba desconectada. La prueba del
Worker publicado confirmó HTTP 200 en sede-01 y HTTP 403 en sede-02.
[Resultado del ensayo](https://github.com/alexandergdlc/medstock/pull/31#issuecomment-7572792192)

Para restablecer el disparador se volvió a conceder acceso a
`alexandergdlc/medstock` en la instalación de Cloudflare Workers and Pages de
GitHub. En Cloudflare se verificó la desaparición del aviso de desconexión y
que `main` sigue seleccionada como rama de producción.
