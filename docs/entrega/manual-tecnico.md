# MedStock · Manual técnico y de verificación

## Revisión y arranque de desarrollo

Anota el commit que se verifica con `git rev-parse HEAD`. Usa Node.js 24 y las
dependencias del lockfile. En la raíz del repositorio, ejecuta los siguientes
comandos.

```powershell
npm ci
npm run check
npm run build
```

Prepara PostgreSQL con una base desechable `medstock_dev` o `medstock_qa`.
Ejecuta `db/migrate.sql` y después `db/seeds/qa.sql` con `psql -X` y
`ON_ERROR_STOP=1`. Comprueba la versión registrada en
`medstock.migraciones`. Las 12 migraciones de la versión candidata aplican
estructura y reglas de la aplicación. La semilla de QA crea sus datos
sintéticos y se puede volver a aplicar en el ambiente indicado.

Crea un rol PostgreSQL dedicado para el Worker y aplica los scripts de
`db/roles` con `-v rol_api=NOMBRE_DEL_ROL` desde una cuenta administradora,
en el mismo orden que CI. En el proveedor de identidad QA crea las cuentas y
vincula el `sub` a los perfiles locales. Configura el emisor HTTPS, la clave
publicable y la conexión local en la configuración ignorada de Wrangler.
Conserva las contraseñas, tokens y cadenas de conexión fuera del repositorio.
[Arranque local](../desarrollo-local.md) · [Configuración y permisos](../acceso-por-sede.md) · [Orden de CI](../../.github/workflows/ci.yml).

Ejecuta el Worker local en `127.0.0.1:8787` y Vite en
`127.0.0.1:5173`. Para las rutas protegidas, usa los dos procesos con la
configuración QA del mismo entorno. La ruta `/api/health` comprueba
disponibilidad del Worker. Una prueba autenticada comprueba también la sesión,
el ámbito y PostgreSQL.

## Evidencia mínima

1. Ejecuta CI y comprueba las pruebas de autorización por sede, inventario,
   FEFO, concurrencia, trazabilidad y ayuda.
2. Reproduce el [recorrido funcional](manual-operacion.md#recorrido-base-del-informe)
   con dos cuentas sintéticas. Anota documentos, versión y conciliación.
3. Para CP-01, prepara una base aislada `medstock_vd01` y aplica
   `db/seeds/vd01.sql` después de migrar. Conecta el Worker local a esa base.
   El archivo privado de sesiones contiene el par Solicitante/Farmacia para
   `sede-01`. Ejecuta la prueba con `MEDSTOCK_VU=1` y guarda el JSON crudo
   en una ubicación privada. Registra cuatro acciones completas, p95/p99,
   errores y la diferencia por lote. [Configuración de k6](../pl017-pruebas-de-carga.md).

| Resultado inesperado | Comprobación |
|---|---|
| HTTP 401 | Verifica la vigencia de la sesión, el emisor y la audiencia. |
| HTTP 403 | Revisa vínculo, rol, sede y servicio activos. |
| HTTP 503 | Consulta la etapa y el código de dependencia en los logs del Worker. Comprueba por separado Auth y PostgreSQL. |
| Timeout de confirmación | Busca la constancia con la clave original antes de reintentar y concilia la salida en PostgreSQL. |

Los resultados deben señalar el ambiente y distinguir fallos de transporte,
rechazos de negocio y efectos persistidos. Guarda salidas sanitizadas y
excluye credenciales, identidades privadas y tokens de los anexos.

## Publicación de ensayo y recuperación

El Worker `medstock-app-ensayo` se publica automáticamente con Workers Builds
desde `main`. El build instala las dependencias fijadas, ejecuta
`npm run check && npm run build:ensayo` y publica la configuración generada
con Wrangler. Antes de promover, revisa la CI del PR y confirma la compatibilidad
de las migraciones. Usa un Worker separado si se necesita una vista previa. El
perfil de ayuda usa guías estáticas por defecto.
[Configuración de publicación](../acceso-por-correo-y-publicacion.md) · [Activación de IA](../pl015-ayuda.md).

Después de publicar, vincula el build con el commit y la versión servida.
Confirma el porcentaje de tráfico y ejecuta `node scripts/verificar-ensayo.mjs`
contra el origen de ensayo. Guarda el resultado de DNS, HTTPS, caché de activos
y exclusión de sesión. Restablece una versión anterior solo si es compatible
con la base y los bindings vigentes. Comprueba salud y una consulta autenticada
después de restaurar. El cambio de versión del Worker deja los datos
persistidos en su estado actual. [Procedimiento de reversión](../pl016-qa-ensayo.md#promoción-y-reversión).

Para un respaldo de entrega usa una copia de QA con datos sintéticos y guarda
la versión del esquema, el commit y un manifiesto de evidencias. Comprueba
la restauración en otra base desechable y concilia los saldos por lote.
Conserva la copia fuera de Git. La creación de un respaldo final, su restauración
y la etiqueta de entrega se registran al cerrar la versión candidata.
