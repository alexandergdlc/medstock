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
integral de MedStock figura en PL-016. La ejecución remota con datos sintéticos se registra en los resultados del 30 de noviembre.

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

## Resultados remotos (30 nov 2026)

El operador ejecutó el ensayo en Cloudflare Workers con Hyperdrive y Supabase
PostgreSQL 17.12 y sesiones JWT ES256 de Supabase Auth. El procedimiento indicó
`Verify full` y caché desactivada en Hyperdrive. Registrar una captura de estos
ajustes queda pendiente. Cloudflare Access bloqueó la petición sin credenciales
con HTTP 403. El acceso autenticado usó el subdominio de ensayo.

La [publicación manual n.º 1](https://github.com/alexandergdlc/medstock/actions/runs/46370681864)
terminó correctamente. Commit publicado `3430f9a45079eaf31c42b1bff0ecde22fb2748a5`.
Versión del Worker en Cloudflare `0bef16b0-f016-4bbc-8c31-4bf24d324e0d`.

| Comprobación | Resultado observado |
|---|---|
| Identidad y sede | Sin JWT de MedStock, HTTP 401. Farmacia A en sede propia, HTTP 404 para la clave inexistente. Otra sede, HTTP 403. |
| Contención por stock | `sol-10` confirmó con HTTP 201. `sol-10-b` recibió HTTP 409 por stock insuficiente. |
| Idempotencia | La consulta por clave recuperó la constancia. El reintento devolvió la misma constancia y un cambio de cantidades con esa clave recibió HTTP 409. |
| Conciliación | Un documento, un evento de auditoría, 20 asignaciones FEFO, 30 unidades entregadas y 30 restantes. Los diez lotes próximos quedaron en cero y los diez posteriores en tres unidades cada uno. |
| Revocación | La API devolvió HTTP 403 con el mismo JWT vigente después de revocar el permiso de Farmacia A. |

El primer ensayo de escritura no dejó documentos, operaciones ni asignaciones.
Con el rol del Worker, la ejecución del trigger diferido reprodujo SQLSTATE
`42501` al leer `control_ensayo`. Después de aplicar `SECURITY DEFINER` a
`ensayo_fallar_al_confirmar()`, la prueba con `SET CONSTRAINTS ... IMMEDIATE`
y `ROLLBACK` terminó con código 0. El ensayo concurrente posterior confirmó y
concilió los datos. La [semilla](preparar_datos_remotos.sql) incorpora la corrección
y conserva restringido el acceso directo a la tabla de control.

El fallo inducido de negocio antes del commit y la recuperación bajo concurrencia
se cubrieron en el [ensayo HTTP local](README.md). Quedan pendientes una inyección
controlada de fallo a través del Worker remoto y la verificación de reversión de
una versión desplegada. La medición de carga, cuotas y presupuesto pertenece a
la validación posterior de la arquitectura.
