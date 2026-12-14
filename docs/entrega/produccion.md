# Producción de MedStock

## Estado y alcance

[app.medstock.trade](https://app.medstock.trade/) está activo con PostgreSQL
y Auth de Supabase, Hyperdrive y Worker propios. La [primera publicación](https://github.com/alexandergdlc/medstock/pull/53#issuecomment-7680284015)
se ejecutó con Wrangler sobre `7ad41c2` después de aprobar CI.

El entorno de GitHub `medstock-produccion` admite la rama `main` y contiene
las cuatro variables del destino y el secreto de Cloudflare. El flujo está
activo. La [corrida automática del 13 de diciembre](https://github.com/alexandergdlc/medstock/actions/runs/49198945376)
publicó el Worker. El dominio ofreció un desafío de Bot Fight Mode al runner.
La comprobación pública se completó desde otra red.

## Configurar el secreto de publicación

1. En Cloudflare, abre la cuenta que contiene `medstock-app-produccion`.
   En **Manage Account → Account API Tokens**, elige **Create Token**.
   Si el panel muestra **Settings**, busca **Account API Tokens** dentro
   de **Account settings**.
2. Usa el nombre `GitHub Actions MedStock Producción` y elige **Specified Workers**,
   el Worker `medstock-app-produccion` y el rol **Editor**. Añade una política
   **Specified Domains** para `medstock.trade` con **Workers Routes Write**.
   El despliegue actual reconcilia el dominio personalizado `app.medstock.trade`
   durante la publicación. Define la expiración según el periodo de la entrega.
   [Permisos de Workers](https://developers.cloudflare.com/workers/authorization/workers/).
3. Revisa los permisos y crea el token. Cloudflare muestra el valor una sola vez.
   En [Settings → Environments de GitHub](https://github.com/alexandergdlc/medstock/settings/environments),
   selecciona `medstock-produccion` y abre **Environment secrets → Add secret**. Usa el nombre exacto
   `MEDSTOCK_PROD_CLOUDFLARE_API_TOKEN` y pega el token en **Value**. Mantén su
   valor fuera del código, del chat y del registro de evidencias.
4. Cuando corresponda publicar, habilita [Publicar MedStock en producción](https://github.com/alexandergdlc/medstock/actions/workflows/deploy-produccion.yml)
   en **Actions**. Al habilitarlo, los siguientes pushes con CI verde en `main`
   podrán publicar automáticamente. Para promover el commit actual con CI
   aprobada, usa **Run workflow** y selecciona `main`.
5. Comprueba el artefacto de producción y la versión activa del Worker.
   Abre `app.medstock.trade` y verifica también una sesión autorizada.

[Tokens de cuenta de Cloudflare](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/)
· [Secretos por entorno en GitHub](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

## Preparación y promoción

1. Aprovisionar el proyecto Supabase en la organización autorizada. Aplicar
   [las migraciones](../../db/migrate.sql) con una conexión administrativa
   protegida. Confirmar el registro de las versiones 001 a 012.
2. Crear un usuario de conexión dedicado y aplicar [los permisos del Worker](../../db/roles).
   Mantener el esquema de inventario fuera de la Data API pública. Comprobar
   los permisos efectivos de los roles públicos y del usuario del Worker.
3. Configurar Hyperdrive con la conexión directa de Supabase, TLS con
   validación de identidad y la caché de consultas desactivada. Guardar la
   credencial de la base solo en el servicio de conexión. Configurar Auth con
   altas controladas y vincular únicamente a los operadores autorizados.
4. Configurar el entorno de GitHub `medstock-produccion`. Las variables son
   `MEDSTOCK_PROD_SUPABASE_URL`, `MEDSTOCK_PROD_SUPABASE_PUBLISHABLE_KEY`,
   `MEDSTOCK_PROD_HYPERDRIVE_ID` y `MEDSTOCK_PROD_CLOUDFLARE_ACCOUNT_ID`.
   Guardar el token de publicación en `MEDSTOCK_PROD_CLOUDFLARE_API_TOKEN`
   como secreto del entorno. Usar una [cuenta de servicio de Cloudflare](https://developers.cloudflare.com/workers/authorization/)
   con permisos para actualizar el Worker de producción y su dominio.
5. Habilitar el [flujo de publicación](../../.github/workflows/deploy-produccion.yml)
   cuando esté listo el secreto. El disparador automático comprueba que el push
   exitoso de CI pertenece al repositorio y a `main`. Usa el mismo SHA para compilar y verifica que sigue
   siendo la punta de `main` antes de publicar. También admite ejecución
   manual para recuperar una publicación fallida.
6. Confirmar que GitHub conserve el artefacto `produccion-<sha>` con la salida
   de Wrangler, el estado autenticado del Worker y el resultado HTTP.
   Si aparece `pendiente_por_desafio_cloudflare`, ejecutar
   `node scripts/verificar-ensayo.mjs https://app.medstock.trade` desde una red
   habilitada y anexar la salida. El desafío se identifica mediante la cabecera
   [cf-mitigated](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response/).
   Vincular la corrida y la versión activa de Cloudflare.
   Comprobar una sesión autorizada y otra sin acceso con PostgreSQL de
   producción antes de habilitar la operación.
7. Dar de alta sedes, catálogo, inventario inicial y operadores a partir de
   fuentes autorizadas. Conciliar el corte de apertura por lote, ubicación
   y condición. Las semillas de QA y VD-01 se reservan para validación.

La reversión del Worker requiere compatibilidad con el esquema desplegado.
El retroceso de código no revierte los movimientos persistidos. Verificar el
procedimiento de respaldo y restauración del proyecto antes de operar con
inventario real. La prueba académica CP-01 conserva su alcance de 1 VU.

[Guía de puesta en producción de Supabase](https://supabase.com/docs/guides/deployment/going-into-prod)
· [Conexión de Hyperdrive con Supabase](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/)
