# Configurar Google para el ensayo de MedStock

MedStock utiliza Google a través de Supabase Auth. La aplicación vuelve por
`/auth/callback` e intercambia un código mediante PKCE. PostgreSQL conserva los
vínculos y las asignaciones de MedStock por sede.

Este acceso es opcional. Activa `VITE_MEDSTOCK_GOOGLE=true` al iniciar o compilar
la web de ese entorno. Para el ensayo por defecto, sigue la [guía de acceso por correo](acceso-por-correo-y-publicacion.md).

## Preparar el cliente OAuth

1. En el proyecto de Supabase de ensayo, abre **Authentication → Sign In / Providers → Google** y copia la URL de callback que aparece. Su formato habitual es `https://<ref-del-proyecto>.supabase.co/auth/v1/callback`.
2. En **Google Auth Platform**, configura la audiencia de ensayo. Si la aplicación es externa y sigue en modo de prueba, agrega la cuenta que usarás como usuario de prueba.
3. En **Clients**, crea un cliente OAuth de tipo **Web application**. Agrega `http://127.0.0.1:5173` como origen JavaScript autorizado para la prueba web local. En **Authorized redirect URIs**, pega el callback de Supabase del paso 1.
4. En Supabase, habilita Google y guarda ahí el **Client ID** y el **Client Secret**. Mantén el secreto en Supabase.
5. En **Authentication → URL Configuration → Redirect URLs**, agrega la URL exacta `http://127.0.0.1:5173/auth/callback`. Usa el mismo host y puerto al abrir la web. Para un entorno alojado, agrega su URL exacta con `/auth/callback` y sirve el frontend también en esa ruta.

| Configuración | URL de ensayo |
|---|---|
| Google recibe el callback de Supabase | `https://<ref-del-proyecto>.supabase.co/auth/v1/callback` |
| Supabase puede devolver al usuario a MedStock | `http://127.0.0.1:5173/auth/callback` |

[Guía de Google en Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) ·
[URLs de redirección](https://supabase.com/docs/guides/auth/redirect-urls)

## Comprobar inicio, permisos y cierre

1. Configura y arranca la web y el Worker según [acceso por sede](acceso-por-sede.md). La web usa la URL del proyecto y su clave **publicable**. El Worker usa el emisor de ese mismo proyecto y PostgreSQL.
2. Pulsa **Continuar con Google**. Para una cuenta todavía sin vínculo, la API debe devolver `403` y la vista **Mi acceso** debe mostrar la denegación.
3. En Supabase **Authentication → Users**, localiza la cuenta de ensayo y copia su **User UID**. Vincula ese UUID y el emisor al trabajador y registra la asignación de prueba según la guía de acceso por sede.
4. Repite el acceso. Verifica que la pantalla muestre las sedes asignadas y que solo puedas consultar ubicaciones permitidas. Al cerrar sesión, el navegador debe volver a la pantalla de acceso.
5. Repite el flujo y cancela en Google. La página debe mostrar que el acceso se canceló y ofrecer el botón para reintentar.

Usa una cuenta de ensayo consentida. Registra el resultado y los estados HTTP
sin tokens ni secretos. Las asignaciones dependen del vínculo en PostgreSQL y
se aplican a cada petición protegida.
