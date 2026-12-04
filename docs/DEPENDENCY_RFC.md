# [DEPENDENCY RFC] Registro de dependencias — Velocity

Protocolo: CLAUDE.md §6 y especificación COP3655 §5.0. Expo SDK 58.1.1 · React Native 0.88.1.

Las versiones se instalaron con `npx expo install`, que elige versiones compatibles con el SDK. Para revertir una dependencia: `npm uninstall <pkg>` y quitar su plugin de `app.json`.

**Revisión del 2026-12-03:** se cambió a Expo Go. Quedan **sin dependencias nuevas**:
- se retiró SQLCipher (`useSQLCipher`);
- se desinstaló expo-dev-client;
- el cifrado de datos se hace con expo-crypto, que ya estaba aprobado (RFC-3).

| # | Paquete | Versión | Estado | Aprobado |
|---|---|---|---|---|
| 1 | expo-sqlite (sin SQLCipher) | ~58.0.18 | Instalado; plugin sin opciones | 2026-12-02, alcance revisado 2026-12-03 |
| 2 | expo-secure-store | ~58.0.3 | Instalado | 2026-12-02 |
| 3 | expo-crypto | ~58.0.9 | Instalado; ahora también AES-256-GCM | 2026-12-02, alcance revisado 2026-12-03 |
| 4 | expo-network | ~58.0.6 | Instalado | 2026-12-02 |
| 5 | expo-camera | ~58.0.14 | Instalado y en uso (evidencia de envíos) | 2026-12-02 |
| 6 | expo-dev-client | — | **Desinstalado** (no se necesita en Expo Go) | Retirado 2026-12-03 |
| 7 | jest-expo, jest, @types/jest (dev) | ~58.0.16 / ~30.5.2 / 30.0.0 | Instalado | 2026-12-02 |
| 8 | eslint, eslint-config-expo (dev) | ^9 / ~58.0.4 | Instalado | 2026-12-02 |
| 9 | @expo-google-fonts/inter | ~0.4.2 | Instalado; carga en tiempo de ejecución | 2026-12-02 |
| 10 | HTTP sin cifrar | — | Sin paquete; solo en desarrollo | Condicionado |
| 11 | expo-file-system | ~58.0.16 | Instalado como dependencia directa | 2026-12-03 |
| 12 | expo-print | ~58.0.9 | Instalado con `npx expo install` (Quote Studio) | 2026-12-03 |
| 13 | expo-sharing | ~58.0.24 | Instalado; **plugin de config retirado** de `app.json` | 2026-12-03 |

`@types/node` no se instaló. Las pruebas que usan `node:sqlite`, `node:crypto` y `node:http` lo referencian con `/// <reference types="node" />`, a partir de la copia que ya trae jest como dependencia transitiva. Así se evita contaminar los tipos globales de la app.

---

### RFC-1 · expo-sqlite (sin SQLCipher)
- **Para qué:** base local de cotizaciones, envíos, borradores, cola de sincronización y metadatos, con migraciones y transacciones reales (`withExclusiveTransactionAsync`).
- **Cambio del 2026-12-03:** SQLCipher no funciona en Expo Go. La confidencialidad pasa a la aplicación: la columna `payload` contiene AES-256-GCM (ver RFC-3). El archivo `.db` es un SQLite normal y **su contenido comercial es ilegible sin la clave**.
- **Queda en claro:** ids, versiones, fechas y estado de la cola. Está documentado en `ARCHITECTURE.md`.
- **Compatibilidad:** Expo Go en Android e iOS.
- **Permisos:** ninguno.
- **Pruebas:**
  - `local-store.test.ts`: volcado sin texto en claro y transacciones con rollback.
  - En el dispositivo, Perfil muestra un fragmento real de `payload`.

### RFC-2 · expo-secure-store
- **Para qué:** guardar la clave de datos AES-256, la clave de la bóveda de fotos y el token de la demo.
- **Respaldo:** Keychain en iOS y Android KeyStore, con `WHEN_UNLOCKED_THIS_DEVICE_ONLY`.
- **Configuración:** `configureAndroidBackup:false`, `android.allowBackup:false` y `faceIDPermission:false`.
- **Limitaciones reconocidas:**
  - Valores pequeños.
  - **No hay transacciones.** La atomicidad la da SQLite.
  - En Expo Go el almacén pertenece al contenedor de Expo Go.
- **Pérdida de clave:** `KEY_LOST`, sin borrar datos.

### RFC-3 · expo-crypto
- **Usos:**
  - `AESEncryptionKey.generate(AES256)`: clave generada con el CSPRNG nativo.
  - `aesEncryptAsync` / `aesDecryptAsync`: AES-GCM con nonce de 12 bytes generado por mensaje y etiqueta de 16 bytes (valores por defecto de la API), más AAD.
  - `randomUUID()` para los ids.
- **No hay criptografía propia.**
- **Verificación:**
  - La API se comprobó en los tipos de la versión instalada (58.0.9).
  - **Pendiente:** confirmar la ejecución en Expo Go. Si no está disponible, la app se bloquea con `ENCRYPTION_UNAVAILABLE` y no guarda nada sin cifrar.
- **Permisos:** ninguno.

### RFC-4 · expo-network
- Usa `addNetworkStateListener` y `getNetworkStateAsync`. Permiso: `ACCESS_NETWORK_STATE`.
- La disponibilidad real del servidor se confirma con su propio `/health`.

### RFC-5 · expo-camera
- **Para qué:** fotografiar la evidencia de entrega.
- **Permiso:** `CAMERA`, pedido en contexto con texto en español. Si se niega definitivamente, la app ofrece "Abrir ajustes".
- **Audio bloqueado:** `recordAudioAndroid:false` y `microphonePermission:false`.
- **Datos:**
  - Captura con `exif:false`, `quality 0.5` y límite de 3 MB.
  - El archivo temporal se cifra en la bóveda (AES-256-GCM, archivo propio) y se borra.
  - Al sincronizar solo viajan los metadatos.
  - Si el registro falla, se borra el cifrado huérfano.
- Las fotos **no** van en SecureStore porque no caben. Solo su clave va ahí.

### RFC-6 · expo-dev-client: retirado
Se desinstaló el 2026-12-03 al pasar a Expo Go.

### RFC-7 / RFC-8 · Herramientas de desarrollo
jest, jest-expo, @types/jest, eslint y eslint-config-expo. No entran en el binario.

### RFC-9 · @expo-google-fonts/inter
- **Integración:** `useFonts` en `src/app/_layout.tsx`, en tiempo de ejecución porque es compatible con Expo Go. Se importan solo 4 pesos (400, 500, 600, 700) por subruta.
- La pantalla de inicio se mantiene hasta que las fuentes cargan o fallan. Si fallan, se usa la fuente del sistema.
- **Licencia:** SIL OFL 1.1.
- **Verificación:** el bundle de Android incluye los 4 `.ttf`. **Pendiente:** ver Inter en pantalla.

### RFC-10 · HTTP sin cifrar (solo desarrollo)
- `resolveSyncServerConfig` rechaza `http:` fuera de `__DEV__`.
- En Expo Go la conexión con el servidor de la LAN depende de la configuración de red de Expo Go: cleartext en Android y ATS en iOS.
- **Pendiente:** verificarlo en el dispositivo. Si iOS lo bloquea, se pedirá aprobación para una alternativa. No se deshabilitará ningún control.

### RFC-11 · expo-file-system (aprobado el 2026-12-03)
- **Para qué:** la bóveda cifrada de evidencia (`Paths.document/evidence`) y borrar las capturas temporales de la cámara. Ya no se usa para revisar la cabecera de SQLCipher.
- **Alcance:** solo el sandbox de la app.
- **Compatibilidad:** módulo oficial del SDK 58. Funciona en Expo Go.
- **Licencia:** MIT.
- **Reversión:** `npm uninstall expo-file-system`. Implica perder la evidencia fotográfica.

### RFC-12 · expo-print (Quote Studio) — aprobado e instalado el 2026-12-03
- **Versión propuesta:** ~58.0.9, la del SDK 58 según `expo/bundledNativeModules.json`.
- **Para qué:** convertir en PDF A4 la plantilla HTML de la cotización comercial con `printToFileAsync({ html })`, localmente y sin conexión.
- **Alternativas:**
  - No instalarla: solo habría vista previa en pantalla, sin PDF.
  - `react-native-html-to-pdf`: es de terceros y no funciona en Expo Go.
  - Generar el PDF en el servidor: requiere conexión y saca los datos del dispositivo.
- **Compatibilidad:** módulo oficial del SDK. Está incluido en Expo Go para iOS (WKWebView) y Android (WebView + PrintManager).
- **Permisos:** ninguno.
- **Datos que procesa:** solo el DTO comercial con su lista explícita de campos permitidos. Nunca procesa costos, utilidad, margen, markup, tokens ni metadatos de sincronización.
- **Superficie de ataque:** el HTML se renderiza en un WebView. Para mitigarlo:
  - todo texto ingresado por el usuario se escapa;
  - no hay scripts ni recursos externos (CSS en línea, fuentes del sistema).
- **Riesgo:** el PDF resultante es un archivo **en claro** en la caché de la app. Para mitigarlo:
  - se borra al terminar de compartir o al salir de la pantalla;
  - en cada arranque se limpian los PDF que hayan quedado;
  - la app advierte que compartir crea una copia fuera del almacenamiento protegido.
- **Impacto:** no añade código nativo en Expo Go. Licencia MIT.
- **Reversión:** `npm uninstall expo-print`. Se conservaría la vista previa comercial.
- **Pruebas de aceptación:**
  - Pruebas unitarias del DTO y del HTML: exclusión de datos internos, escape y totales.
  - En el iPhone: generar el PDF en modo avión, abrirlo y comprobar que no aparecen costos ni margen.

### RFC-13 · expo-sharing (Quote Studio) — aprobado e instalado el 2026-12-03
- **Nota de instalación:** `npx expo install` añadió `"expo-sharing"` a los plugins de `app.json`. Ese plugin configura la recepción de archivos compartidos *hacia* la app (extensión de compartir). Velocity solo comparte hacia afuera, así que se retiró para no ampliar la superficie de ataque.
- **Versión propuesta:** ~58.0.24.
- **Para qué:** abrir el menú nativo de compartir (`shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' })`).
- **Alternativas:**
  - `Share` de React Native: en Android no comparte archivos.
  - No instalarla: el PDF no podría salir del dispositivo.
- **Compatibilidad:** módulo oficial del SDK 58, incluido en Expo Go para iOS y Android.
- **Permisos:** ninguno. En Android usa el FileProvider de Expo con permiso de lectura temporal.
- **Riesgo:** el destinatario recibe una copia fuera del control de Velocity. Por eso la app advierte antes de compartir y el documento solo contiene datos destinados al cliente.
- **Licencia:** MIT.
- **Reversión:** `npm uninstall expo-sharing`.
- **Prueba de aceptación:** compartir el PDF desde el iPhone (por ejemplo, "Guardar en Archivos") y comprobar que el archivo temporal desaparece de la caché.

### RFC-14 · Selector de fecha del Quote Builder: no se instala ninguna dependencia (decisión del 2026-12-03)
- **Necesidad:** reemplazar la escritura manual de fechas (emisión, vigencia y fecha de la tasa) por un calendario.
- **Alternativas evaluadas:**
  1. **`@react-native-community/datetimepicker`:** dependencia nueva con código nativo. Es compatible con Expo SDK 58 y con Expo Go, pero devuelve un `Date` de JS. Convertirlo a una fecha sin hora depende de la zona horaria del dispositivo, y ese es precisamente el error de UTC que se quiere evitar. Además, el selector de Android se ve distinto del de iOS y no admite atajos ni el tema oscuro propio. **No se instala.**
  2. **`@expo/ui` `DatePicker`:** ya está en `package.json` (plantilla), pero figura como *sin uso* y su revisión quedó para la Fase 4. También trabaja con `Date`. **No se usa.**
  3. **Calendario en JavaScript puro:** elegido. Trabaja sobre cadenas `AAAA-MM-DD`. Está en `ui/components/calendar.tsx` y `domain/dates.ts`.
- **Impacto:**
  - no hay permisos, código nativo ni cambios en la cadena de suministro;
  - funciona en Expo Go, iOS y Android;
  - tamaño del bundle: el export de Android pasó de 3,5 a 3,6 MB, sumando todo el Quote Builder.
- **Pruebas de aceptación:** `dates.test.ts` (años bisiestos, cambios de mes y año, Managua comparado con `Intl`) y la lista de verificación en dispositivo de `docs/QUOTE_BUILDER.md` §7.
- **Reversión:** sustituir `CalendarSheet` por un selector nativo, previa aprobación de un RFC.
- **Hojas inferiores:** se implementan con el `Modal` de React Native, sin `@gorhom/bottom-sheet` ni `@expo/ui` `BottomSheet`. No hay dependencias nuevas.

### Infraestructura externa de desarrollo (no son dependencias de la app)
- **ngrok (agente de túnel HTTPS):** se instala en la PC del desarrollador, no en el proyecto ni en el bundle.
  - Lo instala y configura el usuario en su PC (`docs/SYNC_SETUP.md`). Para la entrega se usa un dominio fijo, declarado en `eas.json`.
  - **Riesgo:** publica el puerto 4000 en Internet. Por eso solo se usa después de añadir autenticación y autorización, y nunca se tunela el puerto de control 4001.
  - **Reversión:** detener el agente.
- **@expo/ngrok:** Expo lo pide al usar `expo start --tunnel` para Metro. Es una herramienta de desarrollo de Expo, opcional; la alternativa es `--lan`.
- **Servidor de sincronización (Fase 1, 2026-12-03):** sin dependencias nuevas. Hash de contraseñas con `scrypt` de `node:crypto` (módulo integrado de Node, revisado y mantenido por el proyecto Node.js). Se descartaron `bcrypt` y `argon2`, porque requieren compilación nativa o paquetes de terceros.

### No solicitado: react-native-svg
Los gráficos se dibujan con `View`: barras y una barra segmentada proporcional. Así no se añade una dependencia nativa.

## Inventario de dependencias existentes (plantilla)
- **En uso:** expo, expo-router, react, react-native, react-native-screens, react-native-safe-area-context, expo-splash-screen, expo-status-bar, expo-font, expo-constants, expo-linking, expo-file-system y expo-symbols (íconos: SF Symbols en iOS, Material Symbols en Android; ya estaba en la plantilla).
- **Sin uso:** @expo/ui, expo-glass-effect, expo-image (descartada para la galería por su caché en disco), expo-web-browser, expo-device, expo-system-ui, react-native-web, react-dom, reanimated, gesture-handler y worklets.
  - **Estado de entrega (2026-12-04):** siguen sin uso; ningún archivo de `src/` los importa.
  - No se retiraron para no cambiar la configuración del APK ya compilado.
  - Retirarlos queda como limpieza posterior, con `npm uninstall`, `npx expo-doctor` y una nueva compilación.
  - `expo-linking` y `expo-constants` no se importan directamente: los requiere `expo-router`.

## Skills
- **frontend-design:** origen `anthropics/skills`, hash fijado en `skills-lock.json`. Es solo guía de diseño, subordinada a CLAUDE.md.
- **Plugin expo@claude-plugins-official:** skills de referencia. El servidor MCP de Expo no está autorizado y no se usa.
