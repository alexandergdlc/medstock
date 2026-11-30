# Arranque local de MedStock — PL-005

Usa Node.js 24 y npm para la interfaz y el Worker. Para preparar datos, instala
PostgreSQL y sus clientes `createdb` y `psql`. Los comandos se ejecutan desde
la raíz del repositorio.

## Interfaz y API

```powershell
npm ci
npm run check
npm run build
```

En una terminal ejecuta `npm run dev:api` y en otra `npm run dev:web`.
Abre `http://127.0.0.1:5173`. Debes ver **API disponible**. Para comprobar
la API desde PowerShell:

```powershell
Invoke-RestMethod http://127.0.0.1:8787/api/health
```

El endpoint indica que el Worker responde. Para probar las rutas protegidas con PostgreSQL, consulta
[acceso por sede](acceso-por-sede.md). Vite reenvía `/api` al Worker local durante el desarrollo.
`npm run build` genera archivos web en `apps/web/dist/` y empaqueta el Worker
en `apps/api/dist/` mediante una simulación de despliegue.

## PostgreSQL local

Con el servidor local activo, crea una base dedicada una sola vez. Sustituye
`postgres` por tu usuario local si corresponde. Usa la contraseña de ese
servidor local cuando el cliente te la pida.

```powershell
createdb -h 127.0.0.1 -p 5432 -U postgres -W medstock_dev
psql -X -h 127.0.0.1 -p 5432 -U postgres -W -d medstock_dev -f db/migrate.sql
psql -X -h 127.0.0.1 -p 5432 -U postgres -W -d medstock_dev -f db/seeds/qa.sql
```

Las migraciones se registran por versión en `medstock.migraciones`. La
semilla agrega tres sedes y su farmacia principal con IDs fijos. Repetir ambos
comandos conserva los registros existentes. Para volver a un estado limpio,
ejecuta el mismo proceso en una base desechable dedicada.

| Entorno | Configuración |
|---|---|
| DEV | Worker y web en loopback. Base local `medstock_dev`. |
| QA | GitHub Actions usa una instancia PostgreSQL desechable, base `medstock_qa` y datos sintéticos. |
| Ensayo PL-003 | Worker, credenciales, proyecto y flujo manual de publicación propios del ensayo. |
| STAGING / PROD | Aprovisionamiento y credenciales independientes cuando se defina la promoción de versiones. |

La CI instala desde el lockfile, verifica tipos, compila ambos paquetes,
comprueba la ruta de salud y aplica dos veces la migración y la semilla en
QA. El alcance posterior de identidad, permisos e inventario se detalla en
[las tareas del circuito](../specs/001-trazabilidad-inventario/tasks.md).
