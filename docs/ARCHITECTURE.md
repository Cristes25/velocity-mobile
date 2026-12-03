# Arquitectura — Velocity

MVVM reactivo con Repository Pattern, offline-first. Expo SDK 58, Expo Router (`src/app/`) y TypeScript estricto. Plataforma verificada: Android. iOS queda fuera del alcance verificado.

## Capas y dependencias permitidas

```
View (src/app, features/*/*-screen.tsx, ui/)      solo presentación, eventos, accesibilidad
   │  useViewModel()  ← useSyncExternalStore
ViewModel (features/*/*-view-model.ts, core/)     estado, comandos, validación y ciclo de vida
   │  interfaces
Repository (data/repositories)                    contratos; lee primero lo local y coordina lo remoto
   │
Infrastructure (infrastructure/)                  SQLCipher, SecureStore, HTTP, conectividad, cámara
Domain (domain/)                                  entidades y cálculos puros (Money, márgenes, métricas)
```

- Las vistas **no** importan nada de `infrastructure/` ni `expo-sqlite`, y no llaman a `fetch`.
- `app-shell/services.ts` es la única raíz de composición: ahí se conecta la infraestructura con los repositorios.
- `HttpClient` es el único módulo que hace I/O de red. Nunca lanza excepciones: devuelve `Result`, y quien lo llama aplica el respaldo local (regla 2).

## ViewModel y ciclo de vida (regla 4)
- `core/view-model.ts` define el ciclo de vida:
  - `attach()` se ejecuta al montar la vista.
  - `detach()` se ejecuta al desmontarla o salir de la pantalla. Aborta el `AbortController`, ejecuta todas las limpiezas registradas con `track()` (listeners, timers, suscripciones) e invalida la generación actual.
- `beginRun().isCurrent()` descarta los resultados asíncronos que llegan tarde, para que no actualicen una pantalla que ya cambió.
- `attach` y `detach` son simétricos, así que el doble montaje de StrictMode no causa problemas.
- `core/use-view-model.ts` crea el ViewModel una sola vez con `useState(factory)`, se suscribe con `useSyncExternalStore` y lo libera en el cleanup de `useEffect`.
- **Rotación:** `orientation: "default"`. El estado vive en el ViewModel y en SQLite, no en el layout. El contenido tiene un ancho máximo de 720 dp para el modo horizontal.

## Máquina de estados de pantalla
`ScreenState<T> = loading | success(data) | offline(data) | error(message, retryable)`, definida en `core/screen-state.ts`.
- `LocalDataViewModel` siempre lee de SQLite. La conectividad solo decide si mostrar `success` u `offline`, con los mismos datos.
- `LocalStateScreen` dibuja los cuatro estados igual en todas las pantallas: skeleton, error con acción y banner de sin conexión.
- El estado de sincronización (pendientes, errores, conflictos) es independiente y se muestra en Perfil.

## Almacenamiento cifrado (regla 3)
Lo implementa `infrastructure/db/encrypted-database.ts`. La secuencia de apertura es:
1. Abrir `velocity.db` y consultar `PRAGMA cipher_version`. Si no responde, la app se detiene con `ENCRYPTION_UNAVAILABLE` (Expo Go o binario sin SQLCipher).
2. Leer la clave de SecureStore (Android KeyStore, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`). Si no existe:
   - Se prueba la base sin clave.
   - Si es ilegible, ya existe una base cifrada: `KEY_LOST`. **No se borra.**
   - Si es legible y tiene tablas: `PLAINTEXT_DATABASE_FOUND`.
   - Si está vacía: se generan 32 bytes con `expo-crypto`, se guardan, se comprueba que persistieron y se reabre con una conexión nueva.
3. Ejecutar `PRAGMA key = "x'<hex>'"`. Es hex validado, así que no admite inyección. Luego `SELECT` de verificación; si falla, `KEY_MISMATCH`.
4. Activar `foreign_keys`, poner WAL y aplicar las migraciones (`PRAGMA user_version`).
5. Leer los primeros 16 bytes del archivo y comprobar que no son `SQLite format 3\0`. El resultado se muestra en Perfil.

**No hay fallback a SQLite sin cifrar.** Con `android.allowBackup=false`, ni la base ni la clave salen del dispositivo por copias de seguridad.

## Offline y sincronización (diseño de la Fase 3)
- **Escritura:** el cambio de dominio y la fila en `sync_outbox` se guardan en **una sola transacción** (`withExclusiveTransactionAsync`). Cada fila lleva un UUID que sirve de `Idempotency-Key` y la `base_version`.
- **SyncEngine:**
  - Se ejecuta al reconectar (`ConnectivityService`), al volver a primer plano (`AppState`) o manualmente.
  - Un candado de proceso evita ejecuciones duplicadas.
  - Hace un ping a `/health` antes de enviar.
  - Los reintentos están acotados, con backoff.
  - Un 409 marca la operación como `conflict` y queda visible. Nunca se descarta.
- **Servidor de demostración:** Node.js sin dependencias en `server/`, accesible desde el emulador en `http://10.0.2.2:4000`.
  - Es solo para demostración, **no es infraestructura de producción**.
  - El HTTP sin cifrar solo funciona con `__DEV__`; en release se exige HTTPS.

## Seguridad
- No hay secretos en el cliente. `EXPO_PUBLIC_SYNC_URL` es solo una URL pública y se rechaza si lleva credenciales.
- **Deep links** (esquema `velocity`):
  - Las rutas son estáticas.
  - Las rutas desconocidas van a `+not-found`, que no muestra nada de la URL.
  - Los parámetros dinámicos que se añadan se validarán en el ViewModel. La UI no es el control de acceso.
- **Permisos Android efectivos:** INTERNET, ACCESS_NETWORK_STATE, CAMERA y VIBRATE (este último viene de la plantilla). Se eliminan explícitamente RECORD_AUDIO, READ/WRITE_EXTERNAL_STORAGE y SYSTEM_ALERT_WINDOW.

## Diseño
Los tokens están en `ui/theme.ts`. El contraste se calculó con la fórmula WCAG sobre blanco:

| Color | Contraste | Uso |
|---|---|---|
| ink | 15.60:1 | Texto principal |
| inkMuted | 6.07:1 | Texto secundario |
| tealText (#16805F) | 4.90:1 | Texto en verde |
| blueAction (#1F72AE) | 5.15:1 | Botones y texto de acción |
| Azul de marca #237FC2 | 4.30:1 | Solo rellenos e íconos |
| Teal de marca #32B894 | 2.49:1 | Solo rellenos e íconos |

Inter va incrustada con el plugin de `expo-font`.
