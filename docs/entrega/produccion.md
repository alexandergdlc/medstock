# Producción de MedStock

## Estado y alcance

[app.medstock.trade](https://app.medstock.trade/) está activo con PostgreSQL
y Auth de Supabase, Hyperdrive y Worker propios. La [primera publicación](https://github.com/alexandergdlc/medstock/pull/53#issuecomment-7680284015)
se ejecutó con Wrangler sobre `7ad41c2` después de aprobar CI.

El entorno de GitHub `medstock-produccion` admite la rama `main` y contiene
las cuatro variables del destino. Sigue pendiente guardar su token de
Cloudflare y verificar la primera corrida de producción en GitHub Actions.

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
5. Integrar el [flujo de publicación](../../.github/workflows/deploy-produccion.yml).
   El disparador automático comprueba que el push exitoso de CI pertenece al
   repositorio y a `main`. Usa el mismo SHA para compilar y verifica que sigue
   siendo la punta de `main` antes de publicar. También admite ejecución
   manual para recuperar una publicación fallida.
6. Confirmar que GitHub conserve el artefacto `produccion-<sha>` con la salida
   de Wrangler y las verificaciones de DNS, HTTPS, salud, JS, CSS y respuestas
   privadas. Vincular la corrida y la versión activa de Cloudflare.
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
