# Seguridad de conectividad y sesión — Velocity (Fase 1, 2026-12-03)

**Alcance:** autenticación, autorización, transporte y sincronización entre la app y el servidor de **desarrollo**. El cifrado local (SQLite con AES-256-GCM por registro, claves en SecureStore y evidencia fotográfica cifrada) se describe en `ARCHITECTURE.md` y no cambió en esta fase.

**Documentos relacionados (2026-12-04):**
- Modelo de amenazas consolidado (robo de datos locales, ingeniería inversa, deep links): `THREAT_MODEL.md`.
- Barrido de secretos de la entrega: `FINAL_AUDIT.md` §7.
- Recordatorio: el almacenamiento JSON del servidor (`server/data/state.json`) **no está cifrado en reposo** y solo es adecuado para la demostración académica con datos sintéticos.

## Hallazgos que motivaron la fase

1. **URL del backend derivada de Metro (corregido en la fase anterior).** Con `expo start --tunnel` la app apuntaba a `*.exp.direct:4000`, un host que solo reenvía Metro. Ahora la URL es explícita: `EXPO_PUBLIC_SYNC_URL`.
2. **Sin autenticación real.** `POST /auth/demo-session` entregaba un token a cualquiera. Exponer ese servidor por un túnel habría hecho públicos todos los registros.
3. **Sin autorización por registro.** `/sync/pull` devolvía todos los registros a cualquier token.
4. **Controles de demostración "solo loopback" expuestos por el túnel.** El agente de ngrok se conecta al servidor desde `127.0.0.1`, así que la comprobación por dirección de origen **no** protegía `/demo/outage` ni `/demo/touch` frente a Internet.
5. **Errores menores encontrados en las pruebas:**
   - un cuerpo de más de 64 KB cortaba la conexión sin responder 413;
   - una llamada a `run()` durante una sincronización volvía sin esperarla.

## Autenticación (servidor)

| Control | Implementación |
|---|---|
| Verificación de credenciales | `POST /auth/login`. Usuarios en `server/data/users.json` (no versionado), creados con `npm run users -- add`. No hay cuentas predeterminadas ni contraseñas en el código |
| Hash de contraseñas | `scrypt` de `node:crypto` (KDF de memoria dura, RFC 7914), N=2^17, r=8, p=1, sal aleatoria de 16 bytes por usuario; comparación con `timingSafeEqual` |
| Enumeración de usuarios | Un usuario inexistente se compara contra un hash ficticio del mismo costo; la respuesta es idéntica (`401 invalid_credentials`) |
| Tokens de sesión | 256 bits aleatorios (`randomBytes`). El servidor guarda **solo el SHA-256**, así que una copia de `state.json` no permite reutilizarlos |
| Expiración | 8 h (`expiresAt` en la respuesta). Un token vencido responde `401 session_expired` y se elimina. `POST /auth/logout` revoca el token |
| Límite de intentos | Login: 10 por IP y 5 fallos por cuenta cada 15 min (`429` + `Retry-After`). API: 300 solicitudes/min por IP. Detrás de ngrok, `TRUST_PROXY=1` usa **la última** entrada de `X-Forwarded-For` (la que agrega el proxy); las anteriores las controla el cliente y se ignoran (auditoría V-01, 2026-12-03) |
| Registros (logs) | Solo método y ruta. Nunca cabeceras, cuerpos, tokens, contraseñas ni parámetros de consulta |

## Autorización

- Cada registro tiene `orgId`. Un usuario solo puede leer (`pull`, `GET /entities`) y escribir (`push`) registros de su organización.
- Si otra organización intenta escribir un registro existente, el servidor responde `403`. Si intenta leerlo, responde `404`, sin revelar que existe.
- Un `opId` ya aplicado por otra organización responde `403`.
- Los registros antiguos sin organización se asignan a `demo` al cargarlos; no se borra nada. Los tokens de demostración del formato anterior (en texto plano y sin usuario) se descartan.

## Validación y robustez

- `Content-Type: application/json` obligatorio (`415`). JSON inválido responde `400`. Más de 64 KB responde `413` y cierra la conexión.
- Identificadores con `^[A-Za-z0-9-]{1,64}$`, entidades permitidas `quote` y `shipment`, `baseVersion` entero, el `payload.id` debe coincidir, y hay límites de longitud y de cantidad de líneas y eventos.
- Errores genéricos (`internal_error`), sin trazas.
- Tiempos máximos del servidor: 10 s para cabeceras y 15 s por solicitud.
- Cabeceras: `Cache-Control: no-store`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- El servidor escucha por defecto solo en `127.0.0.1` y se publica únicamente a través del túnel. Los controles de demostración viven en un segundo puerto (`4001`) ligado a loopback, que no se tunela.

## Cliente móvil

- **Credenciales:**
  - La sesión (token, expiración, usuario y organización) se guarda **solo en SecureStore** (Keychain/KeyStore, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`).
  - La contraseña solo existe durante la solicitud de login: no se guarda en estado, disco ni logs.
- **Sin secretos en el bundle:** `EXPO_PUBLIC_SYNC_URL` es solo una URL pública (se rechaza si incluye credenciales). El authtoken de ngrok vive en la PC, fuera del proyecto.
- **Transporte:**
  - HTTPS obligatorio hacia hosts públicos.
  - HTTP solo en desarrollo (`__DEV__`) y hacia IPs privadas.
  - Las compilaciones de producción solo aceptan HTTPS.
- **Tiempos y cancelación:**
  - `HttpClient` aplica un timeout (4 s para `/health`, 8 s por defecto, 15 s para el login) y admite cancelación con `AbortController`.
  - Ninguna excepción de red escapa: todo se devuelve como `Result`.
- **Diagnóstico diferenciado:** sin Internet, servidor no disponible, tiempo agotado, inicio de sesión requerido, error del servidor, pendientes y al día.
  - *Al día* solo aparece cuando el servidor confirmó todas las operaciones enviables y la descarga terminó.

## Política de sesión local (offline)

1. Los datos locales **no** dependen de la sesión remota. Están cifrados con una clave ligada al dispositivo (SecureStore) y se protegen con el bloqueo del sistema operativo. Un usuario que ya inició sesión puede seguir trabajando sin conexión aunque la sesión expire.
2. **Propietario del espacio de trabajo:** la primera cuenta que inicia sesión en el dispositivo queda registrada en SecureStore como propietaria. Las operaciones encoladas en el dispositivo, incluidas las creadas antes de ese primer inicio de sesión, se envían **solo** con una sesión de esa cuenta.
3. Si otra cuenta intenta iniciar sesión, la app rechaza la sesión, la revoca en el servidor y conserva intactos el propietario, los datos y la cola. Así nunca se atribuyen operaciones pendientes a otro usuario.
4. **Sesión vencida o revocada (401):** se elimina el token, el estado pasa a *Inicie sesión* y **se conservan** todos los cambios y la cola. No hay reintentos automáticos sin credenciales; al volver a iniciar sesión se reanuda el envío en orden.
5. **Cerrar sesión** revoca el token en el servidor (si es alcanzable) y lo borra del dispositivo; los datos locales se conservan.
6. **Limitación:** no hay un flujo para transferir un dispositivo a otra cuenta. Requeriría borrar el espacio de trabajo local y está fuera de esta fase, porque no se reinician bases de datos.
7. **Acceso a datos locales (aclarado en la auditoría final, hallazgo V-05).** La sesión autoriza **la sincronización**, no la lectura local. Quien tenga el teléfono **desbloqueado** puede abrir Velocity y ver los datos guardados, con o sin sesión y también después de *Cerrar sesión*. Controles vigentes: clave en KeyStore/Keychain solo legible con el dispositivo desbloqueado y solo en este dispositivo, `allowBackup=false`, cifrado por registro (una copia del archivo SQLite no es legible sin la clave). **No** existe bloqueo propio de la app (PIN o biometría). Añadirlo requiere `expo-local-authentication` y, por tanto, un [DEPENDENCY RFC] aprobado; queda como recomendación para después de la entrega.

## Metadatos que quedan en claro en SQLite (inventario de la auditoría final)

El archivo `velocity.db` **no está cifrado completo**: se cifra cada carga comercial (`payload`). Una copia del archivo (dispositivo con root o extracción forense) revela solo lo siguiente:

| Tabla | Columnas en claro | Qué puede inferirse |
|---|---|---|
| `quotes`, `shipments` | `id`, `version`, `synced_version`, `updated_at` | Cantidad de registros, ritmo de edición, si hay cambios sin sincronizar. Los ids de los datos sintéticos (`DEMO-Q-0001`) son legibles; los nuevos son UUID |
| `shipments` | `id` = `s-<id de la cotización>` | **Qué cotización generó cada envío** (vínculo, sin montos ni cliente) |
| `sync_outbox` | `entity`, `entity_id`, `seq`, `base_version`, `entity_version`, `attempts`, `status`, `last_error`, fechas | Qué registros tienen cambios pendientes y en qué orden. `last_error` contiene solo mensajes genéricos ("Error del servidor (500).") |
| `drafts` | `id` (`new` o id de la cotización), `updated_at` | Que existe un borrador y de qué cotización |
| `app_meta` | `sync_cursor`, `key_check` (cifrado) | Posición de sincronización |
| Todas | Longitud del texto cifrado | Tamaño aproximado de cada registro |

Archivos auxiliares: el modo WAL (`velocity.db-wal`) y las páginas libres contienen las mismas filas, es decir, solo texto cifrado y los metadatos anteriores. Los PDF comerciales son archivos en claro temporales en la caché (`quote-exports/`), borrados tras compartir, al salir de la pantalla y en cada arranque. La foto de la cámara existe en claro solo hasta que se cifra (se borra en `finally`).

## Auditoría final (2026-12-03): cambios de seguridad

- **V-01 (alta):** `TRUST_PROXY` tomaba la **primera** dirección de `X-Forwarded-For`, que controla el cliente. Rotándola se evitaban los límites por IP del login y de la API a través de ngrok. Ahora se usa la última. Pruebas: `sync-server.test.ts` → "client address behind a trusted proxy".
- **V-03 (media):** las respuestas del túnel (HTML 404 de un endpoint de ngrok apagado, 502/504 con el backend detenido) se mostraban como "Error" o "Error del servidor", y un 502 en mitad del envío gastaba intentos. Ahora se clasifican como **Servidor caído** y no consumen intentos. Pruebas: `sync-engine.test.ts`.

## Integridad de la sincronización (sin cambios de diseño, ahora con más pruebas)

- Outbox transaccional, orden por entidad, `Idempotency-Key` igual al id de la operación, y versiones optimistas (409 → conflicto visible).
- Reintentos acotados: `MAX_ATTEMPTS = 5` con backoff exponencial (2 s → 60 s); después la operación queda en *fallida*, visible y reintentable a mano. Un `403` se marca como fallida de inmediato.
- Una sola ejecución a la vez: las solicitudes que llegan durante una ejecución se agrupan en **un** ciclo adicional y comparten la misma promesa.
- Persistencia del servidor: escritura atómica (archivo temporal + `rename`). Una prueba reinicia el servidor sobre el mismo archivo y comprueba que se conservan los registros, la idempotencia y las sesiones.

## Amenazas y límites conocidos

| Amenaza | Mitigación | Límite |
|---|---|---|
| Fuerza bruta de contraseñas | scrypt costoso + límite por cuenta e IP | El límite vive en memoria y se reinicia con el proceso |
| Robo de `state.json` / `users.json` | Hashes de tokens y contraseñas; permisos `0600` (sin efecto real en Windows) | Los payloads de negocio del servidor no están cifrados en reposo (datos sintéticos) |
| Token robado del dispositivo | Keychain/KeyStore, solo este dispositivo, expira en 8 h, revocable | Sin vinculación criptográfica del token al dispositivo |
| Interceptación de red | HTTPS terminado en ngrok; la app rechaza HTTP público | Entre ngrok y el servidor local el tráfico va por loopback en la misma PC |
| Exposición de controles de demostración | Puerto separado en loopback, no tunelado | — |
| Ingeniería inversa del bundle | Sin secretos en el cliente | No se promete protección absoluta; en Expo Go el binario es el de Expo |
| PDF comercial compartido fuera de la app (Fase 4) | DTO con lista de campos permitidos (sin costos, margen, notas internas ni metadatos), texto escapado, sin recursos remotos, PDF temporal borrado tras compartir | Una vez compartido, queda fuera del almacenamiento cifrado de Velocity y no se puede revocar |
| Envío duplicado por toques repetidos o reintentos (Fase 4) | Id derivado de la cotización, comprobación en la transacción exclusiva, operación idempotente en el servidor | Dos dispositivos simultáneos generan un conflicto que se resuelve manualmente |
| Disponibilidad | Offline-first, cola persistente | Depende de que la PC y el túnel estén encendidos (infraestructura de desarrollo) |
