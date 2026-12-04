# Trazabilidad de rúbrica COP3655 — Velocity

**Estados:**
- **pendiente:** sin implementar o sin evidencia.
- **parcial:** el código existe y hay pruebas automáticas, pero falta evidencia en un dispositivo con Expo Go.
- **verificado:** hay evidencia real del entorno indicado.

**Última actualización:** 2026-12-03 (Fase 4).
**Decisión vigente:** Expo SQLite sin SQLCipher + AES-256-GCM por registro (expo-crypto) + SecureStore para las claves. Se desarrolla en Expo Go.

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
| Modelo de amenazas | `docs/THREAT_MODEL.md` (Fase 4) | — | pendiente |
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
