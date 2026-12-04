# Puesta en marcha de la sincronización (desarrollo) — Velocity

> **Infraestructura de DESARROLLO, no de producción.** El servidor de sincronización corre en la computadora del desarrollador y se publica a través de un túnel HTTPS de ngrok. **La computadora, el servidor y el túnel deben quedar encendidos** durante toda la prueba o demostración. Si se apagan, la app sigue funcionando sin conexión y sincroniza cuando vuelvan.
>
> En producción, este servidor se reemplazaría por un backend administrado, con TLS propio, base de datos, copias de seguridad, monitoreo y un proveedor de identidad. Eso queda fuera del alcance de la entrega.

> **APK de entrega:** en el APK la URL no sale de `.env.local`. Se incrusta al compilar desde `eas.json` (`build.preview.env.EXPO_PUBLIC_SYNC_URL`). Para que el APK sincronice, el túnel debe publicarse en **ese mismo dominio** (pasos 3 y 4). Si cambia el dominio, hay que recompilar. Metro no interviene en el APK.

## Tres conexiones independientes

| Conexión | Para qué | Cómo se abre |
|---|---|---|
| Metro (Expo Go ↔ PC) | Descargar el JavaScript de la app en desarrollo | `npx expo start --tunnel` (o `--lan`) |
| Túnel de Metro (`*.exp.direct`) | Solo reenvía Metro | Lo crea Expo; **no** sirve para el backend |
| Backend de sincronización | Iniciar sesión, enviar y recibir cambios | ngrok HTTPS → `127.0.0.1:4000` → `server/sync-server.js` |

La app **nunca** deduce la URL del backend a partir de Metro. Solo usa `EXPO_PUBLIC_SYNC_URL`, que define el desarrollador; el usuario final no configura IP, puertos ni redes.

## 1. Preparar ngrok (una sola vez)

ngrok es software externo: no forma parte del proyecto ni del bundle. Instalarlo y crear la cuenta le corresponde a usted. Para la entrega ya se configuró un dominio fijo, el de `eas.json`.

```powershell
# Opción A: winget (paquete oficial de ngrok)
winget install --id ngrok.ngrok -e
# Cierre y vuelva a abrir PowerShell, luego:
ngrok version
```

Cree una cuenta gratuita en https://dashboard.ngrok.com/signup. En **Domains**, compruebe si su cuenta tiene un dominio fijo (las cuentas gratuitas suelen incluir uno del tipo `algo.ngrok-free.app`). **Debe verificarlo en su panel:** si lo tiene, la URL no cambia entre reinicios y no hay que recompilar ni editar `.env.local`.

## 2. Configurar el authtoken de ngrok sin exponerlo

El authtoken es una credencial de **su cuenta de ngrok**. No va en el repositorio, ni en `.env`, ni en la app.

```powershell
# Pide el token sin mostrarlo en pantalla y sin dejarlo en el historial de PowerShell.
$secure = Read-Host "Pegue su authtoken de ngrok" -AsSecureString
$plain  = [System.Net.NetworkCredential]::new('', $secure).Password
ngrok config add-authtoken $plain
Remove-Variable plain, secure
```

ngrok guarda el token en su propio archivo de configuración, dentro de su perfil de usuario de Windows (`ngrok config check` muestra la ruta), fuera del proyecto.

## 3. Crear un usuario e iniciar el servidor local

```powershell
cd C:\Dev\velocity-mobile

# Crear un usuario (la contraseña se pide oculta, mínimo 10 caracteres; se guarda solo como hash scrypt
# en server\data\users.json, que no se versiona). La organización "demo" ve los datos sintéticos de ejemplo.
npm run users -- add ana.demo demo "Ana (demo)"
npm run users -- list

# Iniciar el servidor. Por defecto escucha SOLO en 127.0.0.1:4000 (no queda expuesto en la LAN).
# TRUST_PROXY=1 hace que el límite de intentos se aplique por cliente real detrás de ngrok.
$env:TRUST_PROXY = "1"
npm run sync-server
```

Deje esa ventana abierta. Los controles de demostración (caída simulada y conflicto) quedan en `127.0.0.1:4001`, que **no** se publica en el túnel.

## 4. Iniciar el túnel HTTPS (otra ventana de PowerShell)

```powershell
# Con dominio fijo (recomendado). En versiones anteriores del agente la opción se llama --domain.
ngrok http 4000 --url=https://SU-DOMINIO.ngrok-free.app
# Sin dominio fijo (la URL cambia en cada inicio):
ngrok http 4000
```

Copie la URL `https://…` que muestra ngrok en **Forwarding**. Tunele **solo el puerto 4000**, nunca el 4001.

## 5. Configurar `EXPO_PUBLIC_SYNC_URL`

```powershell
cd C:\Dev\velocity-mobile
Set-Content -Path .env.local -Encoding utf8 -Value "EXPO_PUBLIC_SYNC_URL=https://SU-DOMINIO.ngrok-free.app"
Get-Content .env.local
```

La app rechaza HTTP hacia hosts públicos: el túnel debe usarse con `https://`.

## 6. Iniciar Expo Go con un túnel de Metro independiente

```powershell
cd C:\Dev\velocity-mobile
# --clear obliga a Metro a volver a leer .env.local
npx expo start --tunnel --clear
```

La primera vez, Expo puede pedir instalar `@expo/ngrok` (herramienta de desarrollo de Expo para el túnel de Metro). Aceptarlo es decisión suya. Si prefiere no hacerlo, use `npx expo start --lan --clear` con el iPhone en la misma Wi-Fi: Metro va por LAN y el backend sigue por ngrok HTTPS.

Escanee el QR con la cámara del iPhone para abrirlo en Expo Go.

## 7. Verificar el backend

```powershell
# Local
Invoke-RestMethod http://127.0.0.1:4000/health
# A través del túnel (lo mismo que verá el iPhone)
Invoke-RestMethod https://SU-DOMINIO.ngrok-free.app/health
# Respuesta esperada: ok=True, service=velocity-sync, api=2

# Un endpoint protegido sin token debe responder 401
try { Invoke-RestMethod "https://SU-DOMINIO.ngrok-free.app/sync/pull?since=0" } catch { $_.Exception.Response.StatusCode.value__ }

# Los controles de demostración NO deben existir en el túnel (401 sin sesión, 404 con sesión)
try { Invoke-RestMethod -Method Post -ContentType 'application/json' -Body '{"enabled":true}' https://SU-DOMINIO.ngrok-free.app/demo/outage } catch { $_.Exception.Response.StatusCode.value__ }
```

Desde Safari en el iPhone, abrir `https://SU-DOMINIO.ngrok-free.app/health` también debe mostrar `{"ok":true,...}`.

## 8. Probar la sincronización autenticada desde el iPhone

1. En Velocity, vaya a **Perfil → Iniciar sesión para sincronizar** y entre con el usuario del paso 3.
   - La primera cuenta que inicia sesión queda como **propietaria** del espacio de trabajo del dispositivo.
2. El indicador debe pasar a **Al día** y Perfil debe mostrar el servidor como *Responde*.
3. **Prueba sin conexión:**
   1. Active el modo avión y cree o edite una cotización. El indicador debe mostrar *Sin conexión · 1*.
   2. Desactive el modo avión. El indicador vuelve a *Al día*.
   3. En la PC, `Invoke-RestMethod http://127.0.0.1:4000/health` sigue respondiendo y los datos están en `server\data\state.json`.
4. **Caída del servidor:**
   1. En la PC ejecute:
      ```powershell
      Invoke-RestMethod -Method Post -ContentType 'application/json' -Body '{"enabled":true}' http://127.0.0.1:4001/demo/outage
      ```
   2. Haga un cambio en el iPhone. Debe mostrar *Servidor caído · 1*.
   3. Repita el comando con `false`. El cambio se envía.
5. **Sesión:**
   1. **Perfil → Cerrar sesión**. Los datos siguen visibles y los cambios nuevos quedan en cola (*Inicie sesión · N*).
   2. Inicie sesión otra vez y la cola se envía.
6. **Reinicio del servidor:** detenga `npm run sync-server` con Ctrl+C y vuelva a iniciarlo. Los registros y las sesiones vigentes se conservan.

## Variables del servidor

| Variable | Valor por defecto | Uso |
|---|---|---|
| `PORT` | 4000 | API (el único puerto que se tunela) |
| `CONTROL_PORT` | 4001 | Controles de demostración, siempre en 127.0.0.1 |
| `HOST` | 127.0.0.1 | Use `0.0.0.0` **solo** para pruebas por LAN con HTTP |
| `TRUST_PROXY` | (vacío) | `1` detrás de ngrok, para limitar intentos por cliente real (se usa la **última** entrada de `X-Forwarded-For`, la que agrega ngrok). No lo use con `HOST=0.0.0.0`: sin proxy delante, el cliente controlaría esa cabecera |
