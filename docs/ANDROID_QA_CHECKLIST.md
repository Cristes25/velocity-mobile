# Velocity — Lista de verificación en Android físico (APK)

> **Estado de entrega (2026-12-04):** el APK de esta lista se compiló (EAS build `da0a5ca9-8219-451a-8005-2e82684018cf`, commit `bce70cf`) y el autor informa que se usó en la defensa en vivo. **Las columnas de resultados siguen vacías:** ninguna fila se registró en el repositorio, por lo que ningún resultado de esta lista debe citarse como verificado. Si existen notas, capturas o videos de la prueba, complételas aquí antes de citarlas.

**Fecha prevista:** 2026-12-04, mañana. **Presentación:** 2:00 p. m.
**Build:** APK de EAS, perfil `preview` (`eas.json`), paquete `edu.cop3655.velocity`, versión 1.0.0 (versionCode 1).
**Backend:** `https://founder-armhole-twisty.ngrok-free.dev` (servidor de **desarrollo** en la PC + túnel ngrok).

> Ningún resultado de esta lista está verificado todavía. Complete **Resultado real**, **Estado** (PASS / FAIL / BLOQUEADO / N/A) y **Evidencia** (nombre de captura o video) solo después de ejecutar cada prueba en el teléfono.
> Datos: use solo clientes y cifras ficticias ("Importadora Demo …").

**Dispositivo:** marca/modelo ________ · Android ____ · navegación por gestos / botones ____

## Prioridad de ejecución (si el tiempo es corto)

1. **P0 — bloqueantes de la demo:** A1–A5, B1, B6–B9, C1–C11, D4.
2. **P1 — rúbrica:** B2–B5, B10–B13, D1–D3, D5–D8.
3. **P2 — pulido:** el resto.

## A. Instalación y arranque

| ID | Prueba | Resultado esperado | Resultado real | Estado | Evidencia |
|---|---|---|---|---|---|
| A1 | Descargar el APK desde el enlace de EAS e instalarlo (permitir "fuentes desconocidas" para el navegador si Android lo pide) | Se instala como **Velocity**. No pide Expo Go | | | |
| A2 | Con la PC **apagada o Metro detenido**, abrir la app | Arranca sola (no depende de Metro) | | | |
| A3 | Ícono y pantalla de inicio | Ícono visible en el lanzador; splash oscuro sin destello blanco. *Nota: el ícono actual es el genérico de la plantilla de Expo (hallazgo V-09)* | | | |
| A4 | Primera apertura: pantalla de arranque | Pasa de "cargando" a Inicio. Si aparece un error de almacenamiento seguro, **anotar el texto exacto** | | | |
| A5 | Perfil → Iniciar sesión con el usuario demo (backend encendido) | "Sesión activa"; el indicador pasa a **Al día**; Perfil muestra el servidor como alcanzable | | | |
| A6 | Cerrar la app por completo (quitar de recientes) y abrirla | Sigue con "Sesión activa" (sesión restaurada desde el KeyStore) y los datos siguen ahí | | | |
| A7 | Perfil → centro de seguridad | Muestra una muestra de carga cifrada que empieza por `v1:` (no texto legible), clave en KeyStore | | | |
| A8 | Usuario o contraseña incorrectos | Mensaje "Usuario o contraseña incorrectos."; no se guarda nada | | | |

## B. Flujo comercial

| ID | Prueba | Resultado esperado | Resultado real | Estado | Evidencia |
|---|---|---|---|---|---|
| B1 | Nueva cotización **Marítimo · FCL** (1×40HC), Shanghái → Corinto | Aparecen campos de contenedores; no aparecen campos de LCL | | | |
| B2 | Nueva cotización **Marítimo · LCL** | Aparecen bultos, peso y volumen; desaparecen contenedores (confirma antes de borrar datos) | | | |
| B3 | Nueva cotización **Terrestre · FTL** | Equipo (rastra) y unidades | | | |
| B4 | Nueva cotización **Terrestre · LTL** | Bultos/peso; sin equipo dedicado | | | |
| B5 | Cambiar de servicio con datos ya escritos | Pide confirmación antes de borrar campos dependientes | | | |
| B6 | Agregar cargos: Categoría → Concepto (catálogo) y un concepto personalizado | Las hojas se abren y cierran bien; **el teclado no tapa el campo activo** | | | |
| B7 | **Teclado (Android edge-to-edge):** escribir en un campo del final del formulario (notas, último cargo) | El campo queda visible encima del teclado y se puede desplazar. **Si queda tapado, anotar pantalla y campo (hallazgo V-07)** | | | |
| B8 | Vigencia con el calendario | Se elige la fecha; la etiqueta Vigente / Próxima a vencer coincide con la fecha de Managua | | | |
| B9 | Cálculos: un cargo con costo 2000 USD y venta 2500 USD | Utilidad 500 USD; margen 20 %; markup 25 % | | | |
| B10 | Línea en NIO dentro de una cotización USD sin tasa | No suma monedas: pide tasa explícita o muestra totales por moneda | | | |
| B11 | Vista comercial y PDF → Generar PDF → Compartir PDF (p. ej., a Gmail o Drive) | Se abre el menú nativo; el destino **recibe el archivo completo** (abrirlo y comprobar). *Riesgo V-08: algunas apps leen el archivo tarde* | | | |
| B12 | Revisar el PDF recibido | Sin costos, utilidad, margen, markup ni notas internas; solo precios de venta y totales | | | |
| B13 | Imprimir (vista previa del sistema) | Se abre la vista de impresión de Android | | | |
| B14 | Marcar la cotización como **Aceptada** → **Crear envío** | Se crea un envío con la referencia de la cotización; botón "Ver envío" | | | |
| B15 | Tocar "Crear envío" varias veces / volver y repetir | Un solo envío (sin duplicados) | | | |
| B16 | Análisis | Rentabilidad por servicio y categoría con datos reales; USD y NIO separados; sin cifras inventadas | | | |

## C. Offline-first (prueba central de la rúbrica)

| ID | Prueba | Resultado esperado | Resultado real | Estado | Evidencia |
|---|---|---|---|---|---|
| C1 | Con sesión iniciada y **Al día**, activar **modo avión** y apagar Wi-Fi | Indicador **Sin conexión** | | | |
| C2 | Crear una cotización nueva sin conexión | Se guarda; indicador **Sin conexión · 1** | | | |
| C3 | Editar esa cotización (cambiar un precio) | Se guarda; **Sin conexión · 2** | | | |
| C4 | Perfil → centro de sincronización | Lista 2 operaciones pendientes, en orden | | | |
| C5 | **Cerrar la app por completo** (quitar de recientes) | — | | | |
| C6 | Abrir la app **sin conexión** (arranque en frío offline) | Arranca; la cotización y su última edición están ahí; siguen 2 pendientes | | | |
| C7 | Empezar otra cotización, escribir datos, mandar la app a segundo plano, volver | El borrador se conserva | | | |
| C8 | Generar el PDF sin conexión | Se genera (no necesita red) | | | |
| C9 | Desactivar modo avión | Pasa por **Sincronizando** a **Al día** en pocos segundos | | | |
| C10 | En la PC: `Invoke-RestMethod http://127.0.0.1:4000/health` y revisar en otro dispositivo o en Perfil que no hay duplicados | Una sola cotización, versión final correcta | | | |
| C11 | Repetir C1–C9 con la cotización abierta en pantalla | Sin cierres ni pantallas en blanco | | | |

## D. Ciclo de vida y hardware

| ID | Prueba | Resultado esperado | Resultado real | Estado | Evidencia |
|---|---|---|---|---|---|
| D1 | Girar el teléfono en lista, editor y detalle | El contenido se reacomoda; no se pierde lo escrito | | | |
| D2 | Segundo plano 30 s y volver | Vuelve al mismo lugar; dispara sincronización si hay pendientes | | | |
| D3 | Navegar rápido entre pestañas y abrir/cerrar el editor varias veces | Sin cierres; sin datos de una cotización en otra | | | |
| D4 | **Botón/gesto Atrás de Android** desde editor, detalle, PDF, cámara | Vuelve a la pantalla anterior; en la raíz sale de la app. El editor conserva el borrador | | | |
| D5 | Envío → Capturar evidencia → **Denegar** permiso | Mensaje claro; botón "Abrir ajustes" si se denegó para siempre; "Cancelar" vuelve | | | |
| D6 | Conceder permiso y capturar | "Cifrando…" y vuelve al envío con la evidencia; **no aparece en la galería** | | | |
| D7 | Con la cámara abierta, mandar la app a segundo plano y volver; luego cerrar la cámara | El indicador de cámara de Android se apaga al salir | | | |
| D8 | **Caída del servidor** (en la PC: `Invoke-RestMethod -Method Post -ContentType 'application/json' -Body '{"enabled":true}' http://127.0.0.1:4001/demo/outage`) y hacer un cambio | Indicador **Servidor caído · 1**; la app sigue funcionando | | | |
| D9 | Restaurar (`'{"enabled":false}'`) | **Al día** sin intervención | | | |
| D10 | Detener ngrok (Ctrl+C) y hacer un cambio | **Servidor caído · 1** (no "Error"); al reiniciar ngrok vuelve a **Al día** | | | |
| D11 | Cerrar sesión | Los datos siguen visibles en el dispositivo (política documentada, hallazgo V-05); los cambios nuevos quedan como **Inicie sesión · N** | | | |

## Si algo falla

- Anote el ID, la pantalla, el texto exacto del error y la hora.
- **No borre datos de la app** ni la desinstale: borrar datos destruye la clave del KeyStore y la base cifrada local.
- Para la demo, use el respaldo descrito en `docs/DEMO_RUNBOOK.md` §7.
