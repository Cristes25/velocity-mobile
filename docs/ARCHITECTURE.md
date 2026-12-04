# Arquitectura — Velocity

MVVM reactivo con Repository Pattern, offline-first. Expo SDK 58, Expo Router (`src/app/`), TypeScript estricto.
**Entorno de desarrollo: Expo Go en Android e iOS** (sin Development Build ni emulador; decisión del 2026-12-03).
**Entrega:** APK independiente de Android compilado con EAS Build, perfil `preview`, aprobado en la auditoría final (build `da0a5ca9-8219-451a-8005-2e82684018cf`, commit `bce70cf`; ver `RELEASE_READINESS.md`). El código es el mismo en ambos entornos.

## Decisión de almacenamiento protegido (2026-12-03)

| Qué | Dónde | Protección |
|---|---|---|
| Cotizaciones, envíos, borradores, cola de sincronización | Expo SQLite (`velocity.db`, **sin SQLCipher**) | Columna `payload` = AES-256-GCM (expo-crypto). AAD = `"<tabla>:<id>"` |
| Clave de datos AES-256 | Expo SecureStore `vel.data.key.v1` | Keychain (iOS) / Android KeyStore, `WHEN_UNLOCKED_THIS_DEVICE_ONLY` |
| Fotografías de evidencia | Archivo `Paths.document/evidence/<id>.bin` | AES-256-GCM, clave propia `vel.vault.key.v1` en SecureStore, AAD = id |
| Token de sesión de demostración | SecureStore `vel.session.token.v1` | Keychain / KeyStore |

Por qué así:
- SQLCipher no funciona en Expo Go.
- SecureStore no sirve como base de datos: tiene límites de tamaño y **no ofrece transacciones SQL**.
- Las fotos no caben en SecureStore, así que van a un archivo cifrado y solo la clave vive en SecureStore.

La atomicidad la dan las transacciones de SQLite (`withExclusiveTransactionAsync`). SecureStore solo guarda claves y el token.

**Quedan en claro** (necesarios para consultas y sincronización, sin contenido comercial):
- `id` (UUID), `version`, `synced_version`, `updated_at`;
- y en la cola: estado, intentos, `seq`, fechas.

El tamaño del cifrado revela aproximadamente la longitud de cada registro.

**Criptografía:** sin algoritmos propios. Se usa `aesEncryptAsync` / `aesDecryptAsync` de expo-crypto 58.0.9, que implementa AES-GCM nativo con etiqueta de 16 bytes y nonce aleatorio por mensaje.

## Capas y dependencias permitidas

```
View (src/app, features/*/*-screen.tsx, ui/)      solo presentación, eventos, accesibilidad
   │  useViewModel()  ← useSyncExternalStore
ViewModel (features/*/*-view-model.ts, core/)     estado, comandos, validación, ciclo de vida
   │  interfaces (data/repositories/contracts.ts)
Repository (data/)                                LocalStore + repositorios locales + SyncEngine
   │
Infrastructure (infrastructure/)                  SQLite, cifrado, SecureStore, HTTP, conectividad, bóveda de fotos
Domain (domain/)                                  entidades y cálculos puros (Money, servicios logísticos, motor de precios, validación, métricas)
```

- Las vistas no importan `infrastructure/`, `expo-sqlite` ni `fetch`. Se comprobó con `grep` sobre `src/app`, `src/features/**/*.tsx` y `src/ui` (2026-12-03).
- `app-shell/services.ts` es la única raíz de composición.
- `HttpClient` es el único módulo con I/O de red. Nunca lanza: devuelve `Result`, y el SyncEngine conserva los datos locales ante cualquier fallo (regla 2).

## Arranque y fallos de clave
`app-shell/bootstrap-view-model.ts` → `infrastructure/db/database.ts`:
1. Comprueba que SecureStore está disponible. Si no: `KEYSTORE_UNAVAILABLE`, con opción de reintentar.
2. Abre `velocity.db`, activa `foreign_keys` y WAL, y aplica las migraciones (`PRAGMA user_version`).
3. Lee la clave:
   - Si no hay clave ni canario: genera una clave AES-256 con el CSPRNG nativo, la guarda, la relee para confirmar que persistió y cifra el canario `key_check`.
   - Si no hay clave pero sí hay canario: `KEY_LOST`. **Los datos no se borran.**
   - Si el canario no se descifra: `KEY_MISMATCH`.
   - Si el cifrado AES-GCM no está disponible: `ENCRYPTION_UNAVAILABLE`.
4. No existe un modo sin cifrado.

## ViewModel y ciclo de vida (regla 4)
- `core/view-model.ts` gestiona el ciclo:
  - `attach()` al montar la vista.
  - `detach()` al salir: aborta el `AbortController`, ejecuta las limpiezas registradas con `track()` e invalida la generación con `beginRun().isCurrent()`, así los resultados tardíos se descartan.
- `core/use-view-model.ts` crea el ViewModel una vez, se suscribe con `useSyncExternalStore` y llama a `detach` en el cleanup.
- **Borradores (`QuoteEditorViewModel`):**
  - Autoguardado cifrado tras 600 ms sin escribir.
  - Se fuerza el guardado al pasar a segundo plano (`AppState`) y al salir de la pantalla.
  - Al volver se ofrece recuperar el borrador o descartarlo.
- **Galería de evidencia:** descifra las fotos solo en memoria (data URI) y las libera al salir. Usa `Image` de React Native y no `expo-image`, para que el caché en disco no guarde imágenes descifradas.
- **Rotación:** `orientation: default`. El estado vive en ViewModels y SQLite, y el ancho máximo es de 760 dp.

## Máquina de estados de pantalla
`ScreenState<T> = loading | success(data) | offline(data) | error(message, retryable)`.
- `LocalDataViewModel` siempre lee de SQLite y recarga ante cambios locales (`ChangeBus`) y de conectividad.
- `LocalStateScreen` dibuja los cuatro estados igual en todas las pantallas.
- El estado de sincronización es independiente: `SyncIndicator` compacto en la cabecera de cada pestaña y detalle en Perfil.
- `describeSync` (`features/shared/sync-status.ts`, función pura con pruebas) distingue siempre: *sin conexión* (el dispositivo no tiene red), *servidor caído* (hay red pero `/health` no responde), *sincronizando*, *pendientes*, *sin servidor configurado* y *por revisar* (fallidas o conflictos).

## Grafo de navegación
```
_layout (arranque + fuentes) ─ Stack
├── (tabs) Tabs + barra JS propia: index (Inicio) · quotes · shipments · profile
├── analytics                → análisis (desde Inicio)
├── quote/new                → editor
├── quote/[id]               → detalle ─► quote/[id]/edit (solo borrador)
│                                       ├► quote/[id]/preview (Quote Studio: vista comercial y PDF)
│                                       └► Crear envío ─► shipment/[id]
├── shipment/[id]            → detalle ─► shipment/[id]/camera (modal a pantalla completa)
└── +not-found
```
La barra de pestañas es un componente JS (`VelocityTabBar`) en lugar de `NativeTabs`: se dibuja **debajo** del contenido (no tapa botones como "Nueva cotización"), administra el inset inferior y se ve igual en iOS y Android dentro de Expo Go.

Los parámetros `[id]` se validan en el ViewModel con `/^[A-Za-z0-9-]{1,64}$/` antes de cualquier consulta. Así se cubren los deep links `velocity://quote/<id>`.

## Offline y sincronización
- **Escritura:** el cambio de entidad y la fila en `sync_outbox` van en una sola transacción. El ID de la operación es un UUID que también sirve de `Idempotency-Key`. Se guardan `baseVersion` y `version`.
- **SyncEngine** (`data/sync/sync-engine.ts`):
  - Disparadores: reconexión, regreso a primer plano, cambio local y botón manual.
  - Una sola ejecución a la vez: las peticiones que llegan durante una ejecución se agrupan en un ciclo adicional y comparten la misma promesa.
  - En cada ciclo: `/health` (4 s de timeout), luego la sesión del propietario del dispositivo (SecureStore; sin sesión válida → `auth_required`, sin transmitir), después el envío de cambios (push) y la descarga por cursor (pull).
  - Fases diferenciadas: `offline`, `server_unreachable`, `timeout`, `auth_required`, `server_error`, `syncing`, `idle` (todo confirmado por el servidor) y `error`. Ver `docs/SECURITY.md`.
  - Si el envío falla, se reintenta con backoff hasta 5 veces y luego la operación queda como `failed`, visible en Perfil.
  - Un 409 deja la operación en `conflict`. El usuario elige "Conservar la mía" (rebase) o "Usar la del servidor". Nunca se descarta en silencio.
- **Inicio de sesión:** `AuthService` (`data/sync/auth-service.ts`) llama a `POST /auth/login` y guarda la sesión en SecureStore. `SessionViewModel` y `SessionCard` en Perfil son la vista: ni la vista ni el ViewModel tocan la red directamente.
- **Servidor de desarrollo** `server/sync-server.js` (`npm run sync-server`, usuarios con `npm run users`):
  - Node sin dependencias, con persistencia JSON atómica en `server/data/`.
  - Autenticación real (scrypt + tokens con expiración, guardados como hash), autorización por organización, validación, límites de tamaño y de tasa. Detalle en `docs/SECURITY.md`.
  - Escucha por defecto en `127.0.0.1:4000` y se publica con un túnel HTTPS de ngrok (`docs/SYNC_SETUP.md`). Los controles `/demo/outage` y `/demo/touch` están en otro puerto ligado a loopback (`4001`), que no se tunela.
  - Es infraestructura **de desarrollo, no de producción**: requiere que la PC y el túnel estén encendidos.
  - **La URL del servidor es independiente de Metro.** Antes se derivaba del host de Metro; con `--tunnel` eso producía `xxx.exp.direct:4000`, un host que solo reenvía Metro, y la sincronización nunca llegaba. Ahora se exige `EXPO_PUBLIC_SYNC_URL` explícita (`.env.local`, ver `.env.example`). Sin ella la sincronización queda *desactivada* y la app funciona solo con datos locales.
  - `resolveSyncServerConfig` acepta solo http/https, rechaza credenciales en la URL y permite HTTP sin cifrar únicamente en desarrollo y hacia hosts privados (LAN, loopback, `.local`). Un host público exige HTTPS.
  - El túnel público (ngrok) se usa solo con HTTPS y después de haber añadido autenticación y autorización. El contenido de `server/data/state.json` se revisó el 2026-12-03: 6 registros sintéticos con `isDemoData=true` y ningún token.

## Seguridad
- No hay secretos en el cliente. `EXPO_PUBLIC_SYNC_URL` es solo una URL y se rechaza si lleva credenciales.
- `android.allowBackup:false` y `configureAndroidBackup:false`. Se bloquean los permisos de audio y almacenamiento externo.
- **Cámara:**
  - `exif:false`, `quality 0.5`, límite de 3 MB.
  - El archivo temporal se cifra y luego se borra.
  - Si falla el registro en el envío, se borra también el archivo cifrado.
  - Solo los metadatos de la foto se sincronizan.
- **Binario:**
  - En Expo Go, las propiedades del binario (manifiesto, ATS, ofuscación) son las de Expo Go.
  - El APK de entrega tiene manifiesto propio: paquete `edu.cop3655.velocity`, `allowBackup=false` y permisos bloqueados. Ver `RELEASE_READINESS.md` §1.
  - El JavaScript va como bytecode Hermes, sin minificación R8/ProGuard.
  - El APK compilado no se descompiló ni se inspeccionó en este repositorio.
  - Amenazas de ingeniería inversa: `THREAT_MODEL.md` §3.2.

## Quote Studio (cotización comercial en PDF)
- **Separación de datos:** `toCommercialQuote` (`domain/commercial-quote.ts`) construye el DTO comercial a partir de una **lista explícita de campos permitidos**: precios de venta por línea, subtotales por categoría, total, datos del cliente, ruta, especificaciones y condiciones. Nunca incluye costos, utilidad, margen, markup, notas internas, versión ni metadatos de sincronización. Pruebas: `commercial-quote.test.ts`.
- **Plantilla:** `renderCommercialQuoteHtml` genera HTML A4 con CSS en línea, CSP `default-src 'none'`, sin scripts ni recursos externos; todo texto se escapa con `escapeHtml`.
- **Generación:** detrás de la interfaz `QuoteDocumentService` (`infrastructure/documents`). `expo-print` genera el PDF localmente, sin conexión; el archivo se mueve a `cache/quote-exports/`.
- **Ciclo de vida del archivo:** el PDF es un archivo en claro, por eso se borra al terminar de compartir, al salir de la pantalla (`detach`) y, por si la app se cerró a mitad, en cada arranque (`purgeAll`). La pantalla advierte que compartir o guardar crea una copia fuera del almacenamiento protegido: **un PDF compartido externamente (correo, mensajería, Archivos) queda fuera del límite de almacenamiento cifrado de Velocity** y la app no puede protegerlo ni revocarlo.
- **Compatibilidad:** las cotizaciones anteriores (un único precio de venta) se normalizan al leer (`normalizeQuote`) y se exportan como una línea "Servicio logístico integral". Los borradores antiguos se actualizan al cargarlos (`normalizeDraft`). El esquema SQL no cambió; no se borró ningún dato.

## Dominio logístico y motor de precios (Fase 2)
El detalle está en `docs/LOGISTICS_DOMAIN.md`. Resumen:
- **Modelo:** `Quote.mode` es una línea de servicio (`air`, `sea`, `land`, `local` o `customs`), y `Quote.service` describe el transporte (FCL/LCL, FTL/LTL, aéreo general/express/consolidado, local dedicado/consolidado), la aduana o ambos.
  - Las cotizaciones solo de aduana no fuerzan una modalidad de flete.
  - Las anteriores quedan "sin especificar"; no se infiere nada.
- **Cargos:** tienen unidad, cantidad decimal exacta (milésimas), precios unitarios y moneda por línea. El total es cantidad × precio unitario en `BigInt`, con un solo redondeo *half away from zero*. USD y NIO se totalizan por separado. Se convierten solo con la tasa explícita, fechada y con fuente de la cotización, línea por línea.
- **Validación central:** `domain/quote-validation.ts` tiene dos niveles: borrador coherente, y datos completos para emitir o convertir en envío. El repositorio la aplica al marcar como enviada o aceptada y al crear el envío.
- **Un solo motor:** `priceQuote` alimenta la lista, el detalle, el panel, el análisis, el editor y el documento comercial. No queda ningún cálculo financiero propio en la interfaz.
- **Migración no destructiva:** los campos nuevos viven dentro del `payload` cifrado, así que el esquema SQL no cambió. La lectura interpreta los cargos antiguos como fijo × 1 sin reescribir filas. El servidor valida solo la forma de los campos nuevos y sigue aceptando los antiguos.

## Quote Builder (Fase 3)
El detalle está en `docs/QUOTE_BUILDER.md`. Resumen:
- **Vista:** `QuoteEditorScreen` y los componentes de `features/quotes/builder/` solo presentan y reenvían eventos.
- **ViewModel:** `QuoteEditorViewModel` concentra los comandos. Cálculos derivados en `quote-builder-summary.ts`, que es puro y usa `priceQuote` y `validateForIssue`.
- **Dominio nuevo:**
  - `charge-catalog.ts`: catálogo sin montos;
  - `service-form.ts`: formulario ⇄ `QuoteService`, campos incompatibles y mapeo de errores;
  - `dates.ts`: fechas sin hora, Managua y vigencia.
- **Borrador:** `QuoteDraft.serviceForm` y `QuoteDraft.rateForm` se guardan solo en el borrador local cifrado. Al servidor llegan únicamente el `service` y la `exchangeRate` ya tipados.
- **Componentes de interfaz:** `BottomSheet` (sobre `Modal`), `CalendarSheet`/`DateField`, `CollapsibleSection`, `SelectField` y `ToggleRow`. No se añadieron dependencias (RFC-14).

## Integración comercial y operativa (Fase 4)
El detalle está en `docs/COMMERCIAL_INTEGRATION.md`. Resumen:
- **Dominio nuevo:**
  - `pricing-intelligence.ts`: agregados puros por servicio, categoría, vigencia y conversión. El margen agregado es Σ utilidad / Σ venta y nunca se mezclan monedas.
  - `shipment-conversion.ts`: id determinista del envío e instantánea logística sin costos.
- **ViewModels:**
  - `buildQuoteListView`: filtros de vigencia y servicio.
  - `buildDashboardView` y `buildAnalyticsView`: indicadores nuevos.
  - `logisticsRows`: detalle del envío.
  
  Las vistas solo presentan.
- **Repositorio:** `createFromQuote` es idempotente. Usa id derivado, comprobación dentro de la transacción exclusiva y una promesa compartida para toques simultáneos.
- **Documento comercial:** el DTO añade unidad, cantidad y precio unitario de venta por línea, totales por moneda y exclusiones. El PDF sigue fuera de cualquier dato interno.
- **Límite del almacenamiento cifrado:** un PDF compartido o guardado fuera de la app queda fuera del almacenamiento cifrado de Velocity.
- **Sin cambios de esquema ni dependencias:** `Shipment.logistics` vive en el `payload` cifrado.

## Diseño
Identidad oscura morada. Tokens en `ui/theme.ts` (fondo #100D1C, superficie #1C172B, elevada #29213B, primario #8B5CF6, acento #B9A3FF, secundario #6366F1, texto #F5F3FF, texto secundario #A39BB8, éxito #34D399, advertencia #FBBF24, error #FB7185, borde #30263F). Contraste WCAG calculado sobre la superficie:

| Color | Contraste | Uso |
|---|---|---|
| text #F5F3FF | > 15:1 | Texto principal |
| textMuted #A39BB8 | 6.58:1 | Texto secundario |
| primaryAccent #B9A3FF | 8.08:1 | Enlaces y texto de acción |
| primary #8B5CF6 | 4.11:1 | Solo rellenos, íconos y bordes (no texto pequeño) |
| Blanco sobre primaryAction #7C4DEB | 5.10:1 | Botón primario |

- Marca original: wordmark "velocity" en minúsculas con un símbolo de tres trazos de velocidad (`ui/components/brand.tsx`); no usa logotipos reales.
- Íconos con `expo-symbols` (SF Symbols en iOS, Material Symbols en Android).
- Gráficos con `View` (sin react-native-svg): los valores cero no generan segmentos y un conjunto vacío muestra un estado vacío explícito (`segmentShares`, con pruebas).
- Inter se carga en tiempo de ejecución con `useFonts`; si falla, se usa la fuente del sistema.
