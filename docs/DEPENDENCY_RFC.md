# [DEPENDENCY RFC] Registro de dependencias — Velocity

Protocolo: CLAUDE.md §6 y especificación COP3655 §5.0. Expo SDK 58.1.1 · React Native 0.88.1.
Las versiones se instalaron con `npx expo install`, que elige versiones compatibles con el SDK. Para revertir cualquier dependencia: `npm uninstall <pkg>`, quitar su plugin de `app.json` y volver a compilar el Development Build.

| # | Paquete | Versión | Estado | Aprobado |
|---|---|---|---|---|
| 1 | expo-sqlite (+ `useSQLCipher`) | ~58.0.18 | Instalado | 2026-12-02 |
| 2 | expo-secure-store | ~58.0.3 | Instalado | 2026-12-02 |
| 3 | expo-crypto | ~58.0.9 | Instalado | 2026-12-02 |
| 4 | expo-network | ~58.0.6 | Instalado | 2026-12-02 |
| 5 | expo-camera | ~58.0.14 | Instalado; plugin configurado; aún sin uso en el código | 2026-12-02 |
| 6 | expo-dev-client | ~58.0.22 | Instalado | 2026-12-02 |
| 7 | jest-expo, jest, @types/jest (dev) | ~58.0.16 / ~30.5.2 / 30.0.0 | Instalado | 2026-12-02 |
| 8 | eslint, eslint-config-expo (dev) | ^9 / ~58.0.4 | Instalado (lo instala `expo lint`) | 2026-12-02 |
| 9 | @expo-google-fonts/inter | ~0.4.2 | Instalado y aprobado con condición | 2026-12-02 |
| 10 | expo-build-properties (HTTP sin cifrar) | — | **No instalado.** Condicionado, solo para desarrollo | Pendiente |
| 11 | expo-file-system (declararlo como dependencia directa) | ~58.0.16 | Ya viene en el binario como dependencia de `expo`; se importa para verificar la cabecera del `.db`. Declararlo en package.json no cambia el binario | **Pendiente** |

---

### RFC-1 · expo-sqlite con SQLCipher
- **Para qué:** base de datos local cifrada para cotizaciones, envíos, la cola de sincronización y la evidencia fotográfica.
- **Alternativas descartadas:**
  - op-sqlite: es una dependencia de terceros.
  - SQLite sin cifrar: no se permite.
  - AsyncStorage o MMKV: guardan clave-valor sin cifrado verificable.
- **Compatibilidad:** Android e iOS. Funciona **solo en Development Build o Release; no funciona en Expo Go.**
- **Permisos del sistema:** ninguno.
- **Riesgo:** si el binario no incluye SQLCipher, `PRAGMA key` no hace nada y no da error.
  - *Mitigación:* la app consulta `PRAGMA cipher_version` antes de usar la clave y se niega a abrir la base si no responde (código `ENCRYPTION_UNAVAILABLE`).
  - Además comprueba que el archivo en disco no empieza con la cabecera `SQLite format 3`.
- **Impacto:** binario algo más grande y una compilación nativa extra (OpenSSL/SQLCipher). Licencia BSD.
- **Pruebas de aceptación:**
  - (a) En Expo Go, la app muestra `ENCRYPTION_UNAVAILABLE`.
  - (b) En el Dev Build, Perfil muestra la versión de SQLCipher y "Cifrado en disco".
  - (c) El `.db` extraído con `adb` no se abre con `sqlite3`.

### RFC-2 · expo-secure-store
- **Para qué:** guardar la clave de la base (256 bits) y, más adelante, el token de la demo.
- **Respaldo nativo:** Android KeyStore (SharedPreferences cifradas) y Keychain en iOS. Se usa `WHEN_UNLOCKED_THIS_DEVICE_ONLY`.
- **Configuración:** `configureAndroidBackup:false` junto con `android.allowBackup:false`, para que la clave no viaje en copias de seguridad. `faceIDPermission:false`.
- **Riesgos:**
  - En Android la clave se pierde al desinstalar la app; como los datos también se pierden, es consistente.
  - Si se pierde la clave y la base existe, la app **no borra** los datos: muestra `KEY_LOST`.
- **Pruebas:** reiniciar la app conserva el acceso; nada en el bundle ni en los logs contiene la clave.

### RFC-3 · expo-crypto
- `getRandomBytesAsync(32)` da una fuente criptográficamente segura para la clave, y `randomUUID()` genera los IDs de operación.
- No usa permisos. Funciona en Expo Go.

### RFC-4 · expo-network
- `addNetworkStateListener` y `getNetworkStateAsync`.
- **Permiso:** `ACCESS_NETWORK_STATE`.
- **Limitación:** en iOS, `isInternetReachable` vale lo mismo que `isConnected`. Por eso la sincronización comprueba el servidor con su propio `/health`.
- **Alternativa descartada:** `@react-native-community/netinfo`, porque es de terceros y esto cubre lo necesario.

### RFC-5 · expo-camera
- **Para qué:** fotografiar la evidencia de entrega.
- **Permiso:** `CAMERA` con texto en español.
- **Audio bloqueado:** `recordAudioAndroid:false`, `microphonePermission:false` y `RECORD_AUDIO` en `blockedPermissions`.
- **Datos:** la foto se toma sin EXIF, se guarda como BLOB dentro de la base cifrada y se borra el archivo temporal.
- **Si se niega el permiso:** la app muestra un mensaje que explica el uso y ofrece reintentar.
- **Pruebas:** permiso negado, permiso concedido, y comprobar que no quedan imágenes en caché.

### RFC-6 · expo-dev-client
- Development Build, necesario para SQLCipher.
- Solo afecta al build de desarrollo; el Release no incluye el menú de desarrollo.

### RFC-7 · jest-expo, jest, @types/jest (solo desarrollo)
- **Para qué:** pruebas del dominio (dinero, márgenes), de los ViewModels y de la cola de sincronización.
- No entran en el binario. El riesgo es solo de cadena de suministro en desarrollo.

### RFC-8 · eslint, eslint-config-expo (solo desarrollo)
- Lint oficial de Expo. No entra en el binario.

### RFC-9 · @expo-google-fonts/inter (aprobado con condición)
- **Dependencias:** usa `expo-font`, que ya estaba en la plantilla. No añade dependencias en tiempo de ejecución.
- **Licencia:** SIL Open Font License 1.1 (`LICENSE_FONT` en el paquete).
- **Integración:** el config plugin de `expo-font` **incrusta en el binario** 4 pesos (400, 500, 600 y 700). No hay carga en tiempo de ejecución ni pantalla de espera.
  - En Android la familia se resuelve por nombre de archivo (`Inter_600SemiBold`, etc.).
- **Fallback:** la fuente del sistema en Expo Go, iOS o web.
- **Verificación pendiente:** que Inter se vea en el Dev Build de Android.

### RFC-10 · HTTP sin cifrar (condicionado, NO instalado)
- **Regla:** el HTTP sin cifrar está **prohibido en producción**.
  - `resolveSyncServerConfig` rechaza `http:` cuando `__DEV__` es falso.
  - El manifiesto principal no declara `usesCleartextTraffic`. Con targetSdk 36 queda en `false` por defecto.
- **Pendiente:** tras el primer prebuild, comprobar si el manifiesto de *debug* ya permite HTTP sin cifrar para hablar con `10.0.2.2`.
  - Si no lo permite, se pedirá aprobación para usar `adb reverse` (sin dependencias) o un network security config limitado a debug.

## Inventario de dependencias existentes (plantilla)
- **En uso por Velocity:** expo, expo-router, react, react-native, react-native-screens, react-native-safe-area-context, expo-splash-screen, expo-status-bar, expo-font, expo-file-system (transitiva de expo; se usa para verificar la cabecera de la base), expo-constants, expo-linking.
- **Sin uso actual:** @expo/ui, expo-glass-effect, expo-image, expo-symbols, expo-web-browser, expo-device, expo-system-ui, react-native-web, react-dom, reanimated, gesture-handler, worklets.
  - Se dejan para no romper los peer deps de expo-router. Se revisarán en la Fase 4.

## Skills
- **frontend-design:** origen `anthropics/skills`, hash fijado en `skills-lock.json`. Instrucciones revisadas: solo guía de diseño, subordinada a CLAUDE.md.
- **Plugin expo@claude-plugins-official:** skills de referencia de Expo. El servidor MCP de Expo no está autorizado y no se usa.
