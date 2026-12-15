# Auditoría total de BUDDY — preparación para el lanzamiento en las tiendas

Fecha: 2026-12-04 · Rama `develop` (commit `b439940`) · Solo lectura · Skills: `buddy-medical-safety`, `buddy-testing`.
Detalle por área y toda la evidencia: `parcial-01-mapa-valor-funcionalidad.md`, `parcial-02-animaciones-accesibilidad.md`, `parcial-03-seguridad-tiendas.md`, `parcial-04-chat-avisos-servidor-codigo.md`.

## A. Resumen ejecutivo

**Veredicto: BUDDY no está lista para publicarse.** El código es ordenado: tipos estrictos, 972 pruebas en verde, lógica de dominio pura y textos honestos. Pero hoy es una **app de un solo teléfono**: no hay servidor, ni sincronización, ni avisos al celular del hijo. La promesa "si algo no está bien, te enteras a tiempo" no se cumple en esta versión. Publicarla así expone a rechazo en las tiendas y, peor, a que una familia crea que está avisada cuando no lo está.

Las 5 cosas más importantes:
1. **No hay aviso remoto al hijo** (sin push, sin servidor). "Pidió ayuda", "sin confirmar" y "silencio" solo se ven en el mismo teléfono (`docs/NOTIFICACIONES_REMOTAS.md`; `state/care.ts:404`; `infrastructure/sync/engine.ts:18`).
2. **El onboarding y los planes prometen lo que no existe**: "Te avisamos a ti y a quien tú elijas" (`i18n/es-CO.ts:59`), reloj, PDF, avisos a la enfermera y vista para los hermanos (`config/plans.ts:89-119`).
3. **Los datos de salud quedan sin cifrar en producción** (AsyncStorage; el cifrado solo se activa en desarrollo, `config/features.ts:22`).
4. **Faltan requisitos de tienda**: una URL pública de política de privacidad con el responsable del tratamiento, la descripción dice "demostración" (`app.json:6`), la llave de Google Maps en Android, una pantalla de compra que no funciona y los formularios de Data Safety y salud.
5. **La fiabilidad de los recordatorios en Android no está probada**: no se declaran alarmas exactas, no hay acciones en la notificación ni pruebas E2E en dispositivo.

## B. Puntuación por área (0–10)

| # | Área | Nota | Justificación |
|---|---|---|---|
| 1 | Mapa y arquitectura | 7 | Capas claras (dominio puro, estado, infraestructura), pero archivos muy grandes y dependencias sin uso |
| 2 | Propuesta de valor | 4 | El mensaje está bien escrito, pero la experiencia central ("te enteras") no ocurre y hay funciones que distraen |
| 3 | Funcionalidad | 4 | El ciclo funciona en un solo teléfono; la ayuda, la invitación, la sincronización, los pagos y la exportación están incompletos |
| 4 | Utilidad y recorte | 5 | Banderas de funciones bien pensadas, pero los planes y la navegación siguen exponiendo lo pospuesto |
| 5 | Animaciones y rendimiento | 5 | Respeta "reducir movimiento", pero hay bucles infinitos decorativos, blur, un store que crece sin límite y scrypt en JS |
| 6 | Accesibilidad | 7 | Escala de texto, contraste probado, botones de 72 dp para el adulto mayor; botones de 40 dp y lector de pantalla sin probar |
| 7 | Seguridad | 4 | Buen diseño de autenticación local y del aislamiento por cuenta, pero datos de salud sin cifrar, PIN débil y la futura sesión de Supabase fuera de SecureStore |
| 8 | Chatbot | 6 | Honesto, por reglas, deriva las emergencias y cita fuentes; rellena horarios por defecto y la lista de emergencias es corta |
| 9 | Recordatorios | 6 | Plan local excelente (límite de 64, escalonado, privacidad); sin alarmas exactas, sin acciones en la notificación y sin aviso remoto |
| 10 | Preparación para el servidor | 5 | Contratos y ChangeLog listos; sin proyecto Supabase, sin migraciones, sin RLS y sincronización sin probar |
| 11 | App Store / Google Play | 3 | Falta la URL de privacidad, la descripción dice "demo", falta la llave de mapas, la compra no funciona, faltan formularios y E2E |
| 12 | Calidad de código | 7 | tsc, lint y expo-doctor limpios, 972 pruebas en verde; cobertura de ramas del 64 %, sin E2E, muchos `.catch` silenciosos |

## C. Hallazgos

| ID | Área | Sev. | Evidencia | Impacto | Recomendación | Esf. |
|---|---|---|---|---|---|---|
| H01 | Servidor / Avisos | **P0** | `docs/NOTIFICACIONES_REMOTAS.md` ("solo diseño"); sin `getExpoPushTokenAsync` en `src/` | El hijo nunca se entera si no tiene el teléfono del padre en la mano | Supabase + Edge Function o cron para sin confirmar, silencio y ayuda + Expo Push | L |
| H02 | Servidor | **P0** | `infrastructure/sync/engine.ts:18`; `supabase/sync.ts:3`; no existe `supabase/` | Hijo y padre no pueden usar dos teléfonos | Proyecto Supabase, migraciones, RLS y activar la sincronización con pruebas | L |
| H03 | Valor / Tiendas | **P0** | `i18n/es-CO.ts:59`; `config/plans.ts:89`, `:90`, `:103`, `:119` | Promesas falsas: rechazo por Apple 2.3.1 y riesgo con el consumidor | Reescribir el onboarding según lo real; quitar de los planes lo que no existe | S |
| H04 | Ayuda | **P0** | `state/care.ts:404`; `features/elder/screen.tsx:298-305` | "Pedir ayuda" no llega a nadie en otro teléfono | Mientras no haya push: el botón abre directamente la llamada o el SMS al contacto principal; después, push de prioridad alta | S→M |
| H05 | Seguridad | **P0** | `config/features.ts:22`; `local/db.ts:153` | Datos de salud en texto plano en el dispositivo (y posiblemente en la copia de seguridad) | Probar el cifrado en dispositivo y activarlo en producción; `allowBackup: false` | M |
| H06 | Tiendas | **P0** | `i18n/es-CO.ts:1311-1320` | Sin URL pública ni responsable del tratamiento: las dos tiendas lo exigen; incumple la Ley 1581 | Publicar una política completa en una URL; enlazarla en la app y en las fichas | M |
| H07 | Tiendas / Pagos | **P0** | `plus.tsx:70-76`; `config/plans.ts:60-121` | Pantalla de compra que no compra: rechazo (Apple 2.1) | Para la V1, ocultar los planes (pagos pospuestos) o configurar RevenueCat y los productos | S |
| H08 | Tiendas | **P1** | `app.json:6`, `:39` | "Versión de demostración": rechazo | Descripción de producto real | S |
| H09 | Tiendas / Mapa | **P1** | `components/location-map.tsx:3`; `app.json` sin `googleMaps` | Mapa en blanco o cierre de la app en el build de Android | Posponer la ubicación (quitar permisos y pestaña) o agregar la llave de API | S |
| H10 | Recordatorios | **P1** | `infrastructure/notifications.ts:59`; `app.json:25-28` | Avisos de medicamento tardíos con Doze o ahorro de batería | Evaluar `USE_EXACT_ALARM` con su declaración en Play; probar en Xiaomi y Samsung | M |
| H11 | Recordatorios | **P1** | `domain/notifications.ts:53`, `:123-126` | Si nadie abre la app en 8 días, se acaban los avisos | Programación en segundo plano (`expo-background-task`) o push del servidor que renueve el plan | M |
| H12 | Seguridad | **P1** | `local/auth.ts:24`, `:52-58` | PIN de pocos dígitos que se puede romper offline | scrypt también para el PIN y los códigos de recuperación | S |
| H13 | Seguridad | **P1** | `supabase/storage.native.ts:2-4` | Tokens de sesión en SQLite plano | Adaptador de sesión sobre SecureStore (dividido en partes si pasa de 2 KB) | S |
| H14 | Seguridad médica | **P1** | `domain/assistant/parse.ts:150-152` | El chat rellena horarios de medicamento que nadie dictó | Preguntar las horas o marcarlas como "propuesta" para que el cuidador las edite | S |
| H15 | Privacidad | **P1** | `i18n/es-CO.ts:1317`; sin código de exportación | Promete exportar los datos y no se puede (derecho de acceso) | Exportación en JSON o texto con `Share`, o quitar la frase | S |
| H16 | Tiendas | **P1** | no existe `.maestro/` | Nada probado de punta a punta en un dispositivo real | 4 flujos Maestro: registro, alta de medicamento, confirmar toma, sin permiso de avisos | M |
| H17 | Invitación | **P1** | `domain/invites.ts:6-7`, `:45` | Se comparte un código que no se puede aceptar | Ocultar hasta tener servidor; después, enlace universal https | S |
| H18 | Tiendas | **P1** | `app.json:25-28` | Ubicación precisa pedida sin una función de la V1 que la justifique | Quitar los permisos de lo que se pospone | S |
| H19 | Recordatorios | P2 | `infrastructure/notifications.ts:12`, `:37` | Medicamentos y agua comparten canal | Canales separados (medicamentos HIGH, rutina DEFAULT) | S |
| H20 | Recordatorios | P2 | sin `setNotificationCategoryAsync` | El adulto mayor tiene que abrir la app para confirmar | Acciones "Ya la tomé" y "Recordar en 10 min" en la notificación | M |
| H21 | Chat | P2 | `assistant/engine.ts:35` | Emergencias no detectadas (falta de aire, cara torcida) | Ampliar la lista con un profesional; pruebas de corpus | S |
| H22 | Chat | P2 | `assistant/engine.ts:142` | Preguntas de interacción sin derivar al médico | Respuesta fija "Eso lo responde su médico o farmacéutico" | S |
| H23 | Rendimiento | P2 | `local/db.ts:149-153`, `:114` | El store crece sin límite y el arranque se vuelve lento | Retención (p. ej. 90 días en el teléfono) o SQLite por colección | M |
| H24 | Rendimiento | P2 | `robot/buddy.tsx:75`, `:79`; `hero.tsx`; `bottom-tab-bar.tsx:47` | Batería y GPU en gama baja | Quitar los bucles infinitos y el blur en Android | S |
| H25 | Accesibilidad | P2 | `theme/index.ts:503`; `button.tsx:80` (46 usos) | Botones de 40 dp, por debajo del mínimo | Mínimo de 48, o `hitSlop` | S |
| H26 | Accesibilidad | P2 | `features/elder/screen.tsx` | Demasiadas decisiones para el adulto mayor | Una tarea a la vez + Llamar y Pedir ayuda fijos | M |
| H27 | Seguridad | P2 | `routine/[section].tsx:124`; `settings/[section].tsx:389` | Rutas Futuro accesibles por enlace profundo | Redirect en `/food` y `/health/watch` cuando la bandera está apagada | S |
| H28 | Calidad | P2 | `state/session.ts` (`clearScheduled` y `syncIfRemote` con `.catch(() => undefined)`), `screen.tsx:142` | Fallos silenciosos | Registrar el fallo y mostrarlo ("No pude programar tus avisos") | S |
| H29 | Calidad | P2 | cobertura de ramas 64,64 %, funciones 62,6 % | Por debajo del umbral de la skill | Subir la cobertura en notificaciones, dosis y sesión | M |
| H30 | Calidad | P3 | `package.json` (`@expo/ui`, `expo-symbols`, `expo-device`, `expo-linking`, `react-native-url-polyfill`) | Binario más pesado | Desinstalar | S |
| H31 | Calidad | P3 | `npm audit`: 1 crítica, 1 alta (herramientas de compilación) | Riesgo bajo, pero sale en los escaneos | `npm audit fix` | S |
| H32 | Tiendas | P3 | `app.json` `ios` | Pregunta de cifrado en cada envío | `ITSAppUsesNonExemptEncryption: false` | S |
| H33 | Tiendas | P3 | `app.json:14`, `:18` | El identificador no se puede cambiar después | Confirmar la propiedad de `buddy.co` antes del primer envío | S |
| H34 | Calidad | P3 | `.claude/skills/buddy-testing` (Jest 29, RNTL 13, SDK 57) frente a `package.json` (Jest 30, RNTL 14, SDK 58) | Guía de pruebas desactualizada | Actualizar la skill | S |
| H35 | Calidad | P3 | carpetas `dist-*` y `.audit-*`; 18 auditorías en `docs/` | Ruido y fuente de verdad fragmentada | Limpiar y archivar | S |

## D. Lo que sobra o se puede eliminar

- **Del build V1:** planes y pagos (`plus.tsx`, `react-native-purchases`), rol de enfermera (`app/nurse`), ubicación y mapa (`react-native-maps`, `expo-location` y sus permisos), nutrición (`/food`), reloj (`/health/watch`, `expo-sensors`), automatizaciones de ánimo, sueño y caminata, agua y comidas (posponer), gráficas animadas.
- **Decoración:** bucles del robot, portada animada de arranque, Liquid Glass y blur, la mayoría de los degradados, onboarding de 1 045 líneas.
- **Dependencias sin uso:** `@expo/ui`, `expo-symbols`, `expo-device`, `expo-linking`, `react-native-url-polyfill`.
- **Repo:** `dist-*`, `.audit-*`, auditorías antiguas (moverlas a `docs/archivo/`).

## E. Lo que falta para cumplir la promesa

1. Servidor (Supabase) con cuentas reales para el hijo y el adulto mayor en **dos teléfonos**.
2. Detección en el servidor de "sin confirmar", "silencio" y "pidió ayuda", con **push al hijo** y control de entrega ("último aviso entregado hace X").
3. Recordatorios fiables con la app cerrada: alarmas exactas, renovación en segundo plano y acciones en la notificación.
4. Datos cifrados y una política de privacidad pública y completa.
5. Un resumen diario para el hijo que llegue a **su** teléfono (hoy `scheduleDailySummary` lo programa en el teléfono local, `infrastructure/notifications.ts:129-139`).
6. Prueba en dispositivos reales de gama baja (E2E).

## F. Top 10 de trabajo (en orden)

1. **Recortar y alinear los textos con la realidad** (H03, H07, H08, H15, H17, H18, apartado D). Sin dependencias. Es lo que más baja el riesgo con el menor esfuerzo.
2. **"Pedir ayuda" que funcione sin servidor** (H04): llamada o SMS directo al contacto principal. Sin dependencias.
3. **Cifrado en reposo en producción + `allowBackup: false`** (H05), probado en dispositivo. Sin dependencias.
4. **PIN con scrypt y sesión en SecureStore** (H12, H13). Sin dependencias.
5. **Proyecto Supabase: esquema, RLS y pruebas de RLS** (H02). Depende de 4 (sesión segura).
6. **Sincronización activada y probada con dos teléfonos** (H02). Depende de 5.
7. **Push al hijo + detección en el servidor** (H01). Depende de 5 y 6.
8. **Fiabilidad de los recordatorios en Android** (H10, H11, H19, H20). Independiente; se puede hacer en paralelo con 5–7.
9. **Política de privacidad pública, formularios de tienda, identificador y E2E con Maestro** (H06, H16, H32, H33). Depende de 1 (qué funciones quedan) y de 7 (qué datos salen del teléfono).
10. **Rendimiento y accesibilidad en gama baja** (H23–H26) y limpieza (H28–H31, H34, H35). Después de 1.

## G. Lo que NO pude verificar y cómo probarlo

| Qué | Cómo probarlo |
|---|---|
| Hora real de los avisos con la app cerrada y en Doze | Build `preview` en un Android de gama baja (Xiaomi o Samsung A0x) con ahorro de batería: programar una toma a +10 min, cerrar la app, apagar la pantalla y anotar el retraso. Repetir tras reiniciar el teléfono |
| Mapa en el build de Android | `eas build --profile preview -p android`, abrir la pestaña Ubicación |
| Cifrado AES en el dispositivo | Activar la bandera en `preview`, crear datos, cerrar y abrir, medir el tiempo de arranque |
| Tiempo de scrypt al iniciar sesión | Gama baja: cronometrar el inicio de sesión |
| `allowBackup` efectivo | `npx expo prebuild` en una copia y revisar `AndroidManifest.xml` |
| TalkBack y VoiceOver | Recorrer el alta, la pantalla del adulto mayor y la confirmación de toma con el lector de pantalla; todo control debe anunciar su nombre y rol |
| Texto al 200 % | Ajustes del sistema → fuente máxima → revisar que nada se corte en la pantalla del adulto mayor e Inicio |
| Rendimiento con meses de datos | Sembrar 6 meses de tomas ficticias `[PRUEBA]` y medir el arranque |
| Sincronización con Supabase | Requiere proyecto: dos teléfonos, el padre confirma, el hijo lo ve en menos de 1 min |
| Detección de emergencias en el chat | Corpus de 50 frases revisado por un profesional de salud |
| Cobertura por módulo crítico | `npx jest --coverage --collectCoverageFrom='src/domain/{notifications,dose-safety,schedule,status}.ts'` |

## H. Preguntas antes de cambiar cosas

1. ¿El primer lanzamiento puede ser **"un solo teléfono"** (el padre lo usa y el hijo lo revisa cuando lo tiene en la mano), o es obligatorio que el hijo reciba avisos en **su** celular desde el día 1? Esto decide si los puntos 5–7 del Top 10 bloquean el lanzamiento.
2. ¿Confirmas **posponer pagos, enfermera, ubicación, nutrición, reloj y la invitación** del build V1?
3. ¿Quién es el **responsable del tratamiento de datos** (persona o empresa, NIT, dirección, correo) para la política de privacidad? ¿Tienes un dominio para publicarla (`buddy.co`, `buddy.app`)?
4. ¿Mercado de lanzamiento: solo Colombia o también otros países (RGPD, HIPAA)?
5. ¿Cuentas con un profesional de salud que revise los textos del chat, la lista de emergencias y las alertas?
6. ¿Qué celulares de prueba tienes (marca, modelo y versión de Android/iOS)? ¿Tienes cuenta de Apple Developer y de Google Play Console?
7. ¿Aceptas pedir `USE_EXACT_ALARM` (requiere justificar en Play que BUDDY es una app de recordatorios de medicamentos)?
8. "Pedir ayuda" sin servidor: ¿prefieres que **llame** directamente al contacto principal o que envíe un **SMS** prellenado?

---

**Base del informe:** cerca del **85 % se basa en leer el código** (archivos citados con su línea) y cerca del **15 % en comandos ejecutados**: `tsc`, `expo lint`, `jest --coverage` (972 pruebas), `npm audit` y `expo-doctor`, todos el 2026-12-04. **Nada se probó en un celular real**: todo lo que depende del dispositivo está marcado NO VERIFICADO.
