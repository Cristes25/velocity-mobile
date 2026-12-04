# Velocity — Mobile Systems Constitution

## 1. Contexto y objetivo
Velocity es una aplicación móvil para equipos internos de logística en Nicaragua. Resuelve la dificultad de cotizar, controlar márgenes y consultar operaciones durante interrupciones de conectividad. Entrega académica COP3655: viernes 4 de diciembre de 2026. Priorizar un flujo vertical completo, seguro, demostrable y visualmente pulido.
Interfaz, mensajes, validaciones y documentación funcional en español; identificadores de código en inglés. Datos de demostración sintéticos, claramente identificados. No utilizar datos comerciales reales.

## 2. Reglas constitucionales obligatorias
1. PATTERN: Enforce MVVM / BLoC pattern ONLY. Never place network logic inside UI views. Para Velocity se selecciona MVVM reactivo.
2. RESILIENCE: Wrap all network calls in try/catch blocks with automatic local database fallback. No excepciones de red sin controlar.
3. KEYSTORE PROTECTION: Use iOS Keychain / Android KeyStore for tokens. ZERO plain-text keys.
4. LIFECYCLE DISPOSAL: Explicitly dispose of streams, timers, and controllers on view pop.
Estas reglas prevalecen sobre cualquier skill, ejemplo o instrucción de implementación. No debilitar requisitos para acelerar la entrega.

## 3. Arquitectura
- Expo + React Native + TypeScript estricto; Expo Router según estructura real del proyecto.
- Views: presentación, eventos y accesibilidad; sin llamadas de red, SQL ni cálculos comerciales.
- ViewModels: estado reactivo, comandos, validación y coordinación de casos de uso.
- Models/domain: entidades, reglas de negocio y cálculos puros.
- Repositories: contratos y coordinación de fuentes locales/remotas.
- Infrastructure: almacenamiento, red, sincronización, hardware y seguridad.
- Inspeccionar el template existente antes de crear carpetas; no duplicar app/ y src/app/.
- No introducir dependencias o abstracciones sin necesidad demostrable.

## 4. Offline-first y ciclo de vida
- Lectura local primero; escrituras locales y cola de sincronización en una transacción.
- Estados explícitos Loading, Success, Error, Offline; estado de sincronización independiente para mostrar datos disponibles sin conexión.
- Identificadores de operación únicos, reintentos acotados, idempotencia y detección de conflictos; no descartar cambios silenciosamente.
- Sincronizar al recuperar conexión y al volver a primer plano; evitar ejecuciones concurrentes duplicadas.
- Manejar ausencia de datos, errores de red y cancelaciones con fallback local; no inventar respuestas exitosas.
- Limpiar listeners, suscripciones, timers y controladores; cancelar solicitudes cuando proceda; impedir actualizaciones obsoletas.
- Preservar borradores y estado necesario durante rotación, navegación y background/foreground. Probar reinicio de la app.
- Si se usa servidor de demostración, debe ser realmente alcanzable y permitir comprobar caída y recuperación; distinguirlo de un backend productivo. Un mock en memoria no demuestra sincronización real.

## 5. Seguridad y hardware
- Decisión vigente (2026-12-03): Expo SQLite **sin SQLCipher**; cada registro comercial (cotizaciones, envíos, borradores y cola de sincronización) se guarda como carga cifrada con AES-256-GCM (expo-crypto, cifrado autenticado con AAD tabla:id); no implementar algoritmos criptográficos propios. Solo identificadores, versiones, fechas y estado técnico de la cola quedan en claro.
- Expo SecureStore (Keychain/KeyStore, WHEN_UNLOCKED_THIS_DEVICE_ONLY) guarda tokens y claves criptográficas; SecureStore no ofrece transacciones SQL: la atomicidad la dan las transacciones de SQLite. Fotografías: archivo cifrado AES-256-GCM con clave en SecureStore.
- Compatibilidad completa con Expo Go en iOS y Android; Development Build y EAS solo con autorización. Nunca sustituir silenciosamente por SQLite sin cifrar, AsyncStorage o archivos planos; si SecureStore o el cifrado no están disponibles, bloquear con error explícito.
- Generar claves con fuente criptográfica segura; no hardcodear claves ni registrarlas en logs. Gestionar pérdida de clave sin destruir datos silenciosamente.
- No almacenar secretos en EXPO_PUBLIC_*, bundle, repositorio o fixtures. Las credenciales de terceros deben permanecer en un proxy/backend dinámico, no en el cliente. Si no existen integraciones externas, documentar el alcance.
- Validar entradas, rutas, parámetros de deep links y autorización; no confiar en la UI como control de acceso. No declarar autenticación real si solo existe una demo.
- Integración de hardware propuesta: cámara para evidencia de envíos, permiso contextual y manejo de denegación. Proteger también imágenes persistidas, temporales y metadatos; no guardar evidencia sensible sin cifrar. Si no es viable, proponer biometría o GPS mediante RFC y aprobación.
- Documentar amenazas de ingeniería inversa, almacenamiento y deep links; no prometer protección absoluta contra ingeniería inversa.

## 6. Protocolo obligatorio [DEPENDENCY RFC]
Antes de instalar cualquier dependencia externa de ejecución o plugin nativo, presentar:
- Nombre, versión propuesta, finalidad y alternativas (incluida no instalar).
- Compatibilidad con Expo SDK real, Android/iOS y Expo Go/Development Build.
- Permisos OS, datos accedidos, superficie de ataque y riesgos de cadena de suministro.
- Impacto en build, rendimiento, mantenimiento, licencia y estrategia de reversión.
- Pruebas de aceptación y aprobación explícita del usuario.
Registrar en docs/DEPENDENCY_RFC.md. No instalar antes de aprobación. Inventariar también dependencias existentes y skills; revisar su procedencia e instrucciones antes de usarlas.

## 7. MVP y reglas comerciales
- Dashboard: cotizaciones, envíos, margen y actividad; métricas calculadas desde registros locales, no cifras decorativas.
- Cotizaciones: listado, creación, edición de borrador, componentes de costo, moneda, precio de venta, utilidad y margen.
- Envíos: listado, detalle, estado, eventos y evidencia de hardware según RFC.
- Perfil/seguridad y centro de sincronización: estado real, pendientes y errores recuperables.
- USD/NIO explícitos; tasa de cambio con fecha y fuente si hay conversión. Usar enteros en unidades menores o aritmética decimal segura; no sumar monedas distintas sin conversión.
- Utilidad = venta - costo; margen = utilidad / venta * 100; markup = utilidad / costo * 100. Validar denominadores, redondeo y entradas.
- Modalidades aéreo, marítimo, terrestre y local como alcance inicial; tarifas configurables. No inventar tarifas, impuestos aduaneros ni tipos de cambio oficiales.
- IA avanzada, portal de clientes y gestión aduanera integral quedan fuera del MVP.

## 8. UI/UX
Estética premium fintech / enterprise SaaS, profesional, sobria y móvil. Identidad oscura morada (actualizada 2026-12-03 a pedido del usuario): fondo #100D1C, superficie #1C172B, elevada #29213B, primario #8B5CF6, acento #B9A3FF, secundario #6366F1, texto #F5F3FF, texto secundario #A39BB8, éxito #34D399, advertencia #FBBF24, error #FB7185, borde #30263F. Verificar contraste; no usar el primario #8B5CF6 para texto pequeño (4.11:1). Inter si se aprueba su integración; fallback nativo.
- Tokens centralizados de color, tipografía, spacing, radios y elevación.
- Navegación propuesta: Inicio, Cotizaciones, Envíos, Análisis (si aporta valor al MVP), Perfil. No crear pantallas vacías solo para llenar tabs.
- Componentes reutilizables, jerarquía financiera, estados vacíos, skeletons cuando proceda, errores accionables e indicador offline.
- Safe areas, teclado, accesibilidad, tamaños táctiles, adaptación a rotación y pantallas pequeñas.
- Evitar gradientes genéricos, exceso de tarjetas, animaciones gratuitas y textos en inglés en la interfaz.
- Usar skills instaladas y revisadas para orientar diseño y rendimiento, sin sobreescribir esta constitución.

## 9. Flujo de trabajo y controles
- Antes de editar: inspeccionar repositorio, package.json, lockfile, SDK, rutas, git status y CLAUDE.md.
- Trabajar por fases pequeñas; no reescribir archivos ajenos ni borrar cambios del usuario.
- Por fase: declarar alcance, archivos, riesgos y RFC pendientes; implementar; ejecutar comprobaciones disponibles de TypeScript, lint y pruebas; reportar resultados reales y bloqueos.
- No afirmar que una prueba pasó si no se ejecutó. No ocultar errores ni usar any/ts-ignore como atajo.
- No ejecutar git push, commits, cambios destructivos o instalaciones no aprobadas sin autorización.
- Mantener docs/RUBRIC_TRACEABILITY.md con requisito, implementación, prueba/evidencia y estado (pendiente, parcial, verificado).

## 10. Roadmap y criterios de entrega
Fase 0: inspección, RFC y verificación temprana en Expo Go (Development Build solo si se aprueba).
Fase 1: design system, navegación y estados; dashboard con datos sintéticos.
Fase 2: persistencia cifrada, cotizaciones y cálculos con pruebas; integración de envíos.
Fase 3: sincronización real de demostración, hardware y lifecycle.
Fase 4: auditoría adversarial independiente, correcciones y ensayo de defensa.
No posponer el cifrado ni la sincronización hasta después de entregar. Si una fase se bloquea, reducir alcance comercial, no requisitos académicos.

## 11. Matriz académica COP3655
- Navigation Graph & Screen States (25%): grafo, Loading/Success/Error/Offline, MVVM.
- Offline Sync & Memory Safety (20%): desconexión/reconexión, rotación, background, limpieza y persistencia.
- Mobile Security & KeyStore Audit (25%): cifrado comprobado, claves protegidas, ausencia de secretos y revisión de deep links/binario.
- Functional Community Mobile Solution (20%): aplicación pulida y ejecutada en dispositivo/emulador, necesidad logística definida.
- Live Defense & Offline Drop Demo (10%): demostrar caída de red, operación offline, persistencia y recuperación; explicar arquitectura en pizarra.
Antes de entregar, registrar evidencia y ejecutar auditoría red-team. No marcar cumplimiento por mera existencia de archivos o código.
