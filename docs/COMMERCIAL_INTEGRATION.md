# Integración comercial y operativa — Velocity (Fase 4, 2026-12-03)

> **Nota de vigencia (2026-12-04):** documento de diseño de su fase. El diseño sigue vigente en `main` @ `bce70cf`. Las listas de verificación en dispositivo marcadas como *pendientes* no tienen resultados registrados en el repositorio. Las cifras de pruebas de este documento son de su fecha. El estado actual está en `RUBRIC_TRACEABILITY.md` (Estado de entrega).

Este documento describe cómo los datos del Quote Builder llegan al listado, al PDF comercial, a los envíos y a los indicadores. Todos los datos son sintéticos.

## 1. Listado y detalle de cotizaciones
- **Tarjeta:** muestra el tipo de servicio (por ejemplo, "Marítimo · FCL"), estado comercial, vigencia, ruta y hasta dos especificaciones clave ("2 × 40' HC · 28,000 kg"). Cuando los cargos usan USD y NIO, añade la venta por moneda sin convertir ("Por moneda: US$ 3,200.00 + C$ 3,662.00"). También indica si la cotización tiene cambios pendientes de sincronizar.
- **Filtros nuevos:**
  - **Vigencia:** Vigentes, Por vencer o Vencidas. Solo aplica a cotizaciones abiertas (borradores y enviadas).
  - **Tipo de servicio:** solo ofrece los grupos que existen en los datos guardados. Se oculta cuando hay uno solo.
- **Combinación de filtros:** búsqueda, estado, vigencia y servicio se combinan. El número de cada opción ya tiene en cuenta los demás criterios activos, así que coincide con lo que se verá al seleccionarla. Implementación: `buildQuoteListView`, una función pura.
- **Cotizaciones históricas:** las que no tienen servicio estructurado muestran solo la modalidad ("Marítimo") y se agrupan como "sin especificar". **No se infiere ningún tipo de servicio.**
- **Detalle:** añade la tarjeta "Venta por moneda" cuando hay más de una moneda.

## 2. Documento comercial (Quote Studio / PDF)
- **DTO** (`toCommercialQuote`, lista explícita de campos permitidos). Contiene:
  - modalidad y tipo de servicio por separado;
  - especificaciones logísticas;
  - para cada línea: concepto, unidad de cobro, cantidad, precio unitario de **venta** y total de venta, en la moneda de la propia línea;
  - subtotales por categoría y moneda;
  - `totals` (uno por moneda);
  - total en la moneda de la cotización, solo si hay una tasa explícita;
  - nota de la tasa;
  - condiciones y exclusiones estándar.
- **Lo que nunca contiene:** costos, tarifas de proveedor, utilidad, margen, markup, notas internas, tokens, claves, versión ni metadatos de sincronización. La plantilla recibe solo este DTO, nunca la entidad.
- **Plantilla A4:**
  - tabla de cinco columnas con ancho fijo (Concepto, Unidad, Cantidad, Precio unitario, Total);
  - encabezado de columnas que se repite en cada página (`table-header-group`);
  - filas que no se parten entre páginas (`break-inside: avoid`);
  - cortes de palabra seguros para textos largos (`overflow-wrap: anywhere`);
  - tabla de totales por moneda;
  - lista "No incluye:".
  
  Todo el texto pasa por `escapeHtml`. La plantilla no tiene recursos remotos ni scripts, y su CSP es `default-src 'none'`.
- **Archivo:** el PDF temporal se borra al terminar de compartir, al salir de la pantalla y en cada arranque, igual que en la Fase 2.
- **Límite de seguridad:** un PDF compartido o guardado fuera de Velocity (correo, WhatsApp, Archivos) **queda fuera del almacenamiento cifrado de la app**. Velocity no puede protegerlo ni revocarlo. Por eso el documento contiene solo información comercial destinada al cliente.

## 3. Cotización aceptada → envío
- **Lo que transfiere la conversión:** una instantánea logística (`Shipment.logistics`) con:
  - referencia de la cotización;
  - servicio estructurado (modalidad, tipo, equipos, carga);
  - Incoterm y tipo de operación;
  - mercancía y tiempo de tránsito;
  - especificaciones formateadas;
  - notas operativas.
  
  Además copia la ruta, el cliente y la modalidad. **No copia costos, precios, tasa ni margen.**
- **Trazabilidad:**
  - El envío guarda `quoteId`.
  - Su referencia repite el sufijo de la cotización (COT-7F3A9C → ENV-7F3A9C).
  - El detalle muestra "Ver cotización COT-…".
  - El evento inicial dice "Creado desde COT-…".
- **Sin duplicados:**
  1. **Id determinista:** `shipmentIdForQuote(quoteId) = "s-" + quoteId`.
  2. **Comprobación transaccional:** dentro de la transacción exclusiva, si el registro ya existe se revierte la transacción y se devuelve el existente. No se crea una segunda operación en la cola.
  3. **Toques repetidos o simultáneos:** comparten la misma promesa en curso.
  4. **Reintentos de sincronización:** reenvían la misma operación, que el servidor trata de forma idempotente.
  5. **Dos dispositivos que convierten a la vez:** escriben el mismo id, así que el servidor responde con un **conflicto de versión**. El conflicto aparece en el centro de sincronización y nunca genera un duplicado.
  6. **Envíos anteriores a la Fase 4:** tienen id aleatorio. Se buscan primero por `quoteId`.
- **Operaciones de envío:** no se rediseñaron. Estados, eventos y evidencia funcionan igual.
- **Servidor:** `validPayload` valida la forma de `logistics`:
  - debe ser un objeto;
  - referencia de 64 caracteres como máximo;
  - especificaciones: arreglo de 40 objetos como máximo;
  - mismos límites del servicio que en las cotizaciones.

## 4. Indicadores (Panel y Análisis)
Todas las cifras salen de los registros locales. No hay tendencias, proyecciones ni referencias externas inventadas. USD y NIO nunca se suman.

| Indicador | Definición |
|---|---|
| Cotizaciones por tipo de servicio | Conteo de cotizaciones en cualquier estado. Las históricas se agrupan como "sin especificar" |
| Rentabilidad por tipo de servicio | Cotizaciones comprometidas (enviadas o aceptadas) en la moneda seleccionada. **Margen agregado = Σ utilidad / Σ venta**, no es un promedio de márgenes. Las cotizaciones con líneas en otra moneda sin tasa se excluyen y se informa cuántas son. Aquí aparece la comparación FCL / LCL y FTL / LTL |
| Rentabilidad por categoría de cargo | Líneas de cotizaciones comprometidas **en su propia moneda**, sin conversión. Las cotizaciones antiguas sin venta por línea se excluyen y se cuentan |
| Flete frente a cargos locales | Flete = categoría "Flete". Locales = origen, destino, transporte interno y almacenaje. Otros = aduana, recargos, seguro, impuestos y otros. Se calcula sobre la venta por línea |
| Por vencer / Vencidas | Borradores y enviadas, comparando con la fecha de hoy en Managua. "Por vencer" significa 3 días o menos. El estado comercial no cambia |
| Conversión | Aceptación = aceptadas / (aceptadas + rechazadas). Envíos = aceptadas que ya tienen un envío |

**Sin datos:** cuando no hay registros, cada sección se oculta o muestra su estado vacío. Ningún denominador cero produce una cifra; en su lugar se muestra "—".

El PDF no contiene ningún indicador.

## 5. Sincronización y ciclo de vida
Los campos nuevos (`Shipment.logistics`) viven dentro del `payload` cifrado con AES-256-GCM. El esquema SQL no cambió y no se migró ni borró ningún dato. La conversión sin conexión deja una sola operación en la cola, que se sincroniza al reconectar.

Los ViewModels nuevos y los modificados siguen liberando sus suscripciones en `detach()`. La autenticación y la autorización no cambiaron.

## 6. Verificación pendiente en el dispositivo
1. Filtrar por vigencia y por servicio con 3 o más tipos de servicio guardados.
2. Generar el PDF con más de 25 cargos y una descripción larga. Comprobar que:
   - el encabezado de la tabla se repite en cada página;
   - no hay filas cortadas;
   - los totales salen por moneda;
   - el PDF se puede compartir y luego desaparece de la caché.
3. Aceptar una cotización y tocar "Crear envío" varias veces rápido. Debe aparecer un solo envío, con la especificación logística y el enlace a la cotización.
4. Convertir sin conexión, matar la app, reabrirla y reconectar. El envío debe sincronizarse una sola vez.
5. Revisar Análisis con datos USD y NIO: secciones por servicio, por categoría, flete frente a locales y vigencia.
6. Rotar el dispositivo en Análisis y en el detalle del envío.

## 7. Limitaciones conocidas
- **Instantánea fija:** la instantánea del envío no sigue las ediciones posteriores de la cotización. Es intencional, porque refleja lo aceptado.
- **Envíos anteriores:** los creados antes de la Fase 4 no tienen instantánea y no se inventa una.
- **Conversión simultánea en dos dispositivos:** se resuelve manualmente como conflicto, no se fusiona sola.
- **Conversión limitada:** se basa solo en los estados guardados. No existe historial de fechas de decisión, así que no hay tiempos de cierre.
- **Exclusiones del análisis:** las cotizaciones sin tasa y las antiguas sin desglose quedan fuera del análisis correspondiente. Se informan, no se estiman.
- **PDF compartido:** fuera de la app, el PDF no está protegido por Velocity.
