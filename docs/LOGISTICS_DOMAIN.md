# Dominio logístico y motor de precios: Velocity (Fase 2, 2026-12-03)

> **Nota de vigencia (2026-12-04):** documento de diseño de su fase. El diseño sigue vigente en `main` @ `bce70cf`. Las listas de verificación en dispositivo marcadas como *pendientes* no tienen resultados registrados en el repositorio. Las cifras de pruebas de este documento son de su fecha. El estado actual está en `RUBRIC_TRACEABILITY.md` (Estado de entrega).

**Alcance:**
- el modelo de servicios logísticos;
- la validación de dominio;
- el modelo de cargos;
- el motor de precios;
- la compatibilidad con datos anteriores.

No incluye el rediseño del editor de cotizaciones (Quote Builder). La sección 7 explica cómo integrarlo.

**Datos:** todos los ejemplos son sintéticos. El código **no** incluye tarifas, impuestos, recargos porcentuales ni tipos de cambio oficiales.

## 1. Archivos

| Archivo | Contenido |
|---|---|
| `src/domain/logistics.ts` | Tipos de servicio por modalidad, equipos, especificaciones de carga, Incoterms, cálculos físicos (volumen, peso volumétrico, W/M) y filas de especificación para el cliente |
| `src/domain/charges.ts` | Unidades de cobro y la precisión que admite cada una |
| `src/domain/money.ts` | `Money`, más cantidades exactas (`parseQuantity` y `multiplyByQuantity`) y conversión exacta |
| `src/domain/pricing.ts` | Motor de precios (`priceCharge`, `priceQuote`, `quoteFinancials`) |
| `src/domain/quote-validation.ts` | Validación central con dos niveles (`draft` / `issue`) |
| `src/domain/quote-rules.ts` | Formulario → modelo (`validateQuoteDraft`), normalización y compatibilidad |

Todo el dominio es puro: no hace I/O, no depende de React y se prueba sin interfaz.

## 2. Modelo de servicio

`Quote.mode` es la **línea de servicio** (`ServiceLine`): `air`, `sea`, `land`, `local` o `customs`. `Quote.service` (opcional) describe qué se cotiza:

| Caso | `service.freight` | `service.customs` | `Quote.mode` |
|---|---|---|---|
| Solo transporte | especificación | `null` | modalidad del transporte |
| Solo aduana | `null` | especificación | `customs` |
| Transporte + aduana | especificación | especificación | modalidad del transporte |
| Cotización anterior / sin especificar | (sin `service`) | | la que tenía; **nunca se infiere un tipo de servicio** |

| Modalidad | Tipos de servicio | Especificación |
|---|---|---|
| Marítimo | FCL | Líneas de contenedor (tipo y cantidad; **varios tipos en una misma cotización**), peso de la carga, días libres (opcional), descripción. Tipos: 20' GP, 40' GP, 40' HC, 20' Reefer, 40' Reefer, Open Top, Flat Rack, Otro (Otro requiere nota) |
| Marítimo | LCL | Bultos (cantidad y tipo), peso bruto (kg), volumen (CBM), dimensiones, W/M cobrable explícito (opcional), descripción |
| Terrestre | FTL | Tipo de equipo terrestre, unidades, peso, descripción |
| Terrestre | LTL | Pallets o bultos, peso bruto, volumen, dimensiones, descripción |
| Aéreo | General, Express, Consolidado | Piezas, peso bruto, dimensiones, factor volumétrico de la cotización, peso cobrable explícito (opcional), descripción |
| Local | Dedicado, Consolidado | Tipo de equipo local, unidades, distancia estimada (opcional), descripción |
| Aduana | — | Régimen (importación, exportación o tránsito) y detalle |

- **Tipos de equipo:** los catálogos de camión y de equipo local son categorías genéricas, sin tarifas. Un tipo de otro catálogo es inválido; por ejemplo, un contenedor como equipo FTL o una pickup en FTL.
- **Medidas y cantidades:** las medidas son números con 3 decimales como máximo (2 en la práctica para cm). Los conteos son enteros positivos.

## 3. Convenciones de cálculo físico

- **Volumen:** Σ cantidad × largo × ancho × alto (cm) ÷ 1.000.000 → CBM. Se calcula en enteros exactos (BigInt) sobre milésimas.
- **Peso volumétrico aéreo:** Σ cantidad × L × A × H (cm³) ÷ factor (cm³/kg).
  - **El factor lo define cada cotización** (depende del transportista y del servicio; p. ej. 6000 o 5000). La app **no impone ni asume** un factor.
  - Sin factor no hay peso volumétrico.
- **Peso cobrable aéreo:**
  - Si se indica un valor explícito, se usa ese (cubre redondeos y mínimos del transportista).
  - Si no, máx(peso bruto, peso volumétrico) cuando ambos se conocen.
  - El valor explícito no puede ser menor que el peso bruto. Si es menor que el volumétrico, solo se advierte.
- **W/M (LCL), convención elegida:** 1 W/M = 1 CBM o 1.000 kg, lo que resulte mayor. Es la convención habitual en carga marítima consolidada.
  - No es universal: navieras y consolidadores pueden aplicar otras relaciones o mínimos.
  - Por eso la especificación admite un **W/M cobrable explícito**, que siempre prevalece.
- **Cantidad sugerida por unidad de cobro** (`suggestedChargeQuantity`):

  | Unidad | Cantidad sugerida |
  |---|---|
  | Contenedor | Total de contenedores |
  | Unidad de transporte | Unidades |
  | kg | Peso cobrable (aéreo) o peso bruto |
  | CBM | Volumen |
  | W/M | W/M cobrable |
  | Pallet / bulto | Bultos |
  | Día | Días libres |
  | Fijo / embarque | 1 |

  Solo prellena el campo: el usuario decide.

## 4. Validación de dominio (`validateQuoteDomain`)

**Nivel `draft` (guardar):** la cotización puede estar incompleta, pero lo que contiene debe ser coherente:
- enumeraciones válidas y una combinación válida de modalidad y servicio;
- conteos enteros positivos y medidas no negativas, con 3 decimales como máximo;
- equipos propios del servicio;
- Incoterm aplicable;
- unidad y cantidad de cada cargo coherentes, y totales iguales a cantidad × precio unitario;
- monedas con tasa explícita;
- línea de servicio coherente con la especificación.

**Nivel `issue` (marcar como enviada o aceptada, y convertir en envío):** además, exige la información esencial del servicio:

| Servicio | Datos obligatorios |
|---|---|
| FCL | Contenedores, peso y descripción |
| LCL / LTL | Bultos, peso, volumen y descripción |
| FTL | Equipo, unidades, peso y descripción |
| Aéreo | Piezas, peso y descripción, y que el peso cobrable sea determinable |
| Local | Equipo, unidades y descripción |
| Aduana | Régimen |

En todos los casos se exige al menos un cargo y una venta total mayor que cero. Una cotización solo de aduana no puede llevar cargos de flete internacional.

**Dónde se aplica:**
- `LocalQuoteRepository.changeStatus('sent' | 'accepted')` y `LocalShipmentRepository.createFromQuote` lanzan `QuoteValidationError`, una subclase de `InvalidTransitionError`, así que las pantallas existentes muestran el mensaje sin cambios.
- Se valida otra vez al aceptar o convertir porque los datos pueden haber llegado por sincronización.

**Incoterms 2020:**

| Línea de servicio | Incoterms admitidos |
|---|---|
| Marítimo | Las 11 reglas |
| Aéreo y terrestre | Solo las reglas para cualquier modo: EXW, FCA, CPT, CIP, DAP, DPU, DDP |
| Local | No aplica (error si se indica) |
| Solo aduana | Opcional, cualquier regla |

- **Cuándo se exige:** solo al emitir, y solo en transporte internacional (marítimo, aéreo o terrestre) de importación o exportación.
- **Advertencia ICC:** con FCL, usar FAS, FOB, CFR o CIF produce una **advertencia**, no un error. La ICC recomienda FCA, CPT o CIP para carga en contenedor.

**Cotizaciones sin especificación estructurada:** las anteriores, o las creadas con el editor actual, solo reciben una **advertencia** ("Tipo de servicio sin especificar") y pueden emitirse como antes. No se infiere ningún tipo de servicio.

Cuando el Quote Builder capture el servicio, puede exigirse para las cotizaciones nuevas (ver la sección 7).

## 5. Cargos y motor de precios

**Cargo (`CostItem`, modelo v2):**
- identificador estable y categoría;
- identificador de concepto de catálogo (opcional; no se incluye ningún catálogo de tarifas);
- descripción comercial;
- unidad de cobro;
- cantidad (`quantityMilli`, en milésimas);
- moneda;
- costo unitario y precio de venta unitario;
- costo total y venta total (`amountMinor` y `saleMinor`, derivados).

**Unidades de cobro:**

| Unidad | Cantidad admitida |
|---|---|
| Cargo fijo | Siempre 1 |
| Embarque, contenedor, unidad de transporte, pallet, bulto, día | Enteros |
| kg, CBM, W/M | Hasta 3 decimales |

Cada cargo elige su unidad; no se exige una unidad común.

**Fórmulas:**

```
Costo total  = Cantidad × Costo unitario
Venta total  = Cantidad × Precio unitario de venta
Utilidad     = Venta total − Costo total
Margen (%)   = Utilidad ÷ Venta total × 100      (null si la venta es 0)
Markup (%)   = Utilidad ÷ Costo total × 100      (null si el costo es 0)
```

**Política de redondeo:**
1. Los montos son enteros en centavos y las cantidades enteros en milésimas. **Nunca se usa coma flotante para dinero.**
2. El total de línea es cantidad × precio unitario, calculado exacto en `BigInt`. Se redondea **una sola vez** al centavo, *half away from zero*. Ejemplo: 2,5 × 1.234,57 = 3.086,425 → 3.086,43.
3. Los totales de la cotización son la suma de los totales de línea ya redondeados; no se vuelve a redondear.
4. Los porcentajes se expresan en puntos básicos enteros (1 % = 100 pb), redondeados *half away from zero*. Un denominador cero da `null`, que la interfaz muestra como "—". Nunca `Infinity` ni `NaN`.
5. Las conversiones de moneda se calculan con la tasa en millonésimas, exactas en `BigInt`, y se redondean *half away from zero*.

**Política de monedas:**
- **Totales separados:** USD y NIO se totalizan por separado (`byCurrency`) y nunca se suman sin tasa.
- **Tasa de la cotización:** una cotización con cargos en la otra moneda necesita una tasa explícita en la cotización: `exchangeRate` con origen, destino (la moneda de la cotización), tasa, fecha y fuente.
  - La tasa la escribe el usuario; la app no inventa tasas oficiales.
  - Sin ella, guardar la cotización da un error y el total en la moneda de la cotización es `null`.
- **Conversión línea por línea:** cada cargo en la otra moneda se convierte con esa tasa y redondeo, para que el documento comercial sume exactamente su total. El documento muestra la tasa usada, su fecha y su fuente.
- **Panel y análisis:** agregan por moneda de la cotización y solo convierten con la tasa propia de cada cotización. Una cotización cuyo total no puede calcularse se excluye; nunca se estima.

## 6. Persistencia, sincronización y migración

**Sin migración SQL:**
- Todos los datos comerciales viven en el `payload` cifrado (AES-256-GCM) de SQLite y de la cola. Los campos nuevos son opcionales dentro de ese JSON.
- Por eso no cambió el esquema (`PRAGMA user_version` sigue en 1). No se reescribe, reinicia ni borra ninguna base de datos.

**Lectura compatible (`normalizeQuote` y `priceCharge`):**
- **Un cargo sin unidad** (anterior a la Fase 2) se interpreta como cargo fijo × 1, con precio unitario igual a su total almacenado. **Los resultados históricos no cambian.**
- **Una cotización anterior a Quote Studio** (sin venta por línea) sigue usando `salePriceMinor` como venta total.
- **Una cotización sin `service`** queda como "sin especificar".
- La lectura no escribe nada; las pruebas comprueban que las filas cifradas quedan idénticas.

**Escritura:**
- Al guardar desde el editor, cada línea se escribe con el modelo v2.
- Un cargo fijo de cantidad 1 conserva los mismos totales.

**Cola de sincronización:**
- Las operaciones pendientes creadas por la versión anterior se envían tal cual.
- El servidor acepta las dos formas; está probado con el servidor real.

**Contrato con el servidor (`server/sync-server.js`):** el servidor sigue sin interpretar las reglas de negocio. Solo valida la forma:
- `mode` debe ser una línea de servicio conocida;
- `service`, `service.freight`, `service.customs` y `exchangeRate` deben ser objetos o `null`;
- los cargos deben ser objetos;
- como máximo 50 contenedores y 50 líneas de dimensiones.

Una forma inválida responde 400 y no se guarda nada. La versión optimista, la idempotencia y los conflictos no cambiaron: los campos nuevos viajan dentro del mismo snapshot.

**Clientes antiguos:** una versión anterior de la app conserva los campos desconocidos al leer.
- **Edición de cargos:** si edita los cargos, reconstruye las líneas sin unidad ni cantidad. Los totales siguen siendo correctos, pero se pierde el desglose por unidad.
- **Monedas distintas:** esa versión no entiende cargos en otra moneda y los trataría como de la moneda de la cotización.

Por eso todos los dispositivos deben actualizarse a la misma versión antes de usar cargos en dos monedas.

**Semilla de demostración:** las tres cotizaciones sintéticas incluyen ahora una especificación estructurada (aéreo general, FTL, y FCL con aduana). La semilla solo se aplica a un servidor vacío; **`server/data/state.json` no se modificó**.

**Comprobación de compatibilidad (2026-12-03):** se ejecutó una lectura de solo lectura sobre las 6 cotizaciones de `server/data/state.json` (3 de demostración y 3 creadas en la app):
- los resultados financieros son idénticos a la fórmula anterior;
- no hay errores de validación;
- el hash SHA-256 del archivo no cambió.

## 7. Integración con el Quote Builder

> **Fase 3 implementada:** ver `docs/QUOTE_BUILDER.md`. Cambios en el dominio:
> - La tasa USD/NIO se acepta en cualquiera de los dos sentidos (`usableRate`, `convertTo`).
> - Hay cuatro categorías nuevas: `storage`, `surcharge`, `insurance` y `taxes`.
> - El catálogo de conceptos está en `charge-catalog.ts`.
>
> El resto de esta sección describe el contrato original.

1. **Selección de servicio:**
   - Usar `SERVICE_LINES` y `SERVICE_TYPES[mode]`.
   - Para crear la especificación vacía, `emptyFreightSpec(mode, serviceType)`. En modo aduana, `{ freight: null, customs: { regime: null, description: '' } }`.
   - Combinar transporte y aduana poniendo ambas especificaciones.
2. **Estado del formulario:** el ViewModel conserva textos y convierte con `parseQuantity` (cantidades) y `parseAmount` (montos). Los textos de la especificación se convierten a `number | null` antes de asignarlos a `QuoteDraft.service`.
3. **Validación en vivo:** `validateQuoteDomain(candidate, 'draft')` devuelve errores y advertencias con `path`. Por ejemplo, `service.freight.containers.0.quantity` o `charges.<id>.quantity`.
   - Para guardar, `validateQuoteDraft` ya agrupa los errores en `errors.service`, `errors.serviceErrors[path]`, `chargeErrors`, `errors.currency` y `detailErrors.incoterm`.
   - Para el botón "Enviar", mostrar `validateForIssue(quote)` antes de llamar al repositorio.
4. **Cargos:** `ChargeDraft` ya admite `unit`, `quantity`, `currency` y `conceptId`. Los importes `cost` y `sale` son unitarios.
   - Ofrecer `BILLING_UNITS` con `BILLING_UNIT_RULES[u].label` y prellenar la cantidad con `suggestedChargeQuantity(unit, service.freight)`.
5. **Moneda:** si algún cargo usa la otra moneda, pedir tasa, fecha y fuente en `QuoteDraft.exchangeRate`. Mostrar los totales por moneda con `priceQuote(...).byCurrency`.
6. **Vista previa:** `previewLedger` (editor) ya usa el motor. El resumen de servicio es `serviceSummaryLabel` y las filas para el cliente son `serviceSpecRows`.
7. **Política opcional:** cuando el Quote Builder capture el servicio, se puede exigir `service` al emitir **solo para cotizaciones nuevas**, por ejemplo con una marca `structured: true` al crear. Las cotizaciones históricas no deben bloquearse ni recibir un servicio inferido.
8. **Editor actual:** mientras tanto, el editor:
   - permite elegir "Aduana";
   - conserva unidad, cantidad, moneda y especificación al editar;
   - indica cuándo los importes son unitarios;
   - muestra los errores de modalidad, servicio, moneda e Incoterm.
