# Velocity — Guion de la demostración en vivo (7–10 min)

> **Estado (2026-12-04):** según el autor, la defensa en vivo con este guion se realizó el 2026-12-04. Este documento se conserva como el guion preparado; no registra lo que ocurrió en la sesión.

**Presentación:** viernes 4 de diciembre de 2026, 2:00 p. m.
**Escenario (ficticio):** *Importadora Demo Pacífico* (Managua) solicita un **FCL 1×40HC de Shanghái a Corinto**. Todos los nombres, tarifas y cifras son sintéticos.

> **Declaración obligatoria:** el backend es un **servidor de demostración** que corre en la computadora del presentador y se publica con un túnel HTTPS de ngrok. **No es infraestructura de producción.**

## 1. Preparación (30 min antes)

### 1.1 Respaldo de los datos del servidor (no modifica nada)

```powershell
cd C:\Dev\velocity-mobile
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
Copy-Item -Recurse server\data "$HOME\velocity-backup-$stamp"
```

### 1.2 Iniciar el backend (ventana 1)

```powershell
cd C:\Dev\velocity-mobile
$env:TRUST_PROXY = "1"
npm run sync-server
```

Debe mostrar "servidor de DEMOSTRACIÓN en http://127.0.0.1:4000" y "Controles de demostración solo en este equipo: http://127.0.0.1:4001/demo/outage".

### 1.3 Iniciar el túnel (ventana 2)

```powershell
ngrok http 4000 --url=https://founder-armhole-twisty.ngrok-free.dev
```

Tunele **solo el 4000**, nunca el 4001.

### 1.4 Comprobar (ventana 3)

```powershell
Invoke-RestMethod https://founder-armhole-twisty.ngrok-free.dev/health      # ok=True
try { Invoke-RestMethod "https://founder-armhole-twisty.ngrok-free.dev/sync/pull?since=0" } catch { $_.Exception.Response.StatusCode.value__ }   # 401
```

### 1.5 Teléfono

- APK instalado (ver `docs/RELEASE_READINESS.md` §5). Sesión iniciada, indicador **Al día**.
- Brillo alto, "No molestar" activado, batería > 50 %.
- Grabar en video **antes** de la clase un ensayo completo (respaldo, §7).

## 2. Guion

| Min | Paso | Qué mostrar | Qué decir (rúbrica) |
|---|---|---|---|
| 0:00 | 1. Inicio y sesión | Inicio con métricas; Perfil → "Sesión activa", servidor alcanzable | Necesidad logística en Nicaragua; MVVM: la vista no toca red ni SQL |
| 1:00 | 2–4. Nueva cotización FCL | Marítimo · FCL, 1×40HC, Shanghái → Corinto, Incoterm FOB; cargos del catálogo (flete, origen, destino, aduana) | Formularios dependientes del servicio; catálogo sin tarifas inventadas |
| 2:30 | 5–6. Cálculos y vigencia | Utilidad, margen y markup; fecha con el calendario | Margen = utilidad / venta; enteros en centavos; USD y NIO nunca se suman sin tasa |
| 3:30 | 7. **Caída de red** | Activar **modo avión** → indicador **Sin conexión** | Estados explícitos Loading / Success / Error / Offline |
| 4:00 | 8. Persistencia offline | Editar la cotización → **Sin conexión · N**; Perfil → cola | Escritura + cola en **una transacción** SQLite; cada registro cifrado AES-256-GCM con clave en Android KeyStore |
| 5:00 | 9. PDF offline | Generar PDF sin red | DTO comercial con lista de campos permitidos: sin costos ni margen |
| 5:30 | 10. Reinicio offline *(solo si C6 pasó en la QA)* | Cerrar la app y reabrirla en modo avión | La base local y la cola sobreviven al proceso |
| 6:30 | 11. Reconexión | Quitar modo avión → **Sincronizando** → **Al día** | Reintento al reconectar y al volver a primer plano; Idempotency-Key; una sola ejecución a la vez |
| 7:30 | 12–13. Aceptar → envío | Aceptada → Crear envío → Ver envío (referencia de la cotización) | Id derivado de la cotización: sin duplicados aunque se toque dos veces |
| 8:30 | 14. Evidencia | Capturar evidencia (permiso contextual) | La foto se cifra y el temporal en claro se borra |
| 9:15 | 15. Análisis | Rentabilidad por servicio y categoría | Margen agregado = Σ utilidad / Σ venta, no promedio de márgenes |

Si el tiempo se acaba, sacrifique 14 y 15, nunca 7–11.

## 3. Caída del servidor (opcional, 1 min)

Distinta de la caída de red: el teléfono tiene Internet, pero el backend no responde.

```powershell
# Simular caída (solo desde la PC; el puerto 4001 no está en el túnel)
Invoke-RestMethod -Method Post -ContentType 'application/json' -Body '{"enabled":true}' http://127.0.0.1:4001/demo/outage
# Hacer un cambio en el teléfono  ->  "Servidor caído · 1"
# Recuperar
Invoke-RestMethod -Method Post -ContentType 'application/json' -Body '{"enabled":false}' http://127.0.0.1:4001/demo/outage
# -> "Al día"
```

No detenga el proceso de Node para esta prueba: el control de caída es reversible al instante y no toca los datos.

## 4. Estados de sincronización esperados

| Indicador | Significado |
|---|---|
| **Al día** | El servidor confirmó todas las operaciones |
| **N pendientes** | Hay operaciones en cola y hay conexión |
| **Sincronizando** | Ciclo en curso |
| **Sin conexión · N** | El teléfono no tiene red |
| **Servidor caído · N** | Hay red, pero el backend o el túnel no responden |
| **Sin respuesta · N** | Tiempo de espera agotado |
| **Inicie sesión · N** | Sin sesión o sesión vencida; la cola se conserva |
| **N por revisar** | Conflictos u operaciones fallidas en Perfil |

## 5. Si falla la red del aula

- La demo de **modo avión** no necesita red: los pasos 7–10 funcionan igual.
- Para la reconexión (paso 11), use los datos móviles del teléfono o un hotspot de otro teléfono. La PC también necesita Internet para ngrok.
- Si no hay ninguna red: muestre la cola en Perfil y explique el flujo de reconexión en la pizarra; luego muestre el video de respaldo.

## 6. Si falla ngrok

1. En la ventana 2: Ctrl+C y vuelva a ejecutar `ngrok http 4000 --url=https://founder-armhole-twisty.ngrok-free.dev`.
2. Mientras tanto, la app muestra **Servidor caído · N** y sigue funcionando: úselo como demostración de resiliencia.
3. Si el dominio no levanta (cuenta, límite de la cuenta gratuita): **no** cambie de dominio, porque el APK tiene la URL incrustada. Siga con la demo offline y el video.

## 7. Plan de respaldo

| Problema | Respaldo |
|---|---|
| El APK no instala o falla al abrir | Expo Go: `npx expo start --tunnel --clear` (lee `.env.local` con la misma URL) y escanear el QR |
| Falla el teléfono Android | iPhone con Expo Go (el flujo ya corrió allí según el usuario) |
| Todo falla | Video del ensayo + explicación de arquitectura en la pizarra |

## 8. Puntos para la defensa técnica (pizarra)

1. **Capas:** View → ViewModel (`useSyncExternalStore`) → Repository → Infrastructure. Las vistas no importan red, SQL ni criptografía.
2. **Ciclo de vida:** `ViewModel.attach/detach`; `track()` libera listeners, timers y `AbortController` al salir de la pantalla; resultados tardíos descartados por generación.
3. **Offline-first:** lectura local primero; escritura + outbox en una transacción; push en orden por entidad, Idempotency-Key, versión optimista (409 = conflicto visible, nunca descartado), reintentos acotados (5) con backoff; pull por cursor sin sobrescribir trabajo local pendiente.
4. **Seguridad:** AES-256-GCM por registro con AAD `tabla:id`; clave de 256 bits en Android KeyStore (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`); token de sesión solo en KeyStore; sin secretos en el APK (la URL del backend es pública por diseño); `allowBackup=false`; servidor con scrypt, tokens de 256 bits guardados como SHA-256, aislamiento por organización y límites de intentos.
5. **Ingeniería inversa:** el bundle Hermes se puede descompilar; por eso no contiene secretos. No prometemos protección absoluta.

## 9. Limitaciones que se deben declarar con honestidad

- El backend es de **desarrollo**: depende de la PC y del túnel; el estado del servidor no está cifrado en reposo (datos sintéticos).
- La base local **no** está cifrada completa: se cifra cada registro comercial; ids, versiones, fechas y estado de la cola quedan en claro (ver `docs/SECURITY.md`).
- **No hay bloqueo propio de la app:** los datos locales se protegen con el bloqueo del teléfono y la clave del KeyStore; cerrar sesión no oculta los datos ya guardados en el dispositivo.
- Un PDF compartido sale del almacenamiento cifrado y no se puede revocar.
- El ícono de la app es el genérico de la plantilla.
- Lo que no se haya probado en la QA de la mañana debe presentarse como "no verificado en dispositivo".
