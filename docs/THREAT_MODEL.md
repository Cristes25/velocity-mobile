# Modelo de amenazas — Velocity

**Fecha:** 2026-12-04 (consolidación para la entrega). **Base:** `main` @ `bce70cf`, la misma confirmación del APK `da0a5ca9-8219-451a-8005-2e82684018cf`.
**Alcance:** aplicación móvil (APK de Android y Expo Go), almacenamiento local, sincronización y servidor de **demostración**.
**Fuentes:** este documento resume y enlaza `SECURITY.md` (controles detallados e inventario de metadatos) y `FINAL_AUDIT.md` (hallazgos V-01 a V-16). Si hay diferencias, mandan esos documentos y el código.

> No se promete protección absoluta contra la ingeniería inversa ni contra un atacante con el dispositivo desbloqueado o con privilegios de root.

## 1. Activos

| Activo | Dónde vive | Sensibilidad |
|---|---|---|
| Cotizaciones (costos, precios, utilidad, margen, cliente, notas internas) | SQLite `quotes.payload`, `drafts.payload`, `sync_outbox.payload` | Alta (información comercial) |
| Envíos y eventos | SQLite `shipments.payload` | Media |
| Fotografías de evidencia | `Paths.document/evidence/<id>.bin` | Media |
| Clave de datos y clave de la bóveda | SecureStore (`vel.data.key.v1`, `vel.vault.key.v1`) | Crítica |
| Token de sesión | SecureStore (`vel.session.token.v1`) | Alta |
| Contraseñas de usuarios | Servidor: `server/data/users.json` (solo hash scrypt) | Alta |
| Registros sincronizados | Servidor: `server/data/state.json` (**sin cifrar en reposo**) | Alta en un entorno real; aquí son datos sintéticos |
| PDF comercial | Caché temporal `quote-exports/` (en claro) | Media (solo datos para el cliente) |

## 2. Adversarios considerados

1. **Ladrón del teléfono bloqueado.**
2. **Persona con el teléfono desbloqueado** (compañero, robo oportunista).
3. **Atacante con una copia de los archivos de la app** (respaldo, root, extracción forense).
4. **Analista del APK** (ingeniería inversa del binario y del bundle).
5. **Atacante en Internet** contra el túnel ngrok y la API.
6. **Atacante en la red** (Wi-Fi pública).
7. **App maliciosa en el dispositivo** que dispara deep links o intents.

## 3. Amenazas, mitigaciones y riesgo residual

### 3.1 Robo de datos locales (rúbrica: *local data theft*)

| Amenaza | Mitigación implementada | Evidencia | Riesgo residual |
|---|---|---|---|
| Copia del archivo `velocity.db` (root, forense) | Cada carga comercial va cifrada con AES-256-GCM, con AAD `tabla:id` (`src/infrastructure/security/data-cipher.ts`, `src/data/local-store.ts`). La clave está solo en KeyStore/Keychain | `local-store.test.ts`: el volcado de tablas no contiene texto en claro; detecta manipulación e intercambio de filas | Metadatos en claro (ids, versiones, fechas, estado de la cola, vínculo envío↔cotización, longitud). Inventario en `SECURITY.md`. **La base no está cifrada completa (sin SQLCipher)** |
| Copia de seguridad de Android (`adb backup`, nube) | `android.allowBackup=false`, `configureAndroidBackup:false` (`app.json`) | Introspección del manifiesto (`RELEASE_READINESS.md` §1) | — |
| Robo del teléfono **bloqueado** | Claves con `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (`src/infrastructure/storage/secure-kv.ts`): ilegibles con el equipo bloqueado y nunca migradas a otro dispositivo | Revisión de código | Depende de la solidez del bloqueo del sistema |
| Persona con el teléfono **desbloqueado** | Ninguna propia de la app | — | **Puede abrir Velocity y leer los datos locales, con o sin sesión (V-05, aceptado).** Cerrarlo requiere `expo-local-authentication` y un [DEPENDENCY RFC] |
| Fotos de evidencia en la galería o en claro | Captura con `exif:false`; el temporal se cifra en la bóveda y se borra en `finally`; la galería descifra solo en memoria con `Image` de React Native (sin caché en disco) | `evidence-camera-view-model.test.ts` | La foto existe en claro unos instantes antes del cifrado |
| PDF comercial en claro | DTO con lista de campos permitidos; borrado al compartir, al salir y al arrancar (`purgeAll`) | `commercial-quote.test.ts`, `presentation.test.ts` | Un PDF compartido queda fuera del control de Velocity (V-08: momento del borrado en Android no verificado en el repositorio) |
| Pérdida o cambio de clave | Arranque que falla cerrado: `KEYSTORE_UNAVAILABLE`, `ENCRYPTION_UNAVAILABLE`, `KEY_LOST`, `KEY_MISMATCH`; **nunca** se borran datos ni se usa una ruta sin cifrar (`src/infrastructure/db/database.ts`) | `local-store.test.ts` | La bóveda de fotos no tiene un estado `KEY_LOST` propio (V-13) |

### 3.2 Ingeniería inversa del binario (rúbrica: *binary reverse-engineering*)

| Amenaza | Mitigación implementada | Riesgo residual |
|---|---|---|
| Extraer secretos de API del APK | **No hay secretos en el cliente.** La única variable de compilación es `EXPO_PUBLIC_SYNC_URL`, una URL pública que se rechaza si lleva credenciales (`src/infrastructure/network/config.ts`). Las credenciales viven en el servidor (enrutamiento dinámico por proxy, especificación §4.0) | La URL del túnel es visible en el APK (no es un secreto) |
| Extraer claves de cifrado | Las claves se generan en el dispositivo con el CSPRNG nativo y solo viven en KeyStore/Keychain. No hay claves en el código, el bundle ni el repositorio | — |
| Leer o modificar la lógica de negocio | El JavaScript se distribuye como bytecode Hermes | El bytecode Hermes **no es ofuscación** y puede descompilarse. No se configuró minificación R8/ProGuard (no hay `expo-build-properties`). La autorización la aplica el servidor, no la interfaz |
| App reempaquetada | Firma del APK con el keystore administrado por EAS | Sin detección de integridad en tiempo de ejecución ni de root |

**Barrido de secretos (2026-12-04):** archivos versionados e historial completo de Git (`git log -p --all`) sin claves privadas, tokens, authtoken de ngrok ni contraseñas reales. Las únicas contraseñas son sintéticas y aparecen en pruebas en memoria. `server/data/`, `.env.local` y las bases locales nunca se versionaron. Ver `FINAL_AUDIT.md` §7.

### 3.3 Deep links e intents (especificación §4.0)

| Amenaza | Mitigación implementada | Evidencia |
|---|---|---|
| `velocity://quote/<id>` con recorrido de rutas o inyección | Todo `[id]` se valida con `/^[A-Za-z0-9-]{1,64}$/` en cada ViewModel antes de cualquier consulta (`quote-detail`, `quote-editor`, `quote-studio`, `shipment-detail`, `evidence-camera`), y también en los repositorios y en la bóveda | `quote-editor-view-model.test.ts` rechaza `../../etc` |
| Abrir el editor por deep link | El borrador solo se guarda si el usuario modificó el formulario (`dirty`) | Revisión de código (`quote-editor-view-model.ts`) |
| Componentes exportados | Una sola actividad exportada (introspección del manifiesto en la auditoría final, `RUBRIC_TRACEABILITY.md`) | No se inspeccionó el APK compilado |

### 3.4 API y servidor de demostración

| Amenaza | Mitigación | Riesgo residual |
|---|---|---|
| Fuerza bruta y rociado de contraseñas | scrypt N=2¹⁷; 10 intentos por IP y 5 fallos por cuenta cada 15 min; `TRUST_PROXY` usa la **última** entrada de `X-Forwarded-For` (V-01 corregido) | Límites en memoria; bloqueo dirigido de una cuenta (V-14, aceptado) |
| Enumeración de usuarios | Hash ficticio y respuesta idéntica | — |
| Robo de `users.json` / `state.json` | Solo hashes de contraseñas y de tokens | **Los registros de negocio del servidor no están cifrados en reposo** (aceptable solo para datos sintéticos de demostración) |
| Acceso entre organizaciones | `orgId` por registro; 403 al escribir, 404 al leer | El cursor global revela el volumen de cambios (V-16) |
| Controles de demostración expuestos | Puerto 4001 ligado a loopback y no tunelado | — |
| Cuerpos grandes o malformados | 64 KB (413), JSON obligatorio (415), validación de forma | — |

### 3.5 Red

| Amenaza | Mitigación | Riesgo residual |
|---|---|---|
| Interceptación o MITM | HTTPS obligatorio hacia hosts públicos; HTTP solo con `__DEV__` y a IPs privadas; el manifiesto de release no habilita tráfico en claro | Sin certificate pinning. TLS termina en ngrok; el tramo ngrok→servidor es loopback en la misma PC |
| Token robado | Expira en 8 h, revocable con logout, guardado solo como hash en el servidor | Sin vinculación criptográfica del token al dispositivo |

## 4. Fuera de alcance

- Dispositivos con root o jailbreak y atacantes con acceso de depuración.
- Malware con privilegios de accesibilidad o capturas de pantalla.
- Producción real: proveedor de identidad, base de datos administrada, cifrado del servidor en reposo, copias de seguridad, monitoreo y pinning.

## 5. Recomendaciones posteriores a la entrega

1. Bloqueo local con biometría o PIN (`expo-local-authentication`, previo RFC) → cierra V-05.
2. Cifrado en reposo del almacenamiento del servidor o un backend administrado.
3. R8/ProGuard (`expo-build-properties`, previo RFC) y detección básica de root o integridad, sin presentarlas como protección absoluta.
4. Estado `KEY_LOST` explícito para la bóveda de evidencia (V-13) y aviso al omitir cambios inválidos en el pull (V-12).
