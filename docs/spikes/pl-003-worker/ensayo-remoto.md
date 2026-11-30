# PL-003 · Preparación del ensayo remoto

El [ensayo local](README.md) comprueba el contrato HTTP con el adaptador
de [Hyperdrive y sesión firmada](staging.mjs). El binding apunta a PostgreSQL
en loopback durante la reproducción. Los tokens ES256 y el servidor de
claves se generan para la prueba. Las claves privadas, los tokens y la
conexión local se mantienen fuera del repositorio.

Para configurar el destino por tu cuenta, sigue la
[guía paso a paso de Cloudflare y Supabase](configuracion-manual.md).

## Recursos del ensayo

| Recurso | Configuración requerida |
|---|---|
| Worker de ensayo | Nombre separado de la aplicación y acceso privado. La [plantilla de Wrangler](wrangler.ensayo.example.jsonc) deja deshabilitadas las URLs públicas de Cloudflare. El destino elegido debe ser accesible para el operador autorizado antes del smoke test. |
| PostgreSQL de ensayo | Base aislada con datos sintéticos, esquema `pl003_ensayo` y usuario del Worker limitado al esquema. Aplicar la semilla de PL-003 con un usuario de preparación distinto del usuario de ejecución. |
| Hyperdrive | ID del recurso de ensayo, caché de consultas desactivada y conexión cifrada al origen con la verificación TLS que admita el proveedor. El Worker usa la cadena de conexión del binding. |
| Identidad | Proyecto de ensayo con claves ES256 y sesiones de usuario para Farmacia de dos sedes. Registrar el par emisor y `sub` de cada usuario en `identidades_jwt`, y su autorización vigente en `permisos_http`. El rol recibido en el token queda fuera de la decisión de permisos. |

La implementación de ensayo obtiene el JWKS desde el emisor configurado
en lugar de tomar una URL del token. Verifica firma, emisor, audiencia y
vigencia antes de resolver la identidad interna. Se usa exclusivamente
ES256 en este ensayo. Las pruebas de rotación de claves, sesiones y
revocación del proveedor pertenecen al piloto remoto de identidad.

## Preparación y comprobación

1. Confirmar el costo disponible y elegir la cuenta, el destino privado y
   el origen de base de datos. Verificar que cada recurso corresponda al
   ensayo de MedStock.
2. Preparar un esquema nuevo. Aplicar `despacho.sql` con
   `psql -v schema=pl003_ensayo`. Después aplicar
   `despacho_multilinea.sql` y `fixtures.sql` en sesiones cuyo
   `search_path` empiece por `pl003_ensayo`. Crear las identidades
   internas sintéticas y los permisos de los usuarios de ensayo. La tabla
   de identidades opacas es parte de la semilla heredada. Para esta ruta,
   la identidad autorizada se obtiene del vínculo emisor y sujeto.
3. Completar la plantilla con el ID de Hyperdrive y el emisor de ensayo.
   Configurar el acceso privado en el entorno elegido. Verificar la
   configuración y el paquete del Worker antes de publicarlo. Las
   credenciales del origen se gestionan en Hyperdrive.
4. Enviar dos despachos concurrentes sobre los mismos lotes, recuperar el
   documento por clave y repetir desde otra sede. Revocar el permiso
   interno de una identidad y repetir la petición con una sesión todavía
   válida. Conciliar existencias, documento y auditoría en PostgreSQL.
   Registrar el destino, la versión, la política TLS y el resultado de
   cada comprobación.

El checklist corresponde a un ensayo acotado de PL-003. La preproducción
integral de MedStock figura en PL-016. El ensayo remoto queda pendiente de
un destino aislado y accesible con Hyperdrive, PostgreSQL, identidad y costo
confirmados.

- [Cloudflare · conexión de Postgres.js mediante Hyperdrive](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/postgres-js/)
- [Supabase · claves de firma JWT](https://supabase.com/docs/guides/auth/signing-keys)

## Empaquetado en CI y publicación manual

CI ejecuta `wrangler deploy --dry-run` con identificadores ficticios. El job
**Empaquetado del Worker de ensayo** guarda el resultado como artefacto
`pl003-wrangler`. Esta verificación comprueba que Wrangler pueda resolver las
dependencias y empaquetar el Worker.

Para publicar, configurar el entorno `medstock-ensayo` en GitHub y limitar sus
despliegues a `main`, si el plan del repositorio admite entornos privados.
Guardar allí la configuración de los recursos de ensayo:

| Tipo | Nombre | Valor esperado |
|---|---|---|
| Variable | `MEDSTOCK_ENSAYO_ACCOUNT_ID` | ID de la cuenta de Cloudflare que alberga el ensayo. |
| Variable | `MEDSTOCK_ENSAYO_HYPERDRIVE_ID` | ID del Hyperdrive que apunta a la base sintética. |
| Variable | `MEDSTOCK_ENSAYO_JWT_ISSUER` | Emisor del proyecto Supabase de ensayo, con la ruta `/auth/v1`. |
| Secreto | `MEDSTOCK_ENSAYO_API_TOKEN` | Token de Cloudflare limitado a la cuenta y permisos de publicación de ensayo. |

Con los recursos y el destino confirmados, iniciar **Publicar Worker de ensayo
PL-003** desde **Actions** y seleccionar `main`. El
[workflow](../../../.github/workflows/deploy-ensayo.yml) exige una ejecución de
CI en verde para ese mismo commit antes de publicar. La plantilla utiliza el
nombre `medstock-pl003-ensayo` y conserva deshabilitadas las URLs públicas.
Para probar la API remota todavía hay que habilitar el acceso privado acordado
y ejecutar los casos con sesiones reales. El resultado de la publicación y
la comprobación de reversión se registrarán en el ambiente de ensayo.
