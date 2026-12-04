# Velocity — Auditoría adversarial final (Fase 5)

> **Nota de vigencia (2026-12-04):** §1–§6 son el registro **histórico** de la auditoría del 2026-12-03 sobre `fb70261`. Sus correcciones están en `f90269a`; el proyecto se vinculó a EAS en `bce70cf`. El estado vigente para la entrega está en **§7. Auditoría de entrega (2026-12-04)**.

**Fecha:** 2026-12-03 (noche). **Auditor:** agente independiente (Claude Code), sin confiar en los reportes de fases anteriores.
**Base auditada:** `main` @ `fb70261` (igual a `origin/main`), árbol de trabajo limpio al empezar. Repositorio canónico `C:\Dev\velocity-mobile`.
**Alcance:** código, configuración, servidor, documentación, historial de Git y configuración de release. **No** incluye ejecución en un dispositivo físico.

## 1. Resumen

- **Sin exposición de secretos:**
  - nada en archivos versionados, en el historial de Git ni en el bundle compilado;
  - `server/data/`, `.env.local` y bases locales nunca se versionaron;
  - la URL de ngrok del bundle es configuración pública, no un secreto.
- **El cifrado es real y está bien usado:**
  - AES-256-GCM de expo-crypto con nonce aleatorio por mensaje, etiqueta de 128 bits y AAD `tabla:id`;
  - clave generada por el sistema y guardada solo en SecureStore;
  - sin respaldo en claro: falla cerrado.
  - La base **no** está cifrada completa: quedan metadatos en claro, ahora inventariados en `SECURITY.md`.
- **Corregido:**
  - 1 hallazgo **alto** de seguridad (V-01: evasión del límite de intentos por `X-Forwarded-For`);
  - 1 **alto** de release (V-02: el APK de EAS habría salido sin servidor de sincronización);
  - 2 **medios** (V-03: clasificación de fallos del túnel; V-04: tema nativo claro);
  - 2 menores (V-06 y V-10).
- **Abierto:** sin bloqueo propio de la app (V-05, limitación aceptada y documentada), teclado de Android y compartir PDF pendientes de dispositivo (V-07, V-08) e ícono genérico (V-09).
- **Dictamen:** **CONDITIONAL GO FOR BUILD**. La preparación para la demo en el dispositivo está **NO VERIFICADA**.

## 2. Línea base reproducida (antes de cambiar nada)

| Comando                                      | Resultado                                              |
| -------------------------------------------- | ------------------------------------------------------ |
| `npx tsc --noEmit`                           | 0 errores                                              |
| `npx eslint . --max-warnings=0`              | 0 problemas                                            |
| `npx jest --runInBand`                       | 21 suites, 265 pruebas, todas pasan                    |
| `npx expo-doctor`                            | 20/20                                                  |
| `npx expo export --platform android` / `ios` | Hermes 3,6 MB / 3,3 MB, ambos correctos                |
| SHA-256 de `server/data/*` (antes)           | `state.json` 958dbf10932d…, `users.json` 8b28c662ab69… |

La línea base declarada coincide con la observada.

## 3. Hallazgos

| ID   | Severidad | Categoría                | Hallazgo                                                                                                                                                                                                                                            | Archivo y línea                                                                   | Impacto                                                                                                                                                                                          | Resolución                                                                                                                                                                                 | Verificación                                                                                                                                            | Estado                                   |
| ---- | --------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| V-01 | **ALTA**  | Seguridad backend        | Con `TRUST_PROXY=1` (configuración documentada para ngrok) el límite por IP usaba la **primera** entrada de `X-Forwarded-For`, controlada por el cliente                                                                                            | `server/sync-server.js:232` (`clientIp`)                                          | Cualquiera en Internet podía rotar la cabecera y evitar los límites por IP del login (rociado de contraseñas entre cuentas) y de la API (300/min). El límite por cuenta (5/15 min) seguía activo | Se usa la **última** entrada, la que agrega el proxy de confianza; longitud acotada                                                                                                        | 2 pruebas nuevas en `sync-server.test.ts` (fallaban antes del cambio); prueba de humo del servidor real: `401,401,401,429,429` con cabecera falsificada | **Corregido**                            |
| V-02 | **ALTA**  | Release                  | Sin `eas.json`. `EXPO_PUBLIC_SYNC_URL` solo existía en `.env.local`, que no se sube a EAS                                                                                                                                                           | (ausente) `eas.json`; `src/infrastructure/network/config.ts:29`                   | El APK remoto habría quedado en "Sin servidor": sin inicio de sesión ni sincronización, así que la demo de reconexión fallaría                                                                   | `eas.json` con perfil `preview` (APK, distribución interna) y la URL HTTPS pública en `env`                                                                                                | Export de Android con `EXPO_NO_DOTENV=1` + variable de entorno: URL incrustada y bundle **idéntico** al de `.env.local`. Sin variable: no se incrusta   | **Corregido**                            |
| V-03 | MEDIA     | Sincronización / estados | Respuestas del túnel (HTML 404 de un endpoint ngrok apagado, 502/504 con el backend detenido, HTML con 200) se mostraban como "Error" o "Error del servidor". Un 502 en mitad del envío **gastaba intentos** hasta marcar la operación como fallida | `src/data/sync/sync-engine.ts:74-88, 247, 278, 369`                               | En la demo de caída del servidor el estado era engañoso. Tras 5 cortes la operación requería reintento manual (sin pérdida de datos)                                                             | `/health` fuera de JSON 200 → **Servidor caído**; 502/503/504 se tratan como indisponibilidad y no consumen intentos                                                                       | 5 pruebas nuevas en `sync-engine.test.ts` (fallaban antes)                                                                                              | **Corregido**                            |
| V-04 | MEDIA     | Android / UI             | `userInterfaceStyle: "light"` con una UI oscura; sin `backgroundColor` raíz                                                                                                                                                                         | `app.json:9`                                                                      | Iconos de la barra de navegación y diálogos nativos en tema claro sobre fondo oscuro; posible destello claro al arrancar                                                                         | `dark` + `backgroundColor #100D1C`                                                                                                                                                         | `expo config` resuelto; falta verlo en el dispositivo (QA A3, D4)                                                                                       | **Corregido** (pendiente de dispositivo) |
| V-05 | MEDIA     | Seguridad local          | La sesión autoriza solo la sincronización. Con el teléfono desbloqueado, los datos locales se ven sin sesión y después de _Cerrar sesión_                                                                                                           | `src/infrastructure/security/session-store.ts:84`; política en `docs/SECURITY.md` | Robo del teléfono desbloqueado = lectura de datos comerciales. Una copia del archivo sin la clave del KeyStore no es legible                                                                     | **Limitación aceptada y documentada** (política 7 de `SECURITY.md`; se declara en la demo). Bloqueo con biometría/PIN requiere `expo-local-authentication` → [DEPENDENCY RFC] y aprobación | Revisión de código                                                                                                                                      | **Abierto (aceptado)**                   |
| V-06 | MEDIA     | Release / secretos       | Sin `.easignore`: la subida dependía solo de `.gitignore` (que sí excluía `server/data/` y `.env*.local`)                                                                                                                                           | (ausente) `.easignore`                                                            | Riesgo de subir datos del servidor si cambiara `.gitignore`; subida de docs y herramientas innecesarias                                                                                          | `.easignore` que repite `.gitignore` y excluye `server/`, `.env*`, bases, PDF y docs                                                                                                       | Simulación con el motor `ignore`: 0 archivos sensibles, ningún archivo requerido ausente                                                                | **Corregido**                            |
| V-07 | MEDIA     | Android / UX             | `KeyboardAvoidingView` sin `behavior` en Android, con edge-to-edge obligatorio en RN 0.88 (`adjustResize`)                                                                                                                                          | `src/ui/components/screen.tsx:100`                                                | Si el sistema no redimensiona la ventana, el teclado podría tapar campos al final del editor                                                                                                     | No se cambió a ciegas: un cambio sin dispositivo podría duplicar el desplazamiento                                                                                                         | QA B6–B7                                                                                                                                                | **No verificado**                        |
| V-08 | BAJA      | PDF / Android            | El PDF temporal se borra en cuanto `shareAsync` resuelve; algunas apps de Android leen el archivo después                                                                                                                                           | `src/features/quotes/quote-studio-view-model.ts:121`                              | Un destino podría recibir un adjunto vacío                                                                                                                                                       | Comportamiento seguro por diseño (minimiza el PDF en claro); verificar con Gmail o Drive                                                                                                   | QA B11                                                                                                                                                  | **No verificado**                        |
| V-09 | BAJA      | Presentación             | Ícono, ícono adaptativo y monocromo son el arte genérico de la plantilla de Expo                                                                                                                                                                    | `assets/images/*.png`                                                             | Menos pulido para la rúbrica funcional                                                                                                                                                           | No se inventó arte de marca                                                                                                                                                                | Inspección visual                                                                                                                                       | **Abierto**                              |
| V-10 | BAJA      | Ciclo de vida            | `AccessibilityInfo.isReduceMotionEnabled()` sin `catch` (posible rechazo no manejado)                                                                                                                                                               | `src/ui/components/states.tsx:16`                                                 | Advertencia de promesa no manejada                                                                                                                                                               | `.catch` explícito                                                                                                                                                                         | tsc / ESLint / Jest                                                                                                                                     | **Corregido**                            |
| V-11 | BAJA      | Metadatos                | En claro: ids, versiones, fechas, estado de la cola, `last_error` genérico, vínculo `s-<idCotización>` envío↔cotización, id de borrador                                                                                                             | `src/infrastructure/db/migrations.ts`; `src/domain/shipment-conversion.ts:17`     | Con una copia del archivo se puede inferir volumen, ritmo y vínculos (no montos, clientes ni rutas)                                                                                              | Inventario exacto en `SECURITY.md`                                                                                                                                                         | Revisión del esquema                                                                                                                                    | **Aceptado**                             |
| V-12 | BAJA      | Sincronización           | `pull` descarta cambios del servidor mal formados pero avanza el cursor (se omiten sin aviso)                                                                                                                                                       | `src/data/sync/sync-engine.ts:422`                                                | Un registro inválido del servidor no llegaría al dispositivo                                                                                                                                     | El servidor valida antes de guardar; corregirlo requiere estado nuevo de UI                                                                                                                | Revisión de código                                                                                                                                      | **Abierto**                              |
| V-13 | BAJA      | Evidencia                | Si falta la clave de la bóveda pero hay fotos cifradas, se crea una clave nueva sin estado `KEY_LOST` explícito                                                                                                                                     | `src/infrastructure/storage/encrypted-file-vault.ts:50`                           | Las fotos antiguas quedan ilegibles (no se borran) y el mensaje es genérico                                                                                                                      | Documentado                                                                                                                                                                                | Revisión de código                                                                                                                                      | **Abierto**                              |
| V-14 | BAJA      | Backend                  | Cualquiera que conozca un usuario puede bloquearlo 15 min con 5 fallos                                                                                                                                                                              | `server/sync-server.js:277`                                                       | Denegación de servicio dirigida                                                                                                                                                                  | Compensación aceptada frente a la fuerza bruta                                                                                                                                             | `sync-server.test.ts`                                                                                                                                   | **Aceptado**                             |
| V-15 | BAJA      | Backend                  | Un `state.json` corrupto impide arrancar el servidor (falla cerrado, no sobrescribe)                                                                                                                                                                | `server/sync-server.js:66`                                                        | Demo sin backend                                                                                                                                                                                 | Respaldo previo en `DEMO_RUNBOOK.md` §1.1                                                                                                                                                  | Revisión de código                                                                                                                                      | **Aceptado**                             |
| V-16 | BAJA      | Backend                  | El cursor global revela cuántos cambios hubo en otras organizaciones                                                                                                                                                                                | `server/sync-server.js:369`                                                       | Metadato entre organizaciones                                                                                                                                                                    | —                                                                                                                                                                                          | Revisión de código                                                                                                                                      | **Aceptado**                             |

### Comprobado sin hallazgos

- **Secretos:** sin claves, tokens ni contraseñas en archivos versionados, en el historial (`git log -p --all`) ni en el bundle Hermes. Las contraseñas de las pruebas son sintéticas y solo existen en memoria.
- **Cifrado local:** sin AES propio. `toAsciiJson` y `btoa` son seguros para Unicode. Una AAD incorrecta, la manipulación o una clave distinta producen `IntegrityError`, nunca texto. `KEY_LOST` y `KEY_MISMATCH` no borran datos. El SQLite no tiene ruta en claro, y el WAL contiene solo texto cifrado.
- **Servidor:**
  - scrypt (N=2^17) con sal y comparación en tiempo constante;
  - hash ficticio contra la enumeración de usuarios;
  - tokens de 256 bits guardados como SHA-256, que expiran y se revocan;
  - aislamiento por organización en pull, push y GET (prueba de humo: la otra organización ve 0 de 9 registros);
  - 413, 415 y 400 con mensajes genéricos;
  - sin contaminación de prototipos: los ids no admiten `_`, se usan claves con prefijo y los objetos se copian por propagación;
  - sección crítica del push síncrona, sin `await` entre la comprobación y la escritura: idempotencia y versión atómicas;
  - escritura atómica (tmp + rename);
  - controles en `127.0.0.1:4001`, sin acceso por la IP de la LAN y 401/404 en el puerto público.
- **Arquitectura MVVM:** ninguna vista importa red, SQL ni criptografía (`sync-badge.tsx` solo importa tipos para su ViewModel). Los timers, listeners y `AbortController` se liberan en `detach`, y los resultados tardíos se descartan por generación.
- **PDF:**
  - DTO con lista de campos permitidos;
  - HTML escapado;
  - CSP `default-src 'none'`, sin recursos externos;
  - borrado al compartir, al salir y al arrancar.
- **Dominio:** el margen agregado es Σ utilidad / Σ venta; las monedas no se mezclan sin tasa explícita, y el panel no muestra tendencias inventadas (pruebas existentes).
- **Requisito de IA:** la especificación **no** exige una función de IA en la app. La IA aparece solo como herramienta de desarrollo limitada por la constitución y como auditor red-team. No se agregó IA.

## 4. Cambios realizados

| Archivo                                                                                                                        | Motivo                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `server/sync-server.js`                                                                                                        | V-01: `clientIp` usa la última entrada de `X-Forwarded-For`                     |
| `src/data/sync/sync-engine.ts`                                                                                                 | V-03: `isGatewayFailure` y `healthFailure`                                      |
| `src/ui/components/states.tsx`                                                                                                 | V-10: `catch` en el esqueleto                                                   |
| `app.json`                                                                                                                     | V-04: `userInterfaceStyle: dark`, `backgroundColor`, `versionCode: 1` explícito |
| `eas.json` (nuevo)                                                                                                             | V-02: perfil `preview` APK + `EXPO_PUBLIC_SYNC_URL`                             |
| `.easignore` (nuevo)                                                                                                           | V-06                                                                            |
| `src/data/__tests__/sync-server.test.ts`                                                                                       | 2 pruebas de regresión de V-01                                                  |
| `src/data/__tests__/sync-engine.test.ts`                                                                                       | 5 pruebas de regresión de V-03                                                  |
| `docs/SECURITY.md`, `docs/SYNC_SETUP.md`                                                                                       | V-01, V-03, V-05, inventario de metadatos                                       |
| `docs/FINAL_AUDIT.md`, `ANDROID_QA_CHECKLIST.md`, `DEMO_RUNBOOK.md`, `RELEASE_READINESS.md` (nuevos), `RUBRIC_TRACEABILITY.md` | Entregables de la auditoría                                                     |

No se instaló ninguna dependencia. No se tocaron datos del servidor ni bases locales.

## 5. Verificación después de los cambios (2026-12-03, Windows, Node 22.15)

| #   | Comando                                                                                                             | Resultado real                                                                                                                                                                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `npx tsc --noEmit`                                                                                                  | 0 errores                                                                                                                                                                                                                                                                                              |
| 2   | `npx eslint . --max-warnings=0`                                                                                     | 0 problemas                                                                                                                                                                                                                                                                                            |
| 3   | `npx jest --runInBand`                                                                                              | **21 suites, 272 pruebas, todas pasan** (265 + 7 nuevas). Las 7 nuevas fallaban antes de las correcciones (6 por los defectos y 1 que ya pasaba: el caso sin proxy de confianza)                                                                                                                       |
| 4   | `npx expo-doctor`                                                                                                   | 20/20                                                                                                                                                                                                                                                                                                  |
| 5   | `npx expo export --platform android`                                                                                | Hermes 3,6 MB, correcto                                                                                                                                                                                                                                                                                |
| 6   | `npx expo export --platform ios`                                                                                    | Hermes 3,3 MB, correcto                                                                                                                                                                                                                                                                                |
| 7   | Integración del backend aislada (puertos 4100/4101, copia temporal de `state.json`, usuarios sintéticos en memoria) | `/health` 200; pull sin token 401; control por el puerto público 401; 9 registros heredados visibles para `demo` (6 cotizaciones, 3 envíos) y 0 para otra organización; control no alcanzable por la IP de la LAN; login con `X-Forwarded-For` falsificado `401,401,401,429,429`                       |
| 8   | Revisión de diff y archivos sensibles                                                                               | `git diff --stat`: 8 archivos modificados + 7 nuevos; sin archivos sensibles                                                                                                                                                                                                                           |
| 9   | `npx expo config --type public` / `--type introspect`                                                               | Configuración resuelta; permisos y `allowBackup=false` según `RELEASE_READINESS.md` §1                                                                                                                                                                                                                 |
| 10  | Validación de EAS sin build remoto                                                                                  | `eas.json` válido para el CLI instalado (eas-cli 25.3.0, restricción `>= 16`). Subida simulada con `.easignore`: 0 sensibles. Export con la variable solo en el entorno: URL incrustada. **No** se ejecutó `eas build` ni `eas build:inspect` (requiere vincular el proyecto en los servidores de EAS) |
| —   | SHA-256 de `server/data/*` (después)                                                                                | Idéntico: 958dbf10932d…, 8b28c662ab69…                                                                                                                                                                                                                                                                 |

**Limitaciones:**

- Las pruebas usan SQLite real (`node:sqlite`) y AES-GCM de `node:crypto`, no los módulos nativos de expo-crypto, SecureStore ni la cámara.
- Nada se ejecutó en Android.

## 6. Verificación física pendiente

Todo lo de `docs/ANDROID_QA_CHECKLIST.md`. En particular:

- arranque independiente de Metro;
- KeyStore y AES nativos;
- arranque offline en frío;
- teclado (V-07) y compartir (V-08);
- cámara y permiso denegado;
- botón Atrás;
- rotación;
- caída y recuperación a través de ngrok.

## 7. Auditoría de entrega (2026-12-04)

**Base:** `main` @ `bce70cf`, igual a `origin/main`, árbol de trabajo limpio al empezar. Fase de documentación y verificación: **no** se modificó código de la app ni del servidor, no se instalaron dependencias y no se recompiló el APK.

### 7.1 Verificación reproducida

Windows 11, Node 22.15.0.

| Comando | Resultado real |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | Código de salida 0, sin errores |
| `npm run lint` (`expo lint`) | Código de salida 0, sin problemas |
| `npx jest --ci` | **21 suites, 272 pruebas, todas pasan** |
| `npx expo-doctor` | **20/20** comprobaciones |
| `eas build:view da0a5ca9-8219-451a-8005-2e82684018cf` (solo lectura) | `FINISHED`; Android; perfil `preview`; distribución `INTERNAL`; app 1.0.0 (versionCode 1); SDK 58.0.0; proyecto `beannie/velocity-mobile` (`09d70da4-…`, igual a `app.json`); commit `bce70cf`; terminado el 2026-12-04 05:34 UTC |

### 7.2 Higiene del repositorio y secretos

| Comprobación | Resultado |
|---|---|
| Archivos versionados con nombres sensibles (`.env`, `*.db`, `*.sqlite`, `*.pem`, `*.jks`, `server/data`) | Ninguno. Solo `.env.example`, una plantilla sin secretos |
| Archivos añadidos en todo el historial | Nunca se versionaron `.env.local`, bases de datos, `server/data/*`, keystores, APK ni AAB |
| Patrones de secretos en `git log -p --all` (claves privadas PEM, claves de AWS/GitHub/Google/OpenAI/Slack, authtoken, Bearer) | Sin coincidencias. Las únicas contraseñas son literales sintéticos de prueba en `sync-server.test.ts` |
| Archivos ignorados presentes en la copia local | `.env.local`, `server/data/`, `.expo/`, `expo-env.d.ts`: ignorados por `.gitignore` y excluidos de EAS por `.easignore` |
| Datos de clientes reales | No. El seed (`server/lib/seed.js`) es sintético (`Distribuidora Demo Norte`, `DEMO-Q-0001`, `isDemoData: true`) |
| Configuración pública en el repositorio | `eas.json` contiene la URL del túnel ngrok de demostración, que es configuración pública y no un secreto (también está en el APK). `app.json` contiene el `projectId` de EAS y el `owner`, que son identificadores públicos |
| `.gitignore` | Se añadieron patrones defensivos (`*.apk`, `*.aab`, `*.db*`, `*.sqlite*`, `coverage/`). No coinciden con ningún archivo versionado |
| Licencia | `LICENSE` es el texto MIT de la plantilla de Expo (Copyright 650 Industries). Le corresponde al autor decidir si lo conserva |

### 7.3 Evidencia de dispositivo

- El autor informa que la defensa en vivo (incluida la demostración de pérdida de red) se completó el 2026-12-04.
- `ANDROID_QA_CHECKLIST.md` **no tiene resultados registrados** y el repositorio no contiene capturas ni videos. Por eso los requisitos que dependen del dispositivo se mantienen como *no documentados en el repositorio* en `RUBRIC_TRACEABILITY.md`, sin inventar resultados.

### 7.4 Hallazgos abiertos (sin cambios desde §3)

- V-05: sin bloqueo propio de la app; aceptado.
- V-07 y V-08: teclado y compartir en Android, sin evidencia registrada.
- V-09: ícono genérico.
- V-11: metadatos en claro; aceptado.
- V-12, V-13 y V-14 a V-16: aceptados o abiertos, de severidad baja.
