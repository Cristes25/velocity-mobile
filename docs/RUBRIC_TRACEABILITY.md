# Trazabilidad de rúbrica COP3655 — Velocity

Estados: **pendiente** · **parcial** (hay código, falta evidencia en el dispositivo) · **verificado** (con evidencia real).
Última actualización: 2026-12-02 (Fase 0).

| Requisito | Implementación | Evidencia o prueba | Estado |
|---|---|---|---|
| **Navigation Graph & Screen States (25%)** | | | |
| Pestañas Inicio, Cotizaciones, Envíos y Perfil, con ruta de no encontrado | `src/app/(tabs)/_layout.tsx`, `src/app/+not-found.tsx` | Captura en el emulador, diagrama del grafo | parcial |
| Máquina Loading/Success/Error/Offline | `core/screen-state.ts`, `features/shared/local-data-view-model.ts`, `local-state-screen.tsx` | Capturas de los 4 estados, pruebas de ViewModel | parcial |
| MVVM: vistas sin red ni SQL | `core/view-model.ts`, `use-view-model.ts`, `features/*` | Revisión con `grep` de imports en las vistas | parcial |
| Detalle y edición de cotización (stack) | Fase 2 | — | pendiente |
| **Offline Sync & Memory Safety (20%)** | | | |
| Lectura local primero | Repositorios SQLite | Modo avión en el emulador | parcial |
| Outbox transaccional, idempotencia, conflictos | Tabla `sync_outbox` (v1); SyncEngine en Fase 3 | Prueba con el servidor caído y luego levantado | pendiente |
| Sincronizar al reconectar o volver a primer plano | `ConnectivityService`; AppState en Fase 3 | Registro de la demo | pendiente |
| Liberación de listeners, timers y requests al salir | `ViewModel.detach()`, `track()`, `AbortController` | `core/__tests__/view-model.test.ts` pasa (timers, abort, resultados tardíos, StrictMode); falta navegación repetida en el dispositivo | parcial |
| Rotación y background | `orientation: default`, estado en VM y SQLite | Rotar el emulador, enviar a background y reabrir | pendiente |
| Borradores persistentes | Fase 2 | Matar la app y reabrir | pendiente |
| **Mobile Security & KeyStore Audit (25%)** | | | |
| SQLCipher activo y verificado | `encrypted-database.ts` (`cipher_version`, cabecera); plugin `useSQLCipher` (verificado por introspección: `expo.sqlite.useSQLCipher=true`) | `adb pull` del `.db`, `sqlite3` falla; Perfil muestra "Cifrado en disco" | parcial |
| Clave en KeyStore, generada con CSPRNG, sin texto plano | `key-store.ts` | `grep` del bundle y de los logs | parcial |
| Sin fallback sin cifrar; pérdida de clave sin borrar datos | Códigos `ENCRYPTION_UNAVAILABLE` y `KEY_LOST` | Abrir en Expo Go muestra el bloqueo | parcial |
| Sin secretos embebidos | `network/config.ts` (no hay credenciales) | Escaneo de secretos en la Fase 4 | parcial |
| HTTP sin cifrar solo en desarrollo | `resolveSyncServerConfig` | `config.test.ts` pasa; falta revisar el manifiesto de release | parcial |
| Copias de seguridad desactivadas | `android.allowBackup:false` | Manifiesto generado | parcial |
| Deep links seguros | Rutas estáticas, `+not-found` | `adb shell am start -d velocity://...` | pendiente |
| Modelo de amenazas (ingeniería inversa, almacenamiento) | Fase 4: `docs/THREAT_MODEL.md` | — | pendiente |
| **Functional Community Mobile Solution (20%)** | | | |
| Cálculo de utilidad, margen y markup con monedas explícitas | `domain/money.ts`, `domain/pricing.ts` | `npm test`: 18/18 pasan en total, 12 de dominio (2026-12-02) | verificado (unitario) |
| Dashboard con métricas reales | `domain/metrics.ts`, `DashboardViewModel` | Captura con datos | parcial |
| CRUD de cotizaciones, envíos con evidencia de cámara | Fases 2 y 3 | — | pendiente |
| Ejecución en emulador o dispositivo | Development Build | Video o captura | pendiente |
| **Live Defense & Offline Drop Demo (10%)** | Guion en la Fase 4 | Ensayo | pendiente |
