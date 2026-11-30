# PL-003 · Configuración manual del entorno de ensayo

Este recorrido usa **Supabase** para PostgreSQL e identidad y **Cloudflare**
para Hyperdrive, Worker y Access. Trabajar con un proyecto de ensayo aislado.
La raíz `medstock.trade` queda fuera del recorrido. El
[workflow manual del PR #20](ensayo-remoto.md#empaquetado-en-ci-y-publicación-manual)
publicará el código cuando los recursos estén listos.

## 1. Preparar Supabase y los tres usuarios

1. Abre tu proyecto Supabase de ensayo. En **Authentication → Signing Keys**,
   comprueba que el proyecto emite JWT con la clave asimétrica **ES256**.
2. En **Authentication → Users**, crea o invita tres usuarios sintéticos.
   Completa el acceso por correo y registra el **User UID** de cada uno.
   A y B serán Farmacia en `sede-01`. El tercero será Farmacia en `sede-02`.
3. Desde **Connect**, abre una conexión administrativa con `psql` al proyecto de
   ensayo. Usa el host y las opciones TLS indicados por Supabase. En esa sesión,
   crea un rol separado para el Worker y asigna su contraseña de forma interactiva:

```sql
CREATE ROLE medstock_worker_ensayo LOGIN;
\password medstock_worker_ensayo
```

El rol debe poder conectarse a la base de ensayo. El script siguiente concede
los permisos en su esquema. Usa la conexión administrativa para prepararlo.

En PowerShell, desde la raíz del repositorio, configura los parámetros de
conexión de `psql` para la cuenta administrativa. Especifica el emisor de tu
proyecto y sustituye los tres UID del ejemplo:

```powershell
$issuer = "https://REF_DE_ENSAYO.supabase.co/auth/v1"
$a = "UID_DE_FARMACIA_A"
$b = "UID_DE_FARMACIA_B"
$otra = "UID_DE_FARMACIA_OTRA"

psql -X -W -f "docs/spikes/pl-003-worker/preparar_datos_remotos.sql" `
  -v "worker_role=medstock_worker_ensayo" -v "issuer=$issuer" `
  -v "sujeto_a=$a" -v "sujeto_b=$b" -v "sujeto_otra=$otra"
```

El [script de preparación](preparar_datos_remotos.sql) crea
`pl003_ensayo`, carga las solicitudes sintéticas, vincula identidades y
concede permisos al rol. Se aplica una vez sobre un esquema nuevo. Confirma
el proyecto al que apunta `psql` antes de ejecutarlo. Conserva las contraseñas
en tu gestor de secretos.

- [Supabase · gestión de usuarios](https://supabase.com/docs/guides/auth/users)
- [Supabase · claves de firma JWT](https://supabase.com/docs/guides/auth/signing-keys)
- [Supabase · conexiones PostgreSQL](https://supabase.com/docs/guides/database/connecting-to-postgres)

## 2. Crear Hyperdrive en Cloudflare

1. Abre **Hyperdrive → Create a configuration** en el dashboard de Cloudflare
   y usa un nombre como `medstock-pl003-ensayo`.
2. En Supabase, abre **Connect → Direct connection**. Usa en Hyperdrive el host
   y puerto de esa conexión, el nombre de la base y el rol
   `medstock_worker_ensayo` con su contraseña. Hyperdrive administrará el pool.
3. Configura TLS hacia el origen con la verificación adecuada a su certificado.
   Desactiva la caché de consultas para este ensayo. Guarda el **ID de Hyperdrive**.
4. Copia el **Account ID** de tu cuenta de Cloudflare. Crea el token de
   despliegue desde el dashboard con el alcance mínimo necesario en esa cuenta,
   y guárdalo directamente como secreto de GitHub.

- [Cloudflare · conectar Hyperdrive a Supabase](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/)
- [Cloudflare · configuración y caché de Hyperdrive](https://developers.cloudflare.com/hyperdrive/get-started/)
- [Cloudflare · credenciales de despliegue en GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)

## 3. Publicar y proteger el acceso

1. En GitHub, completa las variables y el secreto del ambiente
   `medstock-ensayo` según la [tabla del workflow](ensayo-remoto.md#empaquetado-en-ci-y-publicación-manual).
   Ejecuta **Actions → Publicar Worker de ensayo PL-003 → Run workflow**,
   seleccionando `main`. El workflow comprueba la CI del commit y publica el
   Worker con las URLs públicas deshabilitadas.
2. Para acceder desde tu terminal, prepara primero una aplicación de
   **Cloudflare Access** con una política **Service Auth** y un token de servicio
   para el hostname que elijas. Por ejemplo, `ensayo.medstock.trade`.
3. Con Access listo, ve al Worker **medstock-pl003-ensayo → Domains** y agrega
   el **Custom Domain** protegido. Si vuelves a publicar, verifica que el
   dominio y su protección sigan presentes. Comprueba que una petición sin
   las credenciales de Access quede bloqueada.

El token de servicio abre la capa de Cloudflare Access. El JWT de Supabase
identifica al usuario de MedStock. Cada uno se envía en sus cabeceras propias.

- [Cloudflare · dominios personalizados de Workers](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
- [Cloudflare Access · tokens de servicio](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/)

## 4. Verificar el ensayo desde tu PC

Carga en tu sesión local las variables que requiere el comprobador. Los JWT
son los `access_token` de las tres sesiones reales de Supabase de ensayo. Puedes
obtenerlos con un cliente que inicie sesión por contraseña contra ese proyecto
de ensayo, como se muestra abajo. Si usas Access con un token de servicio, el
comprobador envía ambos valores y solo solicita el origen HTTPS indicado.

| Variable | Valor |
|---|---|
| `MEDSTOCK_JWT_A` | Sesión de Farmacia A. |
| `MEDSTOCK_JWT_B` | Sesión de Farmacia B, para la prueba que despacha. |
| `MEDSTOCK_JWT_OTRA` | Sesión de Farmacia de sede 02. |
| `MEDSTOCK_ACCESS_ID` | Client ID del token de Cloudflare Access. |
| `MEDSTOCK_ACCESS_SECRET` | Client Secret del mismo token. |

Para obtener las sesiones en PowerShell, usa la **Publishable key** del proyecto
de ensayo y el emisor configurado en el paso 1:

```powershell
$publicable = Read-Host "Publishable key del proyecto de ensayo"
function Obtener-JwtMedStock([string]$correo) {
    $segura = Read-Host "Contraseña para $correo" -AsSecureString
    $clave = [System.Net.NetworkCredential]::new("", $segura).Password
    $datos = @{ email = $correo; password = $clave } | ConvertTo-Json -Compress
    $sesion = Invoke-RestMethod -Method Post -Uri "$issuer/token?grant_type=password" `
        -Headers @{ apikey = $publicable } -ContentType "application/json" -Body $datos
    return $sesion.access_token
}
$env:MEDSTOCK_JWT_A = Obtener-JwtMedStock (Read-Host "Correo de Farmacia A")
$env:MEDSTOCK_JWT_B = Obtener-JwtMedStock (Read-Host "Correo de Farmacia B")
$env:MEDSTOCK_JWT_OTRA = Obtener-JwtMedStock (Read-Host "Correo de Farmacia sede 02")
$env:MEDSTOCK_ACCESS_ID = Read-Host "Client ID de Access"
$secreto = Read-Host "Client Secret de Access" -AsSecureString
$env:MEDSTOCK_ACCESS_SECRET = [System.Net.NetworkCredential]::new("", $secreto).Password
```

Ejecuta primero la consulta sin cambios de inventario. Luego, sobre la semilla
recién cargada, puedes activar el despacho explícitamente:

```powershell
$origen = "https://ensayo.medstock.trade"
python docs/spikes/pl-003-worker/comprobar_remoto.py $origen
python docs/spikes/pl-003-worker/comprobar_remoto.py $origen --despachar
```

El segundo comando envía las dos peticiones, verifica un despacho confirmado
y un rechazo por falta de stock, y recupera la constancia con la misma clave.
Consume inventario sintético. Ejecutarlo una sola vez sobre la semilla nueva.
Con la cuenta administrativa, verificar que se registraron un documento, un
evento de auditoría y 20 asignaciones FEFO entre las dos solicitudes. El total
debe coincidir con la solicitud ganadora y el stock reconciliarse.

Para probar revocación, mantener vigente el JWT del actor A y ejecutar como
administrador de la base de ensayo:

```sql
UPDATE pl003_ensayo.permisos_http
SET vigente = false
WHERE actor = 'farmacia-a' AND sede = 'sede-01';
```

```powershell
python docs/spikes/pl-003-worker/comprobar_remoto.py $origen --revocado
```

Conservar el commit, el ID de versión CF, los estados HTTP, la conciliación
y la configuración TLS observada. Guardar evidencia sin tokens ni contraseñas.
Al terminar, cerrar la sesión local de PowerShell para retirar sus variables.
