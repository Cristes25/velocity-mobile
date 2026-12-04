# Quote Builder: Velocity (Fase 3, 2026-12-03)

> **Nota de vigencia (2026-12-04):** documento de diseño de su fase. El diseño sigue vigente en `main` @ `bce70cf`. Las listas de verificación en dispositivo marcadas como *pendientes* no tienen resultados registrados en el repositorio. Las cifras de pruebas de este documento son de su fecha. El estado actual está en `RUBRIC_TRACEABILITY.md` (Estado de entrega).

Editor profesional de cotizaciones. Usa el dominio de la Fase 2: precios, validación y servicios. La interfaz no tiene cálculos financieros propios.

## 1. Pantallas y componentes

| Archivo | Cambio |
|---|---|
| `features/quotes/quote-editor-screen.tsx` | Reescrito. Tiene cinco secciones: **Información comercial**, **Información logística**, **Desglose económico**, **Resumen financiero** y **Observaciones y condiciones**. Cada sección se puede contraer y, contraída, muestra un resumen. La barra inferior muestra la venta y el margen, con el botón Guardar. |
| `features/quotes/builder/logistics-section.tsx` | Nuevo. Modalidad → tipo de servicio → solo los campos que aplican. Incluye filas de contenedores y dimensiones, la casilla de agenciamiento aduanal, el Incoterm (solo cuando aplica) y la especificación anterior en texto libre. |
| `features/quotes/builder/charge-card.tsx` | Nuevo. Tarjeta de cargo: concepto, descripción, unidad, cantidad, moneda, costo y venta unitarios. Muestra el resultado de la línea (venta, costo, utilidad y margen). Las líneas completas se abren contraídas. |
| `features/quotes/builder/catalog-sheets.tsx` | Nuevo. Hoja de **Categoría → Concepto**, con búsqueda en todas las categorías, y hoja de **Unidad**, con la unidad sugerida primero. |
| `features/quotes/quote-builder-summary.ts` | Nuevo, puro. Calcula la vista previa por línea, los totales por moneda, la necesidad de tasa, la vigencia y los pendientes para emitir, siempre con `priceQuote` y `validateForIssue`. |
| `features/quotes/quote-editor-view-model.ts` | Reescrito (MVVM). Comandos de servicio, filas, catálogo, unidad, fechas y tasa. Antes de borrar datos incompatibles pide confirmación (`pending`). El borrador cifrado incluye el formulario de servicio y la tasa. |
| `ui/components/sheet.tsx` | Nuevo. Hoja inferior sobre `Modal` de React Native, sin dependencias, y filas de opción de 48 pt. |
| `ui/components/calendar.tsx` | Nuevo. `CalendarSheet` (mes, atajos de 7, 15 y 30 días, fecha mínima) y `DateField`. |
| `ui/components/collapsible.tsx` | Nuevo. Sección contraíble con un riel de estado: completa, requiere revisión o neutra. |
| `ui/components/form.tsx` | Se añaden `SelectField` y `ToggleRow`. |
| `features/quotes/quote-card.tsx`, `quote-list-view-model.ts` | Chip *Próxima a vencer* o *Vencida* en la lista. |
| `features/quotes/quote-detail-*.ts(x)` | Chip de vigencia en el detalle. "Hoy" se calcula en Managua. |

No se rediseñaron otras pantallas. Se mantienen los tokens, la tipografía Inter, la navegación y los componentes existentes.

## 2. Catálogo estándar de cargos (`domain/charge-catalog.ts`)

- **Local y sin conexión:** está empaquetado en el código y no usa red ni almacenamiento.
- **Sin montos:** no tiene precios, costos de proveedor, tarifas, porcentajes ni tasas de impuestos. Una prueba lo verifica. DAI, IVA, ISC y las tasas aplicables son conceptos: la app no calcula impuestos.
- **Identificadores estables:** por ejemplo `freight.ocean`, `origin.thc`, `origin.bl`, `destination.do`, `customs.agency_fee`, `local.port_to_warehouse`, `storage.bonded`, `surcharge.baf`, `insurance.cargo`, `taxes.iva` y `other.detention`. Un id nunca se reutiliza con otro significado.
- **Descripción propia de cada cargo:** el cargo guarda su descripción comercial en `label`. Cambiar o retirar un concepto del catálogo no altera las cotizaciones históricas.
- **Rubro personalizado:** cada categoría tiene **"Otro — rubro personalizado"** (`<categoría>.custom`). La descripción la escribe el usuario.
- **Categorías:** se conservaron los seis valores almacenados y se añadieron `storage`, `surcharge`, `insurance` y `taxes`. Etiquetas: Flete, Cargos de origen, Cargos de destino, Agenciamiento aduanal, Transporte interno, Almacenaje, Recargos, Seguros, Impuestos y derechos y Cargos adicionales (`other`).
- **Relevancia:** `conceptsFor(category, {mode, serviceType})` ordena en tres niveles:
  - primero lo propio del tipo de servicio;
  - luego lo de la modalidad o universal;
  - al final, en un grupo aparte, lo de otras modalidades, que sigue siendo seleccionable para operaciones multimodales.
  
  El rubro personalizado siempre va al final. `searchConcepts` busca sin distinguir tildes ni mayúsculas.
- **Unidades sugeridas:** `suggestedUnit` aplica primero la regla del servicio, luego la de la modalidad y luego la primera unidad del concepto. Por ejemplo:
  - FCL: flete, THC y BL por contenedor o embarque; *detention* por día.
  - LCL: flete por W/M, consolidación por CBM, documentación por embarque.
  - Aéreo: flete y FSC por kg, AWB por embarque.
  - Terrestre: FTL por unidad, LTL por pallet.
  
  `unitOptions` ofrece primero la sugerida y luego todas las demás, para que el usuario pueda cambiarla.

## 3. Reglas del editor

- **Cambio de modalidad o servicio:**
  - `incompatibleFields` calcula los campos con datos que el destino no usa. Si el tipo de servicio destino aún no se elige, considera cualquier tipo de esa modalidad.
  - Si hay campos afectados, se muestra la hoja "¿Cambiar el servicio?" con la lista. *Mantener actual* no cambia nada; *Cambiar y borrar* limpia solo esos campos.
  - Los cargos y precios nunca se tocan.
- **Concepto del cargo:**
  - La descripción se reemplaza solo si estaba vacía o seguía siendo el nombre del concepto anterior.
  - La unidad se reemplaza solo si seguía siendo la sugerencia anterior.
  - La cantidad se prellena solo si está vacía, con `suggestedChargeQuantity` a partir de la carga (contenedores, unidades o kg cobrables).
  - Los precios no cambian nunca.
- **Cotización solo de aduana:** modalidad "Aduana", sin tipo de servicio y con régimen y detalle. En otras modalidades, la casilla "Incluir agenciamiento aduanal" combina transporte y aduana.
- **Especificación anterior:** los campos de texto libre (equipo, piezas, peso, volumen, dimensiones y días libres) se muestran solo si tienen datos y no se eligió un tipo de servicio. Nada se infiere ni se borra.
- **Tasa USD/NIO:**
  - Se ingresa como se publica (córdobas por 1 US$), con fecha y fuente.
  - El motor la usa en ambos sentidos: multiplica para USD → NIO y divide para NIO → USD, en `BigInt` con redondeo *half away from zero*. La cifra informada es exactamente la que se usa.
  - Si una cotización guarda otra orientación, se muestra y se conserva hasta que el usuario ingrese otra.
- **Validación:** usa `validateQuoteDraft`, con el mismo dominio central. Los errores de servicio se asignan a campos y filas (`containers.<fila>.quantity`). Los pendientes para emitir salen de `validateForIssue`.

## 4. Fechas y vigencia (`domain/dates.ts`)

- **Formato:** solo fecha, `AAAA-MM-DD`. La aritmética usa `Date.UTC` sobre las partes de la fecha, nunca la hora local, así que no hay corrimientos de un día.
- **"Hoy":** es la fecha en America/Managua, con desfase fijo UTC−06:00 (sin horario de verano desde 2006). Las pruebas lo comparan con `Intl` en los bordes de día y de año.
- **Calendario:** empieza en domingo. Atajos de 7, 15 y 30 días contados desde la emisión. La vigencia no puede ser anterior a la emisión. Si la emisión pasa a ser posterior a la vigencia, la vigencia se vacía, no se mueve en silencio.
- **Formato visible:** "4 de diciembre de 2026" y "4 dic 2026". Las fechas antiguas que no tienen formato ISO se muestran tal cual como "Valor anterior".
- **Vigencia:** la cotización es válida **hasta el final** del día de vencimiento en Managua.
  - *Vigente*.
  - *Próxima a vencer*: umbral configurable, 3 días por defecto.
  - *Vencida*.

  Se calcula, no se guarda. Solo se muestra en borradores y enviadas. **No cambia** el estado aceptada, rechazada ni convertida en envío. Las cotizaciones emitidas no se editan: el editor solo abre borradores.

## 5. Selector de fecha: decisión (ver RFC-14)

Calendario en JavaScript puro sobre cadenas de fecha. **No se instaló ninguna dependencia.** Se evaluaron `@react-native-community/datetimepicker` y `@expo/ui` `DatePicker`, que ya está en `package.json` pero sin uso. Ambos devuelven `Date` de JS, lo que reintroduce errores de UTC con fechas sin hora. Además, el primero es una dependencia nueva y el segundo no se ha revisado (Fase 4).

## 6. Pruebas

Comprobaciones ejecutadas el 2026-12-03 en Windows:

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | 0 errores |
| `npx eslint .` | 0 problemas |
| `npx jest` | 19 suites, 237 pruebas, todas pasan |
| `npx expo-doctor` | 20/20 |
| `npx expo export --platform android` (carpeta temporal) | Bundle Hermes de 3,6 MB |
| SHA-256 de `server/data/state.json` | Sin cambios |

Pruebas nuevas:
- `dates.test.ts`: fechas válidas, años bisiestos y reglas de siglo, cambios de mes y año, cuadrícula del calendario, formato en español, Managua comparado con `Intl` en 8 instantes límite, vigencia (fin del día, umbral, cambio de año, texto antiguo) e independencia del estado de la cotización.
- `charge-catalog.test.ts`: ids únicos y válidos, ausencia de montos, rubro personalizado en las 10 categorías, conceptos requeridos, unidades sugeridas por servicio, orden por relevancia, multimodal, solo aduana y búsqueda.
- `service-form.test.ts`:
  - selectores dependientes, campos visibles e incompatibles (incluido el equipo fuera de catálogo);
  - ida y vuelta sin pérdidas de las 6 especificaciones;
  - una cotización antigua queda "sin especificar";
  - errores por fila, mapeo de rutas del dominio y normalización defensiva;
  - tasa desde el formulario (dividida para NIO → USD);
  - edición de una cotización antigua;
  - restauración del borrador.
- `quote-editor-view-model.test.ts`, casos nuevos:
  - fecha de emisión de Managua;
  - atajos de vigencia y rechazo de vigencia anterior a la emisión;
  - confirmación antes de borrar y cancelación sin cambios;
  - sugerencias del catálogo sin tocar precios, texto propio conservado, rubro personalizado;
  - cambio de categoría;
  - borrador cifrado con servicio, filas y tasa, restaurado;
  - cotización estructurada guardada y reabierta con los mismos valores.
- `pricing-engine.test.ts`: tasa publicada USD → NIO usada para líneas en NIO de una cotización en USD.

**No probado:** las interacciones nativas (calendario, hojas, teclado, rotación) no se ejecutaron en ningún dispositivo ni emulador.

## 7. Lista de verificación en dispositivo físico (pendiente)

1. Nueva cotización: la fecha de emisión es la de hoy en Nicaragua, también con el teléfono en otra zona horaria.
2. Calendario de vigencia:
   - los días anteriores a la emisión aparecen deshabilitados;
   - los atajos 7, 15 y 30 funcionan;
   - se puede navegar entre meses y años (diciembre → enero, febrero bisiesto 2028);
   - el lector de pantalla anuncia el día completo.
3. Chip *Próxima a vencer* y *Vencida* en la lista y el detalle, con una fecha a 2 días y otra pasada. Una cotización aceptada no muestra chip.
4. Marítimo → FCL: agregar 2 contenedores y peso. Cambiar a LCL muestra la hoja con "Contenedores". Probar *Mantener actual* y luego *Cambiar y borrar*.
5. Agregar "Flete marítimo" desde el catálogo: la unidad es *Por contenedor* y la cantidad es igual a los contenedores. Cambiar el concepto: los precios se mantienen.
6. Buscar "emision" en la hoja de conceptos: muestra BL, AWB, carta porte y D/O. Los conceptos de otra modalidad aparecen en un grupo aparte.
7. Rubro personalizado en *Cargos adicionales* con descripción propia.
8. Cargo en NIO dentro de una cotización en USD:
   - sin tasa, se ven los totales separados y el aviso;
   - con tasa, fecha y fuente, aparece un total único.
9. Teclado:
   - los campos de la parte baja quedan visibles con el teclado abierto;
   - las hojas suben sobre el teclado;
   - se puede desplazar con el teclado abierto.
10. Rotar en medio de la edición: no se pierde nada y las secciones contraídas siguen igual.
11. Enviar la app a segundo plano, cerrarla desde el sistema y volver a abrir "Nueva cotización": aparece "Se recuperó un borrador", con el servicio, las filas y la tasa.
12. Modo avión: crear y guardar la cotización. Al volver la conexión, se sincroniza.
13. Pantalla pequeña (≈ 360 pt): sin texto cortado en la barra inferior ni en las tarjetas de cargo. Objetivos táctiles cómodos.
14. VoiceOver o TalkBack: secciones con estado expandido o contraído, interruptor de aduana y botones de quitar con nombre.

## 8. Limitaciones conocidas

- **Títulos del PDF:** al renombrar las categorías, los PDF regenerados de cotizaciones antiguas muestran los títulos nuevos ("Cargos de origen" en vez de "Cargos en origen"). Los montos y conceptos no cambian.
- **Versiones anteriores de la app:** una versión anterior que reciba una cotización con categorías nuevas (`storage`, `surcharge`, `insurance`, `taxes`) las muestra como Flete en memoria, sin reescribir el registro. Todos los dispositivos deben actualizarse.
- **Estado de las secciones:** el estado contraído de cada sección y de cada cargo es solo de la vista. Se conserva al rotar, pero no al reiniciar la app.
- **Carga en el editor:** el W/M y el peso cobrable sugeridos se calculan en el dominio. El editor solo los usa para prellenar cantidades vacías y no muestra el cálculo paso a paso.
- **Tasa:** se ingresa solo como córdobas por dólar. Una tasa guardada en la orientación inversa se conserva, pero para editarla hay que volver a ingresarla.
- **Política de emisión:** las cotizaciones nuevas todavía pueden emitirse sin especificación estructurada. Se muestra como advertencia; la política opcional de la Fase 2 (§7.7) no se activó.
