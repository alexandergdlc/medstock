# Producción de MedStock

## Estado y alcance

El perfil apunta a `app.medstock.trade`. La publicación requiere una base
PostgreSQL y un emisor de Supabase Auth propios, un Hyperdrive dedicado y un
Worker independiente. El entorno de validación conserva sus propios recursos.
El destino propuesto no acredita que el servicio ya esté activo.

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
   como secreto del entorno. Usar un token limitado al despliegue.
5. Ejecutar [el flujo de publicación](../../.github/workflows/deploy-produccion.yml)
   sobre una revisión de `main` con CI aprobada. Registrar versión activa,
   dominio, salud, TLS, caché pública y exclusión de respuestas privadas.
   Comprobar una sesión autorizada y otra sin acceso con PostgreSQL de
   producción antes de habilitar la operación.
6. Dar de alta sedes, catálogo, inventario inicial y operadores a partir de
   fuentes autorizadas. Conciliar el corte de apertura por lote, ubicación
   y condición. Las semillas de QA y VD-01 se reservan para validación.

La reversión del Worker requiere compatibilidad con el esquema desplegado.
El retroceso de código no revierte los movimientos persistidos. Verificar el
procedimiento de respaldo y restauración del proyecto antes de operar con
inventario real. La prueba académica CP-01 conserva su alcance de 1 VU.

[Guía de puesta en producción de Supabase](https://supabase.com/docs/guides/deployment/going-into-prod)
· [Conexión de Hyperdrive con Supabase](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/)
