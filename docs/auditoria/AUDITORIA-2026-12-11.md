# Auditoría BUDDY — 2026-12-11 (código, seguridad, transmisión, tecnología, eficiencia y colores)

Rama `feature/quitar-supabase-preparar-aws`, commit `2735835`. Esta auditoría **verifica** los hallazgos de
`AUDITORIA-BUDDY.md` (12-04) y `../auditoria-app-v1.md` (12-07) contra el código actual: ninguno se había corregido.
Además añade los que esas auditorías no vieron (marcados **NUEVO**).

Línea base antes de cambiar nada: `tsc` limpio, `expo lint` limpio, **55/55 suites y 980/980 pruebas** en verde.

Severidad: **P0** bloquea el lanzamiento · **P1** se corrige antes de publicar · **P2** importante · **P3** menor.
Columna «Ronda»: **Sí** = se corrige en esta ronda; **No** = queda pendiente, con el motivo.

## 1. Seguridad y privacidad

| ID | Sev. | Evidencia | Qué pasa | Ronda |
|---|---|---|---|---|
| S1 | P0 | `config/features.ts:21` | La base local completa (medicamentos, tomas, ánimo, ubicaciones, PIN) queda en AsyncStorage **en texto plano** en producción. El cifrado AES-256-GCM ya existe y tiene pruebas, pero solo está encendido en desarrollo | Sí |
| S2 | P0 | `app.json` (sin `allowBackup`) | Android deja `allowBackup=true`: la base y las fotos van a la copia de Google | Sí |
| S3 | P1 | `settings/[section].tsx:424` **NUEVO** | «Exportar mis datos» copia **todos los datos de salud** al portapapeles. Otras apps y teclados pueden leerlo, y en iOS el portapapeles universal lo pasa a otros equipos | Sí: hoja de compartir del sistema |
| S4 | P1 | `state/handoff.ts:13` | PIN de entrega: SHA-256 iterado 300 veces. Con el almacén en la mano se rompe en milisegundos | Sí: scrypt con migración |
| S5 | P1 | `infrastructure/index.ts:12`, `infrastructure/supabase/*` | Código de Supabase sin uso que se enciende con una variable de entorno y guardaría los tokens en SQLite sin cifrar | Sí: eliminado |
| S6 | P2 | `infrastructure/local/media.ts:23` | `deletePhoto` no se llama nunca: las fotos de medicamentos quedan en el teléfono al eliminar la cuenta o los datos | Sí |
| S7 | P2 | `food.tsx`, `health/watch.tsx` | Funciones apagadas a las que se llega con un enlace `buddy://food` | Sí: redirección |
| S8 | P2 | config resuelta de Android | Se piden RECORD_AUDIO, SYSTEM_ALERT_WINDOW y READ/WRITE_EXTERNAL_STORAGE, que no se usan | Sí: `blockedPermissions` |
| S9 | P2 | config resuelta de iOS | Textos de permisos en inglés y genéricos (ubicación «siempre», movimiento, Face ID); falta la declaración de cifrado | Sí |
| S10 | — | `local/auth.ts` | Contraseñas con scrypt, comparación en tiempo constante, bloqueo creciente, errores que no revelan si el correo existe, sesión en SecureStore. **Bien** | — |

## 2. Transmisión de información

| ID | Sev. | Evidencia | Qué pasa | Ronda |
|---|---|---|---|---|
| T1 | P2 | `utils/maps.ts:6`, `:13` **NUEVO** | Los enlaces de Apple Maps usan `http://` y llevan la dirección o las coordenadas del adulto mayor | Sí: `https://` |
| T2 | — | `infrastructure/knowledge.ts` | La única llamada de red (INVIMA → RxNorm → MedlinePlus) usa HTTPS, tiempo límite de 8 s y solo envía el nombre del medicamento, nunca datos de la persona. **Bien** | — |
| T3 | P0 | sin `getExpoPushTokenAsync`; `sync/engine.ts` | **Nada sale del teléfono hacia el hijo**: ni push, ni sincronización. «Pedir ayuda», «sin confirmar» y «silencio» solo se ven en el mismo teléfono | No: necesita el backend de AWS (Cognito + API + push) |
| T4 | P1 | `config/env.ts:67` | `BACKEND_CONFIG` (local o aws) no se usa: con `EXPO_PUBLIC_BACKEND=aws` la app sigue en modo local sin avisar | No: depende de elegir la librería de Cognito (`auditoria-app-v1.md` §3.1) |
| T5 | — | `domain/notifications.ts` | El nombre del medicamento solo aparece en la pantalla bloqueada si el familiar lo activó (`showMedName`). **Bien** | — |

## 3. Recordatorios, eficiencia y rendimiento

| ID | Sev. | Evidencia | Qué pasa | Ronda |
|---|---|---|---|---|
| R1 | P1 | `features/elder/screen.tsx:116` | Los avisos no se recalculan al volver del segundo plano ni al cambiar la zona horaria (un viaje): suenan a la hora vieja | Sí |
| R2 | P1 | `infrastructure/notifications.ts:78-85` | Para reprogramar se cancelan **todos** los avisos y se programan uno por uno; si la app se cierra a mitad, faltan avisos | Sí: solo se cancela lo que sale del plan |
| R3 | P2 | `infrastructure/notifications.ts:12` | Un solo canal de Android: si el usuario silencia el agua, también silencia los medicamentos | Sí: canal propio para medicamentos |
| R4 | P2 | `features/elder/screen.tsx:141` | Si programar falla, el error se traga: el hijo sigue viendo «aviso entregado» del plan anterior | Sí: se registra como error |
| R5 | P2 | `hooks/use-now.ts` **NUEVO** | El reloj de 30 s sigue redibujando la pantalla del adulto mayor con la app en segundo plano (Android): gasta batería | Sí: se pausa y se actualiza al volver |
| R6 | P1 | `app.json`; sin categorías de notificación | Sin alarmas exactas, sin «Ya la tomé» en la notificación y sin renovación en segundo plano | No: requiere medir en teléfonos reales y decidir `USE_EXACT_ALARM` |
| R7 | P2 | `local/db.ts:148` | La base entera se reescribe (y ahora se cifra) en cada cambio y crece sin límite | No: se resuelve con la API (el servidor como fuente de verdad) |
| R8 | P3 | `robot/buddy.tsx:75-84` | Animaciones infinitas decorativas; respetan «reducir movimiento» | No: decisión de diseño; medir en gama baja |

## 4. Colores y accesibilidad

| ID | Sev. | Evidencia | Qué pasa | Ronda |
|---|---|---|---|---|
| C1 | P2 | `features/onboarding/hero.tsx:58-63` **NUEVO** | Texto blanco sobre la parada media del degradado: **3,66:1** (coral) y **4,17:1** (turquesa), por debajo de 4,5:1. El comentario del código dice «≥ 5,5:1», y no hay prueba que lo verifique | Sí: colores más profundos y prueba |
| C2 | — | `theme/__tests__/contrast.test.ts` | Los 4 temas (claro, oscuro y alto contraste) pasan la prueba de contraste AA/AAA. **Bien** | — |
| C3 | P3 | `features/onboarding/hero.tsx` | 50 colores fijos fuera del tema (solo en el onboarding) | No: son las escenas de ejemplo; con la prueba de C1 basta |
| C4 | P2 | `features/elder/screen.tsx` | Demasiadas decisiones en una pantalla para el adulto mayor | No: validarlo con 3–5 adultos mayores antes de rediseñar |

## 5. Producto y tiendas

| ID | Sev. | Evidencia | Qué pasa | Ronda |
|---|---|---|---|---|
| P1 | P0 | `i18n/es-CO.ts:59` | El onboarding promete «Te avisamos a ti y a quien tú elijas», y no hay avisos a otro teléfono | Sí: texto honesto |
| P2 | P1 | `config/plans.ts:89-119` | Los planes venden reloj, PDF, avisos en el celular de la enfermera y «tus hermanos ven lo mismo»: nada de eso existe | Sí: se quitan los beneficios inexistentes |
| P3 | P1 | `app.json:6`, `:39` | La descripción dice «Versión de demostración con datos de ejemplo» | Sí |
| P4 | P0 | `plus.tsx:68-83` | La pantalla de compra no compra (sin RevenueCat): Apple lo rechaza (2.1) | No: decide si ocultas los planes en la V1 o configuras RevenueCat |
| P5 | P0 | `legal/[doc].tsx` | Falta una URL pública de la política de privacidad con el responsable del tratamiento | No: necesita tus datos legales y un dominio |

## 6. Tecnología y calidad de código

| ID | Sev. | Evidencia | Qué pasa | Ronda |
|---|---|---|---|---|
| Q1 | — | `tsconfig.json` | `strict`, 0 `any`, 0 `@ts-ignore`; dominio puro con pruebas. **Bien** | — |
| Q2 | P2 | `package.json` | Dependencias sin uso: `@supabase/supabase-js`, `react-native-url-polyfill`, `@expo/ui`, `expo-device`, `expo-symbols`; `expo-sqlite` solo lo usaba Supabase | Parcial: se quita el plugin `expo-sqlite`; desinstalar paquetes necesita `npm` (tu permiso) |
| Q3 | P2 | `node_modules` | Falta instalar `expo-dev-client` (`expo install --check` falla) | No: necesita `npm install` |
| Q4 | P2 | cobertura de ramas 64,7 % | Por debajo de lo que pide la skill de pruebas; sin E2E (Maestro) | No: trabajo propio |

## 7. Lo que no se puede verificar sin un teléfono

Hora real de los avisos con Doze, avisos tras reiniciar, arranque con la base cifrada en gama baja, TalkBack/VoiceOver,
mapa de Android sin llave de Google Maps, permisos finales del APK. Cómo probar cada uno: `AUDITORIA-BUDDY.md` §G.

## 8. Verificación de la ronda de correcciones (2026-12-11)

| Comprobación | Antes | Después |
|---|---|---|
| `npx tsc --noEmit` | limpio | limpio |
| `npx expo lint` | limpio | limpio |
| `npx jest` | 55 suites, 980 pruebas | **57 suites, 991 pruebas**, todas en verde (6 pruebas del adaptador de Supabase se fueron con él) |
| `npx expo config --type introspect` | `allowBackup` true, 4 permisos de sobra, textos iOS en inglés | `allowBackup="false"`; RECORD_AUDIO, SYSTEM_ALERT_WINDOW y READ/WRITE_EXTERNAL_STORAGE con `tools:node="remove"`; todas las `*UsageDescription` en español; `ITSAppUsesNonExemptEncryption=false`; sin Motion ni ubicación temporal |

Pruebas nuevas: migración del PIN a scrypt (`state/__tests__/handoff.test.ts`), borrado de fotos al purgar
(`infrastructure/__tests__/purge-photos.test.ts`), reemplazo parcial y canal de medicamentos
(`infrastructure/__tests__/notifications-replace.test.ts`), contraste del onboarding (`theme/__tests__/contrast.test.ts`)
y redirección de la función apagada (`__tests__/v24/food-screen.test.tsx`).

Límites de lo corregido:
- **S1** está encendido, pero el arranque con la base cifrada **no se midió en un teléfono**: hacerlo en el primer build `preview`.
- **R4** registra el fallo (`state: 'error'`) y, desde el commit `cbe6e0e`, la pantalla del adulto mayor lo dice («Los avisos no quedaron listos» con «Intentar de nuevo»).
- **R2** reemplaza cada aviso cancelando su clave justo antes de volver a programarlo: la ventana sin aviso es de una sola toma, no del plan entero.

## 9. Qué depende del servidor (no prometerlo al hijo antes de tiempo)

Hoy (V1) **todo vive en el teléfono del adulto mayor**. El hijo solo ve sus datos si usa **ese mismo teléfono**.
Etapas según `buddy-backend/docs/plan-v1.md` (0 a 8): están desplegadas en dev las entregas A y B de la etapa 1
(perfil, alta del adulto mayor, contraseña temporal, consentimiento). La etapa 2 es «medicamentos y horarios»; la 6,
borrado, exportación y registro de consentimientos; la 7, planes. El plan no fija el alcance exacto de las etapas 3 a 5:
abajo se agrupa por la ruta del servidor que cada función necesita. **Confirmar la numeración con el backend.**

| Función que no se puede prometer todavía | Qué necesita del servidor | Etapa |
|---|---|---|
| Iniciar sesión con la misma cuenta en otro celular | Cognito en la app (librería pendiente, §10) | 1 (servidor listo en dev; falta la app) |
| Que el hijo vea en SU celular los medicamentos y horarios | `PUT/GET` de medicamentos y horarios | 2 |
| Que el hijo vea en su celular si la toma se confirmó | `POST /occurrences/{id}/confirm`, `GET …/occurrences` | 3 a 5 |
| **Aviso al hijo cuando una toma queda «sin confirmar»** | tick del servidor + `GET …/alerts` + push | 3 a 5 |
| **Aviso al hijo cuando el adulto mayor pide ayuda** | `POST /help` + push | 3 a 5 |
| **Aviso de «silencio»** (el teléfono no da señales) | `POST /heartbeat` + tick | 3 a 5 |
| Notificaciones push al celular del hijo | `PUT /devices/{id}` (token Expo) | 3 a 5 |
| Chequeo diario y ubicación vistos desde otro celular | `POST /checkins`, `PUT /location` | 3 a 5 |
| Aceptar una invitación familiar desde otro celular | `POST /invites/redeem` (hoy la app responde `needs_backend`) | 1 (entrega C) |
| Borrar o exportar la cuenta en el servidor | `DELETE /me`, `GET /me/export` | 6 |
| Planes de pago | `GET /me/entitlements` (en la V1 todo es gratis y oculto) | 7 |

**Lo que SÍ funciona hoy, en el teléfono del adulto mayor:** recordatorios locales a la hora, confirmar tomas, pedir
ayuda (queda marcado en BUDDY), resumen del día, existencias, registro para el médico y el aviso propio cuando el
teléfono rechaza los recordatorios. Frases seguras para el hijo hoy: «BUDDY le recuerda cada toma en su celular y deja
todo anotado». Frases que **no** se pueden decir hasta las etapas 3 a 5: «te avisamos a tu celular», «te enteras al
instante si no la toma o si pide ayuda».

## 10. Segunda ronda (2026-12-11): respuestas a las decisiones

Rama `fix/auditoria-2026-12-11`, sin push. Commits: seguridad, privacidad, avisos, UI, docs, dependencias (aparte),
estabilidad de Jest, V1 gratis (`FEATURES.paidPlans` apagado), mensaje de avisos fallidos, política de privacidad
(`docs/legal/POLITICA_DE_PRIVACIDAD.md`, con huecos `[[ ]]`). Verificación final: `tsc` y `lint` limpios; Jest 59 suites
y 1000 pruebas en verde.

### 10.1 Librería de Cognito (NO instalada; falta tu aprobación)

Datos de npm (2026-12-11). Todas son Apache-2.0:

| Opción | Versión | Código nativo | SRP | NEW_PASSWORD_REQUIRED | Tokens en SecureStore | Rotación de refresh (`GetTokensFromRefreshToken`) | Observaciones |
|---|---|---|---|---|---|---|---|
| A. `aws-amplify` 6.22.2 + `@aws-amplify/react-native` 1.3.3 | estable | **Sí** (android/ios, AmplifyRTNCore) + `react-native-get-random-values`; necesita dev build, no Expo Go | Sí (`PASSWORD_SRP`) | Sí (`CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED` + `confirmSignIn`) | Sí: `cognitoUserPoolsTokenProvider.setKeyValueStorage` (interfaz async; SecureStore no tiene `clear`, hay que llevar las claves) | **No documentada** | Trae `react-native-url-polyfill`, que se acaba de quitar; `@aws-amplify/auth` ocupa 3,3 MB sin empaquetar |
| B. `amazon-cognito-identity-js` 10.0.1 | **reescrita, 10.0.0 publicada el 2026-12-10** | No (JS puro, funciona en Expo Go) + `react-native-get-random-values` | Sí, por defecto | API igual a Amplify v6; el README no muestra el paso de nueva contraseña: **sin verificar** | Sí: `tokenStorage` con `getItem/setItem/removeItem` (encaja con SecureStore) | **No documentada** (solo menciona `RefreshTokenReuseException`) | 1,2 MB sin empaquetar; demasiado nueva para datos de salud sin probarla antes |
| C. `fetch` propio + `cognito-srp-helper` 2.3.5 | última versión 2026-01 | No | Sí (helper) | Sí (`RespondToAuthChallenge` a mano) | Sí (lo escribimos) | **Sí**, es un POST simple | Arrastra `@aws-sdk/client-cognito-identity-provider` y `crypto-js`; más código propio |

**Recomendación provisional: A (Amplify v6)**, que es la opción madura y mantenida y la que el resto de la industria usa
con Cognito. Antes de instalarla hay que **resolver un bloqueo**: el cliente de adultos mayores del backend exige
`GetTokensFromRefreshToken` (rotación, `api-dev.md`). Ni A ni B documentan ese soporte. Opciones:
(1) comprobarlo con el pool de dev y usuarios `[PRUEBA]` en una rama aparte;
(2) si no lo soporta, pedir al backend desactivar la rotación en ese cliente;
(3) si no se puede, usar C solo para renovar.
B pasa a ser la mejor opción si en unas semanas demuestra estabilidad, porque no tiene código nativo.

### 10.2 Alarmas exactas (sin pedir `USE_EXACT_ALARM`)

- **Hoy:** la app no declara `SCHEDULE_EXACT_ALARM` ni `USE_EXACT_ALARM`. Con eso, expo-notifications programa con
  `setAndAllowWhileIdle` (lo comprobé en `ExpoSchedulingDelegate.kt`). Según la documentación de Android, esas
  alarmas pueden llegar **hasta una hora tarde** y, en Doze, esperar hasta que el teléfono salga del reposo.
- **Política de Google Play:** **SIN VERIFICAR**. La página oficial de alarmas exactas
  (support.google.com/…/answer/12253906) no se pudo leer en esta ronda. Según Android, `USE_EXACT_ALARM` se concede
  sola, el usuario no la puede quitar y Play la limita a casos de uso concretos. `SCHEDULE_EXACT_ALARM` la concede el
  usuario y no viene dada en apps con target 33 o más. Antes de decidir hay que leer la política vigente y ver si
  «recordatorio de medicamentos» entra en las categorías permitidas.
- **Plan de pruebas en teléfonos reales** (build `preview`, sin el permiso):
  1. Teléfonos: un Samsung de gama media y un Xiaomi/Redmi (ahorro de batería agresivo), un Android 14 o 15 de serie
     y, si se puede, un Android 12 y un iPhone de control.
  2. Programar 6 tomas `[PRUEBA]` cada 15 min y anotar la hora real de cada aviso en cuatro escenarios:
     pantalla apagada 1 h; teléfono quieto toda la noche (Doze profundo); ahorro de batería activado; app cerrada
     desde recientes.
  3. Criterio: ningún aviso más de 5 min tarde. Si alguno pasa de 5 min, probar en otra rama la entrega
     `delivery: 'alarmClock'` (`setAlarmClock`) con `SCHEDULE_EXACT_ALARM` pedido en contexto, y repetir.
  4. Reiniciar el teléfono y confirmar que los avisos vuelven (`RECEIVE_BOOT_COMPLETED`).
  5. Guardar los resultados en `docs/PRUEBAS_EN_DISPOSITIVO.md`.
