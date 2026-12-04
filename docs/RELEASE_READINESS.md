# Velocity — Preparación del APK de Android (EAS Build)

> **Estado vigente (2026-12-04):** los pasos de §5 ya se ejecutaron.
> - Commits `f90269a` (correcciones de la auditoría) y `bce70cf` (`eas init`), publicados en `origin/main`.
> - APK compilado en EAS: **https://expo.dev/accounts/beannie/projects/velocity-mobile/builds/da0a5ca9-8219-451a-8005-2e82684018cf**
> - Comprobado con `eas build:view`: `FINISHED`, Android, perfil `preview` (`INTERNAL`, APK), 1.0.0 / versionCode 1, SDK 58.0.0, commit `bce70cf`, terminado el 2026-12-04 05:34 UTC.
> - El autor informa que el APK se usó en la defensa en vivo del 2026-12-04.
> - Los resultados de `ANDROID_QA_CHECKLIST.md` **no están registrados** en el repositorio.
>
> El resto de este documento es el registro **histórico** de la preparación del 2026-12-03.

**Fecha:** 2026-12-03. **Dictamen:** **CONDITIONAL GO FOR BUILD** (ver §6).
En la fecha de este registro nada de lo siguiente se había ejecutado: no había commit, push, build remoto ni instalación.

## 1. Configuración verificada

| Elemento | Valor | Fuente |
|---|---|---|
| Expo SDK | 58.0.0 (`expo ~58.1.1`), React Native 0.88.1 | `package.json`, `expo config` |
| Nombre visible | Velocity | `app.json` |
| Paquete Android | `edu.cop3655.velocity` (**existente, se conserva**; no se usa `com.velocity.logistics`) | `app.json` |
| Versión | `1.0.0`, `versionCode` 1 (añadido explícito) | `app.json` |
| Origen de la versión | `appVersionSource: local` | `eas.json` |
| Perfil de build | `preview`: `distribution: internal`, `android.buildType: apk` | `eas.json` |
| Cliente de desarrollo | No instalado (`expo-dev-client` ausente): el APK es independiente de Metro y de Expo Go | `package.json` |
| Permisos Android | `INTERNET`, `VIBRATE`, `CAMERA`; **eliminados**: `RECORD_AUDIO`, `READ/WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW`. Las librerías agregan `ACCESS_NETWORK_STATE` al fusionar el manifiesto | `expo config --type introspect` |
| Copias de seguridad | `allowBackup=false` | introspección del manifiesto |
| Tráfico HTTP en claro | No habilitado (release solo HTTPS; la app además rechaza HTTP fuera de `__DEV__`) | manifiesto + `network/config.ts` |
| Deep link | Esquema `velocity://`; ids validados en cada ViewModel | `app.json`, ViewModels |
| Tema nativo | `userInterfaceStyle: dark`, `backgroundColor: #100D1C` (antes `light`: barra de navegación y diálogos nativos claros sobre una UI oscura) | `app.json` |
| Ícono / splash | Ícono adaptativo y splash configurados. **El arte es el genérico de la plantilla de Expo** (hallazgo V-09) | `assets/images/` |
| Plugins | `expo-router`, `expo-splash-screen`, `expo-secure-store`, `expo-camera`, `expo-sqlite` | `app.json` |

## 2. URL del backend en EAS

- La app lee `EXPO_PUBLIC_SYNC_URL` **en tiempo de compilación** (Metro la incrusta en el bundle).
- `.env.local` **no** se sube a EAS: está en `.gitignore` y en `.easignore`. Sin otra fuente, el APK saldría con la sincronización desactivada ("Sin servidor").
- Solución aplicada: `eas.json` → `build.preview.env.EXPO_PUBLIC_SYNC_URL = https://founder-armhole-twisty.ngrok-free.dev`.
- **No es un secreto.** Cualquier variable `EXPO_PUBLIC_*` es legible en el APK. Nunca ponga ahí tokens ni contraseñas.
- Comprobado localmente: un export de Android con `EXPO_NO_DOTENV=1` y la variable solo en el entorno (como hace EAS) incrusta la URL. Sin la variable, no la incrusta y la app muestra "Sin servidor" (ver `FINAL_AUDIT.md` §5).
- Si cambiara el dominio de ngrok habría que recompilar. **No cambie el dominio.**

## 3. Qué se sube a EAS (`.easignore`)

Con `.easignore` presente, EAS **ignora** `.gitignore`. Por eso el archivo repite todas sus reglas y agrega:

- `server/` completo: usuarios, sesiones y `state.json` nunca salen de la PC;
- `.env` y `.env.*`;
- bases locales (`*.db`, `*.sqlite*`), PDF y temporales;
- `docs/`, `.claude/`, `.vscode/` y `coverage/`.

Simulación local con el mismo motor de reglas (`ignore`):

- se suben `package.json`, `package-lock.json`, `app.json`, `eas.json`, `tsconfig.json`, `eslint.config.js`, `src/` (125 archivos) y `assets/` (9);
- **0 archivos sensibles**;
- no falta ningún archivo necesario.

## 4. Riesgos de la compilación

| Riesgo | Mitigación |
|---|---|
| Primera compilación: EAS pide crear el proyecto y un keystore | Aceptar "create project" y "Generate a new Android Keystore" (EAS lo guarda; no lo suba al repo) |
| `eas init` escribe `extra.eas.projectId` en `app.json` | Hacer un commit pequeño con ese cambio antes de compilar (§5, paso 6) |
| Cola de EAS gratuita | Puede tardar. Lance el build esta noche, no mañana temprano |
| Comportamiento nativo distinto de Expo Go (teclado edge-to-edge, compartir) | `docs/ANDROID_QA_CHECKLIST.md` B7, B11 |

## 5. Comandos (PowerShell) — ejecutar solo tras aprobar

```powershell
cd C:\Dev\velocity-mobile

# 1. Revisar los cambios de la auditoría
git status
git diff --stat
git diff

# 2. Revisar exclusiones sensibles (debe listar server/data/... y .env.local como IGNORADOS)
git check-ignore -v server/data/users.json server/data/state.json .env.local
git status --short --ignored server .env.local
Get-Content .easignore
git ls-files | Select-String -Pattern "server/data|\.env\.local|\.db$|\.sqlite"   # no debe mostrar nada

# 3. Commit de la auditoría (archivos explícitos)
git add .easignore eas.json app.json server/sync-server.js src/data/sync/sync-engine.ts src/ui/components/states.tsx src/data/__tests__/sync-server.test.ts src/data/__tests__/sync-engine.test.ts docs/FINAL_AUDIT.md docs/ANDROID_QA_CHECKLIST.md docs/DEMO_RUNBOOK.md docs/RELEASE_READINESS.md docs/RUBRIC_TRACEABILITY.md docs/SECURITY.md docs/SYNC_SETUP.md
git status
git commit -m "chore: final adversarial audit fixes and Android release configuration"

# 4. Push (solo con su aprobación)
git push origin main

# 5. Autenticarse en EAS (confirme que es la cuenta correcta)
eas whoami
# si no es la cuenta correcta:
eas logout
eas login

# 6. Vincular el proyecto (escribe extra.eas.projectId en app.json) y versionarlo
eas init
git add app.json
git commit -m "chore: link EAS project"
git push origin main

# 7. Endpoint HTTPS: ya está en eas.json (perfil preview). Verificar:
Get-Content eas.json
#    Comprobar que el backend responde por el túnel antes de probar el APK:
Invoke-RestMethod https://founder-armhole-twisty.ngrok-free.dev/health

# 8. Compilar el APK (remoto)
eas build --platform android --profile preview

# 9. Obtener e instalar
#    a) En el teléfono: abra el enlace o el QR que imprime EAS al terminar y toque "Install".
#    b) Desde la PC, con depuración USB:
eas build:list --platform android --limit 1
#    descargue el .apk del enlace "Artifact" y luego:
adb install -r .\velocity.apk
```

> **No desinstale** una versión ya probada para instalar otra si quiere conservar los datos de la demo: desinstalar borra la base local y la clave del KeyStore. `adb install -r` actualiza conservando datos (mismo keystore de firma).

## 6. Dictamen

**CONDITIONAL GO FOR BUILD.** No quedan defectos conocidos que bloqueen la compilación: tsc, ESLint, Jest, expo-doctor y los exports de iOS y Android pasan (ver `FINAL_AUDIT.md`). Condiciones:

1. Aprobar y hacer commit de los cambios antes de `eas build`.
2. `eas init` en la cuenta de EAS correcta.
3. Backend y túnel encendidos para la QA.

**Preparación para la demo en dispositivo: NO VERIFICADA.** Una compilación exitosa no prueba la ejecución nativa: AES-GCM de expo-crypto, KeyStore, cámara, teclado, compartir y arranque offline en frío deben comprobarse con `ANDROID_QA_CHECKLIST.md`.
