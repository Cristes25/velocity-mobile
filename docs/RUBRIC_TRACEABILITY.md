# Trazabilidad de rúbrica COP3655 — Velocity

**Estados:**
- **pendiente:** sin implementar o sin evidencia.
- **parcial:** el código existe y hay pruebas automáticas, pero falta evidencia en un dispositivo con Expo Go.
- **verificado:** hay evidencia real del entorno indicado.

**Última actualización:** 2026-12-04 (entrega). La sección **Estado de entrega** es la evaluación vigente. Las secciones posteriores, del 2026-12-03, se conservan como **historial** y sus resultados de verificación ya no son los actuales.
**Decisión vigente:** Expo SQLite sin SQLCipher + AES-256-GCM por registro (expo-crypto) + SecureStore para las claves. Expo Go para desarrollo; APK independiente con EAS Build (perfil `preview`) para la entrega.

## Estado de entrega (2026-12-04)

**Base:** `main` @ `bce70cf`. **APK:** EAS build `da0a5ca9-8219-451a-8005-2e82684018cf`, compilado desde `bce70cf` (comprobado con `eas build:view`). No se asigna nota.

**Verificación reproducida hoy:** `tsc` 0 errores · ESLint 0 problemas · Jest **21 suites / 272 pruebas** aprobadas · expo-doctor **20/20** (detalle en `FINAL_AUDIT.md` §7).

**Evidencia de dispositivo:** el autor informa que la defensa en vivo y la demostración de pérdida de red se realizaron el 2026-12-04. `ANDROID_QA_CHECKLIST.md` no tiene resultados registrados y no hay capturas ni videos en el repositorio. La columna *Dispositivo / en vivo* refleja exactamente eso.

| Criterio (peso) | Requisito | Implementación (archivo → símbolo) | Prueba automática | Dispositivo / en vivo | Estado |
|---|---|---|---|---|---|
| **Navigation Graph & Screen States (25 %)** | Máquina Loading / Success / Error / Offline | `src/core/screen-state.ts` → `ScreenState`; `src/features/shared/local-data-view-model.ts` → `LocalDataViewModel`; `src/features/shared/local-state-screen.tsx`; `src/ui/components/states.tsx` | `presentation.test.ts`, `view-model.test.ts` | Defensa (informe del autor); sin captura | Implementado y probado; dispositivo no documentado |
| | Grafo de navegación | `src/app/_layout.tsx` (Stack), `src/app/(tabs)/_layout.tsx` (`VelocityTabBar`), rutas `quote/*`, `shipment/*`, `analytics`, `+not-found` | Rutas tipadas (`typedRoutes`), `tsc` | Defensa (informe del autor) | Implementado |
| | Desacoplamiento MVVM | `src/core/view-model.ts` → `ViewModel`; `src/core/use-view-model.ts` → `useViewModel`; `src/app-shell/services.ts` → `createAppServices` | `view-model.test.ts`, pruebas de ViewModels; auditoría de imports (`FINAL_AUDIT.md` §3) | n/a | Verificado (código y pruebas) |
| | Estado de sincronización independiente | `src/features/shared/sync-status.ts` → `describeSync`; `src/data/sync/sync-engine.ts` → `SyncEngine` | `presentation.test.ts`, `sync-engine.test.ts` | Defensa (informe del autor) | Implementado y probado |
| | Deep links validados | `ID_PATTERN` en cada ViewModel de detalle, edición, Quote Studio y cámara | `quote-editor-view-model.test.ts` (`../../etc`) | No documentado | Implementado y probado |
| **Offline Sync & Memory Safety (20 %)** | Outbox transaccional | `src/data/local-store.ts` → `LocalStore` (`withExclusiveTransactionAsync`) | `local-store.test.ts` (rollback) | — | Verificado (integración local) |
| | Sincronización autenticada, idempotente, ordenada, reintentos acotados, conflictos visibles | `SyncEngine.run`, `MAX_ATTEMPTS`, `backoffMs`, `resolveConflict`; `src/infrastructure/network/http-client.ts` → `HttpClient` (`Idempotency-Key`); `server/sync-server.js` | `sync-engine.test.ts`, `sync-server.test.ts`, `logistics-persistence.test.ts` (servidor HTTP real) | Caída de red en la defensa (informe del autor) | Verificado (integración local) |
| | Reconexión y primer plano | `src/infrastructure/network/connectivity-service.ts` → `ConnectivityService`; `AppState` en `services.ts` | `sync-engine.test.ts` | Defensa (informe del autor) | Implementado |
| | Liberación de recursos (rotación, segundo plano, salida) | `ViewModel.detach` / `track` / `beginRun`; `SyncEngine.stop`; `QuoteEditorViewModel.flushDraft` | `view-model.test.ts`, `quote-editor-view-model.test.ts` | Sin perfilado de memoria | Implementado y probado; fugas no medidas en el dispositivo |
| | Cero excepciones de red sin manejar | `HttpClient` devuelve `Result` y nunca lanza | `http-client.test.ts` | — | Verificado (pruebas) |
| **Mobile Security & KeyStore Audit (25 %)** | Datos comerciales cifrados | `src/infrastructure/security/data-cipher.ts` → `AesGcmCipher`, `sealJson`/`openJson` (AAD `tabla:id`). **Sin SQLCipher**; inventario de metadatos en `SECURITY.md` | `local-store.test.ts` (AES de Node, no el nativo) | No documentado | Implementado y probado en Node |
| | Claves y tokens en KeyStore/Keychain | `src/infrastructure/storage/secure-kv.ts` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`); `session-store.ts` → `SessionStore`; `database.ts` → `verifyOrInitKey` | `local-store.test.ts` (`KEY_LOST`, `KEY_MISMATCH`), `sync-engine.test.ts` | No documentado | Implementado y probado |
| | Sin secretos; enrutamiento dinámico | `src/infrastructure/network/config.ts` → `resolveSyncServerConfig` | `config.test.ts`; barrido de archivos e historial (2026-12-04) | n/a | Verificado |
| | Robo de datos locales e ingeniería inversa documentados | `SECURITY.md`, `THREAT_MODEL.md` (creado el 2026-12-04) | n/a | n/a | Documentado. Sin bloqueo propio de la app (V-05) |
| | Backend: autenticación y autorización por organización | `server/lib/auth.js`, `server/sync-server.js` | `sync-server.test.ts` | n/a | Verificado (integración local) |
| | Cámara segura | `src/features/shipments/evidence-camera-view-model.ts` → `EvidenceCameraViewModel`; `src/infrastructure/storage/encrypted-file-vault.ts` → `EncryptedFileVault` | `evidence-camera-view-model.test.ts` | No documentado | Implementado y probado |
| | [DEPENDENCY RFC] | `DEPENDENCY_RFC.md` | n/a | n/a | Cumplido |
| **Functional Community Mobile Solution (20 %)** | Necesidad comunitaria y dominio logístico | `src/domain/*` (`priceQuote`, `validateForIssue`, `toCommercialQuote`, `shipmentIdForQuote`, `profitabilityByService`) | 10 suites de dominio + `commercial-integration.test.ts` | — | Verificado (pruebas) |
| | App desplegada en el dispositivo | APK EAS `da0a5ca9…` (`eas.json` perfil `preview`) | expo-doctor 20/20 | Compilado y comprobado en EAS; ejecución en el dispositivo según informe del autor | Build verificado; ejecución no documentada |
| **Live Defense & Offline Drop Demo (10 %)** | Demostración en pizarra de pérdida de red | `DEMO_RUNBOOK.md`; puerto de control `4001` | n/a | Realizada el 2026-12-04 (informe del autor) | Realizada (sin registro en el repositorio) |

## Evaluación final con evidencia (Fase 5, 2026-12-03) — histórica

Criterios y pesos comprobados contra `docs/Mobile_Development_Final_Project_Specification.pdf` §6.0: 25 / 20 / 25 / 20 / 10. **Coinciden.**

**Estados:**
- **PASS:** evidencia automática suficiente para lo que el requisito exige sin dispositivo.
- **PARTIAL:** implementado y probado automáticamente, pero la rúbrica exige ejecución en el dispositivo.
- **NOT VERIFIED:** solo puede comprobarse en el dispositivo o en vivo.
- **FAIL:** incumplido.

Evidencia física: **ninguna todavía** (QA Android prevista el 2026-12-04, `docs/ANDROID_QA_CHECKLIST.md`). No se asigna nota.

| Requisito (especificación) | Implementación y rutas | Prueba automática | Dispositivo | Estado | Acción pendiente |
|---|---|---|---|---|---|
| **Navigation Graph & Screen States (25 %)** | | | | | |
| Máquina de estados Loading / Success / Error / Offline | `src/core/screen-state.ts`, `features/shared/local-data-view-model.ts`, `ui/components/states.tsx` | `presentation.test.ts`, `view-model.test.ts` | — | PARTIAL | Capturar los 4 estados en el APK (QA A4, C1) |
| Grafo de navegación (pestañas + stack + modal de cámara + no encontrado) | `src/app/**`, `src/app/_layout.tsx`, `(tabs)/_layout.tsx` | Rutas tipadas; exports de iOS y Android correctos | — | PARTIAL | Botón Atrás de Android (QA D4); dibujarlo en la defensa |
| Desacoplamiento MVVM | `core/view-model.ts`, `use-view-model.ts`; las vistas no importan red, SQL ni cripto (grep de la auditoría) | `view-model.test.ts`, pruebas de ViewModels | n/a | PASS | — |
| Estados de sincronización distintos (sin red, servidor caído, sesión, error) | `data/sync/sync-engine.ts`, `features/shared/sync-status.ts` | `sync-engine.test.ts` (con 5 casos nuevos de túnel o gateway, V-03) | — | PARTIAL | QA C1, D8, D10 |
| **Offline Sync & Memory Safety (20 %)** | | | | | |
| Escritura local + outbox atómicos; cola persistente | `data/local-store.ts` (`commit`) | `local-store.test.ts` (rollback) | — | PARTIAL | Arranque offline en frío (QA C5–C6) |
| Sincronización al reconectar, idempotente, ordenada, con reintentos acotados y conflictos visibles | `sync-engine.ts`, `server/sync-server.js` | `sync-engine.test.ts` y `logistics-persistence.test.ts` contra el servidor real por HTTP | — | PARTIAL | QA C9–C10 a través de ngrok |
| Sin fugas en rotación o segundo plano; liberación de recursos | `ViewModel.detach/track`, `AbortController`, `SyncEngine.stop`, borrador al pasar a segundo plano | `view-model.test.ts`, `quote-editor-view-model.test.ts` | — | NOT VERIFIED | QA D1–D3, D7 (no hay perfilado de memoria en el dispositivo) |
| Cero excepciones de red sin manejar | `infrastructure/network/http-client.ts` (Result, nunca lanza); `catch` en el esqueleto (V-10) | `http-client.test.ts` | — | PASS | — |
| **Mobile Security & KeyStore Audit (25 %)** | | | | | |
| SQLite cifrado (datos comerciales) | AES-256-GCM por registro, AAD `tabla:id` (`security/data-cipher.ts`, `local-store.ts`). **No** es la base cifrada completa: inventario de metadatos en `SECURITY.md` | `local-store.test.ts` (volcado sin texto en claro, manipulación detectada); usa AES de Node, no el nativo | — | PARTIAL | QA A7: muestra `v1:` en el APK (AES nativo + KeyStore) |
| Claves y tokens en KeyStore/Keychain, sin claves en texto plano | `storage/secure-kv.ts` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`), `session-store.ts`, `allowBackup=false` | `sync-engine.test.ts` (sesión), `local-store.test.ts` (`KEY_LOST`, `KEY_MISMATCH`) | — | PARTIAL | QA A5–A6 (sesión restaurada tras matar la app) |
| Sin secretos embebidos; enrutamiento dinámico por proxy | Solo la URL pública en `EXPO_PUBLIC_SYNC_URL`; credenciales en el servidor | Barrido de la auditoría: archivos, historial de Git y bundle Hermes sin secretos | n/a | PASS | — |
| Prevención de robo de datos locales | Cifrado + KeyStore + `allowBackup=false`. **Sin bloqueo propio de la app**; cerrar sesión no oculta los datos (V-05, aceptado) | Revisión de código | — | PARTIAL | Declararlo en la defensa; RFC de `expo-local-authentication` si se quiere cerrar |
| Prevención de ingeniería inversa (documentada) | Sin secretos en el cliente; amenazas en `SECURITY.md` (sin promesa absoluta) | Inspección del bundle | n/a | PASS (documental) | — |
| Deep links / intents vulnerables | Esquema `velocity://`; id validado en cada ViewModel; una sola actividad exportada | `quote-editor-view-model.test.ts` (`../../etc`); introspección del manifiesto | — | PARTIAL | Abrir `velocity://quote/../x` en el APK |
| Backend: autenticación, autorización y límites | scrypt, tokens con hash, aislamiento por organización, `TRUST_PROXY` corregido (V-01) | `sync-server.test.ts` (2 casos nuevos); prueba de humo aislada | n/a | PASS (integración local) | — |
| Hardware seguro (cámara) | `features/shipments/evidence-camera-*`, `storage/encrypted-file-vault.ts`; permiso contextual, sin micrófono | `evidence-camera-view-model.test.ts` | — | PARTIAL | QA D5–D7 |
| [DEPENDENCY RFC] | `docs/DEPENDENCY_RFC.md`; la auditoría no agregó dependencias | n/a | n/a | PASS | — |
| Constitución `CLAUDE.md` en la raíz | `CLAUDE.md` | n/a | n/a | PASS | — |
| **Functional Community Mobile Solution (20 %)** | | | | | |
| Necesidad comunitaria definida (logística en Nicaragua) | `CLAUDE.md` §1, dominio logístico | Suites de dominio | n/a | PASS | — |
| Cotizaciones FCL / LCL / FTL / LTL, cargos, cálculos, USD/NIO, vigencia Managua | `domain/*`, `features/quotes/*` | `logistics-domain`, `pricing-engine`, `quote-rules`, `dates`, `service-form` | — | PARTIAL | QA B1–B10 |
| PDF comercial sin datos internos | `domain/commercial-quote*.ts`, `infrastructure/documents/*` | `commercial-quote.test.ts` | — | PARTIAL | QA B11–B12 (V-08) |
| Cotización aceptada → envío sin duplicados | `shipment-conversion.ts`, `local-repositories.ts` | `logistics-persistence.test.ts` | — | PARTIAL | QA B14–B15 |
| App pulida y desplegada en emulador o dispositivo | APK `preview` (`eas.json`); tema nativo oscuro (V-04) | Exports correctos; expo-doctor 20/20 | **Pendiente** | NOT VERIFIED | Compilar e instalar; ícono genérico (V-09) |
| **Live Defense & Offline Drop Demo (10 %)** | `docs/DEMO_RUNBOOK.md` | n/a | Ensayo pendiente | NOT VERIFIED | Ensayo cronometrado + video de respaldo |

**Comprobaciones de la Fase 4 (integración comercial y operativa), 2026-12-03, Windows:**

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | 0 errores |
| `npx eslint .` | 0 problemas |
| `npx jest` | 21 suites, 265 pruebas, todas pasan. Nuevas: `pricing-intelligence.test.ts` (11 pruebas), `features/__tests__/commercial-integration.test.ts` (7), 4 en `commercial-quote.test.ts` y 6 en `logistics-persistence.test.ts` (conversión, duplicados, sincronización, conflicto entre dispositivos, validación del servidor) |
| `npx expo-doctor` | 20/20 |
| `npx expo export --platform ios --platform android` (carpeta temporal) | Bundles Hermes de 3,3 MB (iOS) y 3,6 MB (Android). **No se ejecutaron en un dispositivo** |
| SHA-256 de `server/data/state.json` | Sin cambios |
| PDF de varias páginas, filtros, conversión y Análisis en el dispositivo | **No probados.** Lista de verificación en `docs/COMMERCIAL_INTEGRATION.md` §6 |

**Comprobaciones de la Fase 3 (Quote Builder), 2026-12-03, Windows:**

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | 0 errores |
| `npx eslint .` | 0 problemas |
| `npx jest` | 19 suites, 237 pruebas, todas pasan. Nuevas: `dates.test.ts`, `charge-catalog.test.ts`, `service-form.test.ts`, 7 casos en `quote-editor-view-model.test.ts` y la tasa inversa en `pricing-engine.test.ts` |
| `npx expo-doctor` | 20/20 |
| `npx expo export --platform android` (carpeta temporal) | Bundle Hermes de 3,6 MB. **No se ejecutó en un dispositivo** |
| SHA-256 de `server/data/state.json` | Sin cambios |
| Interacciones nativas (calendario, hojas, teclado, rotación) | **No probadas.** Lista de verificación en `docs/QUOTE_BUILDER.md` §7 |

**Comprobaciones de la Fase 2 (dominio logístico y motor de precios), 2026-12-03, Windows, Node 22.15:**

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | 0 errores |
| `npx eslint . --max-warnings=0` | 0 problemas |
| `npx jest` | 16 suites, 175 pruebas, todas pasan. Nuevas: `logistics-domain.test.ts`, `pricing-engine.test.ts`, `logistics-persistence.test.ts` (SQLite cifrado + servidor real por HTTP, dos dispositivos) y casos nuevos en `quote-rules.test.ts` y `commercial-quote.test.ts` |
| `npx expo export --platform android` (salida en carpeta temporal) | Bundle Hermes `.hbc` de 3,5 MB generado: el uso de `BigInt` compila para Hermes. **No se ejecutó en un dispositivo** |
| Compatibilidad con `server/data/state.json` (solo lectura) | 6 cotizaciones: resultados financieros idénticos a la fórmula anterior y sin errores de validación. SHA-256 del archivo sin cambios |

**Comprobaciones de la Fase 1 (conectividad y seguridad), 2026-12-03, Windows, Node 22.15:**

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | 0 errores |
| `npx eslint . --max-warnings=0` | 0 problemas |
| `npx jest` | 13 suites, 108 pruebas, todas pasan. Incluye el servidor real por HTTP (`sync-server.test.ts`), el motor contra ese servidor (`sync-engine.test.ts`) y `HttpClient` |
| Prueba de humo del proceso real (`node server/sync-server.js`, puertos 4100/4101) | `/health` 200 sin datos sensibles. `/sync/pull` sin token: 401. `/demo/outage` en el puerto público: 401. No responde por la IP LAN (escucha solo en loopback). El control en 127.0.0.1:4101 responde. `state.json` sin cambios |
| ngrok / iPhone | **No ejecutado:** ngrok no está instalado y no hay prueba desde el dispositivo |

**Comprobaciones anteriores (fase Premium / Quote Studio):**

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | 0 errores |
| `npx eslint . --max-warnings=0` | 0 problemas |
| `npx jest` | 11 suites, 73 pruebas, todas pasan |
| `npx expo-doctor` | 20/20 checks |
| `npx expo export --platform android --platform ios` | Bundles Hermes de iOS (3.1 MB) y Android (3.4 MB) generados. Sin `.env.local`: ninguna URL de servidor incrustada |

**Reportado por el usuario (no verificado por el agente):** el MVP anterior arranca en Expo Go en un iPhone. Esto sugiere que AES-GCM de expo-crypto y SecureStore funcionan allí, pero no hay captura ni registro que lo pruebe; se mantiene como *parcial*.

Las pruebas de datos usan SQLite real (`node:sqlite`) y AES-GCM de `node:crypto` mediante adaptadores. **No ejecutan el AES de expo-crypto nativo.**

**Aún sin ejecución en dispositivo:**
- AES-GCM de expo-crypto dentro de Expo Go.
- SecureStore.
- Cámara.
- Fuentes Inter en pantalla.
- Rotación y segundo plano reales.
- Alcance del servidor por LAN desde el iPhone. En el PC se comprobó: `/health` responde 200 por 127.0.0.1 y por la IP LAN; el firewall permite `node.exe` en perfiles público y privado; la red Wi-Fi del PC está como **Pública**.
- Generación y envío del PDF con expo-print / expo-sharing en el dispositivo.

| Requisito | Implementación | Evidencia o prueba | Estado |
|---|---|---|---|
| **Navigation Graph & Screen States (25%)** | | | |
| Pestañas Inicio, Cotizaciones, Envíos y Perfil; stack de detalle, edición, Quote Studio, análisis y cámara; ruta de no encontrado | `src/app/**`, barra de pestañas JS propia, grafo en `ARCHITECTURE.md` | Bundles de iOS y Android compilan; tipos de rutas generados. Falta captura en Expo Go | parcial |
| Máquina Loading/Success/Error/Offline | `core/screen-state.ts`, `LocalDataViewModel`, `LocalStateScreen` | Faltan capturas de los 4 estados en el dispositivo | parcial |
| MVVM: vistas sin red ni SQL | `core/*`, `features/*` | `grep`: ninguna vista importa `infrastructure/`, `expo-sqlite` ni `fetch` (2026-12-03) | parcial |
| Validación de parámetros de ruta y deep links | Regex de id en cada ViewModel de detalle o edición | `quote-editor-view-model.test.ts` rechaza `../../etc`. Falta abrir `velocity://` en el dispositivo | parcial |
| **Offline Sync & Memory Safety (20%)** | | | |
| Lectura local primero; escritura y cola en una transacción | `data/local-store.ts` (`commit`) | `local-store.test.ts`: escritura atómica y rollback | parcial |
| Cotización creada sin conexión y sincronizada al volver | `SyncEngine` + `server/sync-server.js` | `sync-engine.test.ts` contra el servidor real por HTTP: cola sin conexión → envío; **tres operaciones sobre la misma cotización llegan en orden (versión 3) con los campos de Quote Studio intactos**; caída y recuperación; idempotencia; conflicto con rebase | parcial |
| Configuración del servidor separada de Metro; estados sin conexión / servidor caído / sincronizando distintos | `network/config.ts`, `shared/sync-status.ts` | `config.test.ts` (rechaza `exp.direct` por HTTP, clasifica hosts privados); `presentation.test.ts` (`describeSync`) | parcial |
| Diagnóstico diferenciado: sin Internet, servidor caído, timeout, sesión requerida y error del servidor | `SyncEngine.reportTransportFailure`, `HttpClient` | `http-client.test.ts` (timeout, cancelación, 401/403/409/429/5xx, HTML del túnel); `sync-engine.test.ts` (timeout, offline sin tráfico, servidor detenido y recuperado) | parcial |
| Reintentos acotados, sin bucles infinitos y sin ejecuciones solapadas | `MAX_ATTEMPTS`, backoff, `run()` compartido | `sync-engine.test.ts`: 5 intentos ante 500 y luego *fallida*; 403 → fallida de inmediato; 3 `run()` simultáneos no se solapan | parcial |
| Persistencia del servidor tras reinicio | `createStore` (escritura atómica) | `sync-server.test.ts`: registros, idempotencia y sesiones sobreviven a reiniciar sobre el mismo archivo; migración del formato anterior sin pérdida | verificado (integración local) |
| Sincronizar al reconectar o volver a primer plano | `ConnectivityService`, `AppState` en `services.ts` | Falta demo en el dispositivo | parcial |
| Conflictos visibles y sin descarte silencioso | Perfil → "Conservar la mía" o "Usar la del servidor" | La prueba de conflicto pasa; falta la interfaz en el dispositivo | parcial |
| Liberación de listeners, timers y peticiones | `ViewModel.detach()`, `track()`, `AbortController` | `view-model.test.ts` pasa | parcial |
| Borrador persistente (salida, segundo plano, reinicio) | `QuoteEditorViewModel` + tabla `drafts` cifrada | `quote-editor-view-model.test.ts`: guarda al salir y al pasar a segundo plano, recupera y queda cifrado en disco. Falta matar la app en el dispositivo | parcial |
| Rotación | `orientation: default`, estado en VM y SQLite, layouts con `flexWrap` | Falta rotar el dispositivo | pendiente |
| **Mobile Security & KeyStore Audit (25%)** | | | |
| Datos comerciales cifrados en SQLite (AES-256-GCM) | `security/data-cipher.ts`, `local-store.ts` | `local-store.test.ts`: el volcado de tablas y de la cola no contiene texto en claro; detecta manipulación e intercambio de registros por AAD. En el dispositivo, Perfil muestra una muestra real | parcial |
| Claves en Keychain/KeyStore, sin texto plano | `secure-kv.ts` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`) | Falta ejecución en Expo Go | parcial |
| Pérdida o cambio de clave sin borrar datos | `verifyOrInitKey` (`KEY_LOST`, `KEY_MISMATCH`) | `local-store.test.ts` pasa | parcial |
| Fotos cifradas; sin temporales en claro | `storage/encrypted-file-vault.ts`, `EvidenceCameraViewModel` | `evidence-camera-view-model.test.ts`: limpia huérfanos y descarta el temporal. Falta probar en el dispositivo | parcial |
| Sin secretos embebidos; HTTP sin cifrar solo en desarrollo | `network/config.ts` | `config.test.ts` pasa. Bundles anteriores sin URL incrustada ni claves privadas. Falta escaneo de secretos (Fase 4) | parcial |
| Autenticación real en el servidor (scrypt, tokens que expiran, límite de intentos) | `server/lib/auth.js`, `server/sync-server.js`, `docs/SECURITY.md` | `sync-server.test.ts`: hash con sal; credenciales incorrectas y usuario inexistente dan la misma respuesta; 429 tras 5 fallos; expiración; logout revoca; solo se guarda el hash del token | verificado (integración local) |
| Autorización por organización | `orgId` por registro | `sync-server.test.ts`: otra organización no ve registros (pull vacío), no puede escribir (403) ni leer (404) | verificado (integración local) |
| Sesión del cliente en SecureStore; cola protegida entre usuarios | `SessionStore` v2, `AuthService`, propietario del espacio de trabajo | `sync-engine.test.ts`: sin sesión no se transmite y la cola se conserva; la sesión vencida conserva la cola y reanuda tras iniciar sesión; otra cuenta es rechazada y revocada; logout conserva los datos. Falta Keychain real en el iPhone | parcial |
| Controles de demostración no expuestos por el túnel | Puerto 4001 en loopback | `sync-server.test.ts` y prueba de humo | verificado (local) |
| Sincronización autenticada desde el iPhone por HTTPS (ngrok) | `docs/SYNC_SETUP.md` | **Pendiente:** requiere instalar ngrok, crear la cuenta y probar en el dispositivo | pendiente |
| Revisión del binario propio (manifiesto, ofuscación) | No aplica en Expo Go | Requiere un build autorizado | pendiente |
| Modelo de amenazas | `docs/THREAT_MODEL.md` | Creado el 2026-12-04 (consolida `SECURITY.md` y `FINAL_AUDIT.md`) | documentado |
| **Functional Community Mobile Solution (20%)** | | | |
| Utilidad, margen y markup con monedas explícitas | `domain/money.ts`, `pricing.ts`, `quote-rules.ts` | Pruebas unitarias pasan | verificado (unitario) |
| Modalidades aéreo, marítimo, terrestre y local | `domain/entities.ts`, editor | `quote-rules.test.ts` | verificado (unitario) |
| Tipos de servicio y especificación de carga: FCL (varios tipos de contenedor), LCL, FTL, LTL, aéreo general/express/consolidado, local dedicado/consolidado | `domain/logistics.ts`, `domain/quote-validation.ts` | `logistics-domain.test.ts`: combinaciones inválidas, equipos propios de cada servicio, conteos positivos, medidas no negativas, borrador incompleto frente a emisión, peso volumétrico y cobrable sin factor impuesto, W/M con convención documentada y valor explícito | verificado (unitario) |
| Cotizaciones solo de aduana y combinadas con transporte | `ServiceLine` `customs`, `QuoteService` | `logistics-domain.test.ts` y `logistics-persistence.test.ts`: aduana sin modalidad ni flete, emisión, aceptación y conversión en envío. Falta el flujo en el dispositivo | parcial |
| Incoterms aplicables por modalidad (exclusivos marítimos frente a cualquier modo) | `incotermApplicability` | `logistics-domain.test.ts`: FOB rechazado en aéreo, no aplica en local, solo se exige al emitir operaciones internacionales | verificado (unitario) |
| Motor de precios: cantidad × precio unitario exacto, unidades de cobro, redondeo documentado, denominadores cero, utilidad negativa | `domain/pricing.ts`, `money.multiplyByQuantity` | `pricing-engine.test.ts` (incluye casos donde la coma flotante fallaría) | verificado (unitario) |
| USD y NIO separados; conversión solo con tasa explícita de la cotización | `priceQuote`, `exchangeRate`, `metrics.ts` | `pricing-engine.test.ts`, `commercial-quote.test.ts` (nota de tasa en el documento; sin tasa no se suman) | verificado (unitario) |
| Migración no destructiva y compatibilidad con datos anteriores | Campos opcionales dentro del `payload` cifrado; `normalizeQuote`, `priceCharge` | `logistics-persistence.test.ts`: filas cifradas idénticas tras leer, cola antigua sincroniza, resultados iguales. Lectura de `state.json` sin cambios | verificado (integración local) |
| Serialización y sincronización de los campos nuevos | `LocalStore`, `SyncEngine`, `validPayload` del servidor | `logistics-persistence.test.ts`: creada sin conexión → enviada → descargada en un segundo dispositivo con totales idénticos; conflicto con rebase conserva el servicio; el servidor rechaza formas inválidas (400). Falta en el iPhone | parcial |
| Dashboard con métricas reales, sin mezclar monedas; gráficos sin segmentos falsos en cero | `domain/metrics.ts`, `buildDashboardView`, `ui/components/charts.tsx` | `presentation.test.ts`: base vacía sin cifras inventadas, USD y NIO separados, `segmentShares` omite ceros. Falta captura | parcial |
| Quote Studio: cotización comercial y PDF sin datos internos | `domain/commercial-quote*.ts`, `QuoteStudioViewModel`, `infrastructure/documents` | `commercial-quote.test.ts` (lista de campos permitidos, exclusión de costos/margen/notas, escape HTML, sin recursos externos, totales, cotizaciones antiguas); `presentation.test.ts` (PDF temporal borrado tras compartir y al salir). Falta generar y compartir en el iPhone | parcial |
| Quote Builder: secciones contraíbles, formularios logísticos dependientes con confirmación antes de borrar, catálogo Categoría → Concepto → Unidad sin tarifas, cargos con resultado por línea | `features/quotes/quote-editor-*`, `features/quotes/builder/*`, `domain/charge-catalog.ts`, `domain/service-form.ts` | `service-form.test.ts`, `charge-catalog.test.ts`, `quote-editor-view-model.test.ts`. Falta el dispositivo | parcial |
| Fechas con calendario, hora de Managua, vigencia Vigente / Próxima a vencer / Vencida sin alterar el estado | `domain/dates.ts`, `ui/components/calendar.tsx`, lista y detalle | `dates.test.ts` (comparación con `Intl` America/Managua, años bisiestos, cambios de mes y año). Falta el dispositivo | parcial |
| Borrador del Quote Builder (servicio, filas, tasa) cifrado y restaurado | `QuoteDraft.serviceForm` y `rateForm` en la tabla `drafts` | `quote-editor-view-model.test.ts`: el volcado no contiene la tasa en claro y se restaura. Falta matar la app en el dispositivo | parcial |
| Cotizaciones: crear, editar borrador, estados y crear envío | `features/quotes/*`, `LocalQuoteRepository` | Pruebas de ViewModel y repositorio. Falta el flujo en el dispositivo | parcial |
| Listado con tipo de servicio, especificaciones clave, totales por moneda y filtros de vigencia y servicio, sin inferir servicios | `buildQuoteListView`, `quote-card.tsx` | `commercial-integration.test.ts`: etiquetas, conteos por filtro combinados, solo servicios existentes, selección obsoleta descartada. Falta el dispositivo | parcial |
| PDF comercial: unidad, cantidad, precio unitario de venta, totales por moneda, especificaciones, exclusiones y varias páginas, sin costos | `commercial-quote.ts`, `commercial-quote-html.ts` | `commercial-quote.test.ts` (31 cargos, texto largo, escape de concepto y especificación, sin costos ni margen, encabezado repetido). Falta imprimir en el dispositivo | parcial |
| Conversión cotización → envío con instantánea logística, trazabilidad y sin duplicados | `createFromQuote`, `shipment-conversion.ts`, `validPayload` | `logistics-persistence.test.ts`: instantánea sin costos y cifrada; 3 llamadas simultáneas + 1 posterior = 1 envío y 1 operación; envíos anteriores encontrados por `quoteId`; sincronización a otro dispositivo; conversión simultánea en dos dispositivos = conflicto, no duplicado; el servidor rechaza formas inválidas. Falta el dispositivo | parcial |
| Inteligencia de precios: rentabilidad por servicio (FCL/LCL, FTL/LTL) y por categoría, flete frente a locales, vigencia y conversión | `pricing-intelligence.ts`, `analytics-view-model.ts`, `dashboard-view-model.ts` | `pricing-intelligence.test.ts` (margen agregado ≠ promedio, monedas separadas, exclusiones informadas, datos vacíos, denominador cero); `commercial-integration.test.ts`. Falta captura | parcial |
| Envíos: estado, eventos y evidencia de cámara | `features/shipments/*` | Falta el flujo en el dispositivo | parcial |
| Ejecución en Expo Go | — | El usuario reporta que el MVP anterior corre en su iPhone; falta video o captura del rediseño | parcial |
| **Live Defense & Offline Drop Demo (10%)** | Guion en la Fase 4 | Ensayo | pendiente |
