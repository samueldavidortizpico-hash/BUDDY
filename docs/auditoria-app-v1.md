# Auditoría de la app BUDDY v1 (Expo / React Native) — preparación para Cognito y la API en AWS

**Fecha:** 2026-12-07 · **Rama:** `feature/quitar-supabase-preparar-aws` (commit `2735835`) · **Alcance:** solo lectura. No se cambió código, no se instalaron dependencias y no hubo commits.

**Cómo leer las evidencias.** En cada hallazgo:
- **[L]** significa que leí el código o la configuración.
- **[E]** significa que ejecuté un comando y vi el resultado.
- **[D]** significa que sale de la documentación oficial y no lo probé.

Nada de este informe se probó en un teléfono real.

---

## 0. Comandos ejecutados y resultado

| Comando | Resultado | Nota |
|---|---|---|
| `npx expo-doctor` | **20/20 checks passed** [E] | — |
| `npx expo install --check` | **Falla**: `"expo-dev-client" is added as a dependency in your project's package.json but it doesn't seem to be installed` [E] | `node_modules/expo-dev-client` no existe. Hay que reinstalar con `npm install` (no lo hice: instalar está fuera del alcance). Mientras tanto, la comprobación de versiones no se pudo completar |
| `npx tsc --noEmit` | Sin errores (EXIT 0) [E] | — |
| `npx expo lint` | Sin errores (EXIT 0) [E] | — |
| `npx jest --coverage` (cobertura enviada al scratchpad, fuera del repo) | **973 de 980 pruebas pasan; 7 suites fallan** por `Exceeded timeout of 30000 ms` [E] | Cobertura total: líneas 75,0 %, sentencias 71,3 %, ramas 64,7 %, funciones 62,6 % |
| Las 7 suites fallidas, otra vez, sin cobertura | 6 siguen fallando, todas por tiempo agotado (en la primera prueba o en el `beforeEach`) [E] | — |
| `pin-render` y `chat-guided` en serie (`-i`) | **18/18 pasan en 30 s** [E] | Los fallos se deben a la carga en paralelo en esta máquina, no a errores lógicos |
| `npx expo config --type introspect` (no genera `android/` ni `ios/`) | Configuración nativa resuelta: permisos de Android, `allowBackup` y claves de Info.plist [E] | Los manifiestos propios de cada librería (p. ej. `RECEIVE_BOOT_COMPLETED` de expo-notifications) se fusionan al compilar y **no** aparecen aquí |
| Lectura en AWS (`DescribeUserPool`, `DescribeUserPoolClient`, `ListUserPools`, `GetApis`) | Con las credenciales de esta sesión, el pool `us-east-2_seBmtRR9M` y el cliente **no existen**; en us-east-2 no hay ningún pool ni la API `qyvc1vzhmi` [E] | Probablemente es otra cuenta de AWS. No pude verificar la configuración real del backend (ver §6) |

---

## 1. Mapa del proyecto

### 1.1 Versiones [L] `package.json`
- `expo ~58.0.26`, `react-native 0.88.1`, `react 19.3.0`, `typescript ~6.0.3`, `expo-router ~58.0.32`.
- `app.json`: `experiments.typedRoutes: true` y `reactCompiler: true`. Con el React Compiler, que no haya `React.memo` es normal: el compilador memoiza por su cuenta.
- `tsconfig.json`: `strict: true`; alias `@/*` → `src/*`.
- Pruebas: `jest ~30.5.2`, `jest-expo ~58.0.15`, `@testing-library/react-native ^14.1.0`.

### 1.2 Estructura [L]
```
src/
  app/              rutas de Expo Router (43 archivos)
  components/       sistema de diseño (button, forms, feedback, states, robot, mapa…)
  config/           env.ts (local|aws), features.ts (interruptores), plans.ts
  domain/           lógica pura: notificaciones, tomas, estado, permisos, asistente por reglas
  features/         piezas de pantalla grandes (elder/screen, onboarding/hero, setup, chat…)
  infrastructure/   local/ (auth, db, cifrado, medios), supabase/, notifications, location, knowledge
  state/            casos de uso + stores zustand (session, care, assistant, handoff…)
  i18n/             es-CO.ts (1 332 líneas, todos los textos)
  theme/            tokens, tema claro/oscuro/alto contraste, contraste probado
```
Capas: `domain` (puro) → `state` (casos de uso) → `infrastructure` (adaptadores). Hay una excepción: `src/domain/entitlements.ts:40` importa `react-native-purchases` desde el dominio.

### 1.3 Navegación [L]
- Raíz `src/app/_layout.tsx:92-95`: un `Stack` que espera a que la base, las fuentes, la apariencia y la sesión estén listas (`:56-57`).
- Grupos protegidos:
  - `(caregiver)/_layout.tsx:15-19`: sin sesión, va a `/`; con rol elder, a `/elder`; con rol nurse, a `/nurse`; con el teléfono entregado (handoff), a `/elder`.
  - `elder/_layout.tsx:22-23`.
  - `nurse/_layout.tsx:13-14`.
- Pestañas del cuidador: `(caregiver)/(tabs)/_layout.tsx`, con `expo-router/js-tabs` y las pestañas Inicio, Salud, Ubicación y Rutina. El chat de BUDDY es una ruta del stack.
- Sin guardia: `legal/[doc]` (es pública, está bien) y `dev/gallery` (se protege sola con `FEATURES.devTools`, `gallery.tsx:34`).

### 1.4 Estado global [L]
- **zustand**:
  - `useDb` (`infrastructure/local/db.ts:148-156`, persistido en AsyncStorage);
  - `useSession` (`state/session.ts:22`);
  - `useAppearanceStore` (`theme/provider.tsx`).
- Todas las lecturas y escrituras pasan por una **frontera de acceso** por cuenta y persona (`db.ts:194-195`, instalada en `session.ts:27`).

### 1.5 Pantallas y su estado [L]
«Completa» significa que funciona de punta a punta **en un solo teléfono**: hoy no hay servidor activo.

| Ruta | Estado | Evidencia |
|---|---|---|
| `(auth)/index`, `sign-in`, `sign-up`, `onboarding` | Completas (cuentas locales) | `infrastructure/local/auth.ts` |
| `(auth)/forgot-password` | **Parcial**: en local no envía correo, solo explica | `local/auth.ts:243-245` |
| `(tabs)/summary`, `routine`, `health` | Completas (local) | — |
| `(tabs)/location` | Parcial: solo en primer plano. El mapa del build de Android no se verificó (no hay llave de Google Maps en `app.json`) | `components/location-map.tsx` |
| `buddy` (chat) | Completo y **basado en reglas**, sin IA | `domain/assistant/engine.ts:434` (esqueleto sin conectar) |
| `medication/new`, `medication/[id]` | Completas | — |
| `medication/scan` | **Parcial**: toma o elige una foto y la adjunta; no extrae datos (correcto: sin IA) | `scan.tsx:44`, `:37` |
| `alerts`, `family`, `setup`, `handoff`, `preview`, `account-switch`, `settings/*`, `routine/*` | Completas (local). Las leí parcialmente | — |
| `settings/invite` | **Maqueta**: genera y comparte un código que nadie puede aceptar sin servidor | `invite.tsx:66-68` |
| `plus` (planes y compra) | **Maqueta en producción**: sin llave de RevenueCat solo muestra «no configurado»; en desarrollo activa un plan de prueba | `plus.tsx:68-83` |
| `food` | **Apagada** (`FEATURES.foodAnalysis = false`), pero el chat puede abrirla | `buddy.tsx:97` |
| `health/watch` | **Apagada** (`FEATURES.watch = false`) | `settings/[section].tsx:389` |
| `elder/*` | Completas (local) | `features/elder/screen.tsx` |
| `nurse/index` | Completa, pero solo en el mismo teléfono | — |
| `legal/[doc]` | Textos dentro de la app; **no hay URL pública** | `legal/[doc].tsx:14` |
| `dev/gallery` | Solo desarrollo | `gallery.tsx:34` |

---

## 2. Hallazgos

Esfuerzo: horas aproximadas de una persona, incluidas las pruebas.

### 2.1 Autenticación y datos

| Área | Archivo:línea | Qué pasa | Riesgo | Propuesta | Esfuerzo |
|---|---|---|---|---|---|
| Auth | `src/config/env.ts:67` | [L] `BACKEND_CONFIG` (local\|aws, con validación) **no se usa en ningún lugar** fuera de su prueba. La app sigue eligiendo el proveedor con las variables viejas `EXPO_PUBLIC_AUTH_PROVIDER` y `EXPO_PUBLIC_DATA_SOURCE` (`infrastructure/index.ts:12-13`) | alto | Hacer que `getAuthService()` dependa de `BACKEND_CONFIG.backend`. Si es `aws` y la configuración es inválida, mostrar «Servidor no configurado» en lugar de caer en silencio a local | 2 |
| Auth | `src/infrastructure/index.ts:8-10, 18`; `src/infrastructure/supabase/*` | [L] Supabase se usa aquí: `client.ts` (`getSupabase`, `supabaseConfigured`), `auth.ts` (`createSupabaseAuthProvider`, `toUser`), `sync.ts` (`syncAccount`, `toRow`, `fromRow`, `TABLES`, `PAGE`), `storage.native.ts` / `storage.ts` (`sessionStorage`), además de `src/__tests__/v5/seguridad.test.tsx:16-18, 27, 289, 340-341`. Fuera de esa carpeta solo hay comentarios (`domain/auth.ts:1, 54, 70-71`; `domain/permissions.ts:8`; `domain/types.ts:3`; `local/db.ts:98, 122`; `sync/engine.ts:3`; `session.ts:3`; `assistant/engine.ts:434`) | medio | Borrar `src/infrastructure/supabase/`, las pruebas Supabase de `seguridad.test.tsx` (conservar las de `toRow`/`fromRow` si se reusan para la API) y `syncIfRemote`. Cambiar `AuthService.kind` a `'local' \| 'cognito'`. Quitar `@supabase/supabase-js`, `react-native-url-polyfill` y el plugin y paquete `expo-sqlite` (`app.json:88`), que solo usa `storage.native.ts:2` | 3 |
| Auth | `src/infrastructure/supabase/storage.native.ts:2-4` | [L] Hoy la sesión de Supabase se guardaría en `localStorage` sobre **SQLite sin cifrar**, no en SecureStore | medio (desaparece al quitar Supabase) | No repetirlo con Cognito: los tokens solo en SecureStore (ver §3) | — |
| Auth | `src/infrastructure/secure-storage.ts:12-16` | [L] Bien: en el teléfono, SecureStore (Keychain/Keystore); en web, AsyncStorage (sin seguridad, solo para desarrollo) | bajo | Reusarlo para los tokens. [D] La guía de expo-secure-store advierte que los valores de más de ~2 KB pueden fallar en algunas plataformas: guardar cada token en su propia clave y medir el tamaño real del id token | 1 |
| Auth | `src/domain/auth.ts:53-84` | [L] El contrato `AuthService.signIn` devuelve `AuthUser` directamente: **no admite retos** como NEW_PASSWORD_REQUIRED | alto | Devolver `{ kind: 'signedIn', user } \| { kind: 'newPasswordRequired', session }` y añadir `completeNewPassword(session, password)` | 3 |
| Auth | `src/domain/auth.ts:74-78`; `src/state/session.ts:132-143` | [L] Hoy las cuentas del adulto mayor y de la enfermera **las crea el teléfono** (`createManagedAccount` local). Con Cognito las debe crear el servidor (AdminCreateUser) | alto | Llevar estos métodos a endpoints de la API (`POST /elders/{id}/access`, `POST …/reset`, `DELETE …`). El cliente nunca usa llaves de administrador | 4 (solo el cliente) |
| Auth | `src/infrastructure/local/auth.ts:167-188`; `src/state/session.ts:83-101` | [L] «Cambiar a la cuenta del adulto mayor» y «volver al administrador» se resuelven en el teléfono con la contraseña local. Con Cognito sería otra sesión completa | medio | V1 con AWS: cada rol inicia su propia sesión. Mantener la entrega del teléfono (handoff con PIN) solo como modo local, o rediseñarla tras decidirlo | 3 |
| Auth | `src/infrastructure/local/auth.ts:89-97`, `domain/auth.ts:4-14` | [L] `AuthUser.email` se muestra en varios lugares. El usuario del adulto mayor será `loginId@elder.buddy.invalid` | medio | Añadir `loginId` a `AuthUser`. Para el rol elder, la interfaz muestra el `loginId`, nunca el correo `.invalid`. El inicio de sesión del adulto mayor pide «usuario», no «correo» | 2 |
| Auth | `src/infrastructure/local/auth.ts:24, 52-58` | [L] El PIN y los códigos de recuperación usan SHA-256 iterado 1 000 veces. Un PIN de 4–6 dígitos se rompe sin conexión en segundos si alguien extrae el almacén | medio | Usar scrypt (ya está `@noble/hashes`, `:14`) también para el PIN. Con Cognito, la recuperación es del servidor | 1 |
| Datos | `src/infrastructure/local/db.ts:148-156`; `src/config/features.ts:21` | [L] **Toda la base local (medicamentos, tomas, ánimo, ubicaciones, mensajes) se guarda en AsyncStorage en texto plano en producción**: `encryptedStorage` es `__DEV__ && …`. El cifrado AES-GCM existe y tiene pruebas (`encrypted-storage.ts`), pero no se probó en un dispositivo | **alto** | Probar `encryptedStorage` en un build `preview` (arranque, migración, tiempo) y encenderlo en producción. Hasta entonces, no publicar | 4 + prueba en dispositivo |
| Datos | `src/infrastructure/local/db.ts:148-156` | [L] zustand `persist` reescribe **la base entera** en cada `setState`, y la base crece sin límite (tomas, historial, ChangeLog con 500 entradas sincronizadas más todas las pendientes, `:114`). Con el cifrado encendido, además se cifra entera en cada escritura | medio | Al pasar a la API: el servidor es la fuente de verdad y el teléfono conserva una ventana (p. ej. 30–90 días). Medir antes de cambiar el motor | 6 |
| Datos | `src/state/session.ts:59` | [L] `syncIfRemote(...).catch(() => undefined)`: si la sincronización falla, nadie se entera | medio | Guardar `lastSyncError` y mostrar «Sin conexión; los cambios se enviarán después» (principio «nunca falla en silencio») | 2 |
| Datos | — (no existe) | [L] No hay cliente HTTP, `fetch`, NetInfo ni manejo de «sin conexión» | alto | Capa única de API (§3) | ver §3 |
| Docs | `.env.example:7` | [L] Remite a `docs/aws/CONTRATO-APP-AWS.md`, que **no existe** | bajo | Crear el contrato de endpoints antes de programar el cliente | 2 |

### 2.2 Seguridad

| Área | Archivo:línea | Qué pasa | Riesgo | Propuesta | Esfuerzo |
|---|---|---|---|---|---|
| Secretos | repo completo | [E] `git grep` de patrones de llaves (`sk_`, `AKIA…`, `service_role`, llaves PEM, RevenueCat): solo aparecen comentarios. Ningún `.env` ni archivo de credenciales entró nunca al historial (`git log --diff-filter=A`). `.gitignore:34-35` ignora `.env*`. Los identificadores de Cognito y de la API **no** están en el código | bajo | Mantenerlo así. Los ids de Cognito y la URL de la API son públicos por diseño, pero van en las variables de entorno de EAS, no en el código | — |
| Secretos | `.env.example`; `src/config/env.ts` | [L] Variables `EXPO_PUBLIC_*` encontradas: BACKEND, API_BASE_URL, AWS_REGION, COGNITO_USER_POOL_ID, COGNITO_CLIENT_ID, LEVEL2_REVIEW, DEV_TOOLS, REVENUECAT_IOS_KEY y REVENUECAT_ANDROID_KEY (públicas), y las viejas AUTH_PROVIDER, DATA_SOURCE, SUPABASE_URL y SUPABASE_ANON_KEY. Ninguna es secreta | bajo | Borrar las 4 viejas junto con Supabase. **El cliente de Cognito no debe tener secreto**: confirmarlo en AWS (`HasSecret=false`), porque yo no pude verlo | 0,5 |
| Logs | `src/**` | [E] `grep console.(log\|warn\|error\|info\|debug)` fuera de las pruebas: **0 resultados** | bajo | Cuando llegue la API, no registrar cuerpos de petición ni tokens. Si se añade un servicio de errores, filtrar los datos de salud antes de enviarlos | — |
| Respaldo | `app.json` (falta `android.allowBackup`) | [E] La configuración resuelta da `android:allowBackup="true"` con reglas que excluyen solo SecureStore. La base de AsyncStorage (sin cifrar, ver 2.1) y las fotos **sí** van al respaldo de Google | **alto** | `"android": { "allowBackup": false }`. Verificar con `expo config --type introspect` | 0,5 |
| Fotos | `src/infrastructure/local/media.ts:12`, `:23` | [L] Las fotos de medicamentos se copian a `Paths.document/buddy-photos` sin cifrar (iOS las respalda en iCloud). `deletePhoto` **no se llama en ningún lugar**: las fotos quedan huérfanas al borrar un medicamento o eliminar la cuenta | medio | Llamar a `deletePhoto` al borrar el medicamento y en `deleteAccount`; borrar la carpeta completa al eliminar la cuenta. En iOS, excluirla del respaldo o moverla a `Paths.cache`, según el valor que tenga la foto | 2 |
| Permisos | `app.json:25-29` y config resuelta | [E] Android resuelve `RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW`, `READ_EXTERNAL_STORAGE` y `WRITE_EXTERNAL_STORAGE`, que **la app no usa** (no graba audio: `microphonePermission: false`), y `ACCESS_FINE_LOCATION` (la ubicación es una función secundaria) | medio | `android.blockedPermissions` con esos 4. Valorar solo `COARSE` mientras la ubicación no sea del núcleo | 1 |
| Permisos iOS | config resuelta (Info.plist) | [E] Hay textos en **inglés, genéricos**: `NSMotionUsageDescription` (expo-sensors, para una pantalla apagada), `NSFaceIDUsageDescription` (expo-secure-store; la app no usa biometría), `NSLocationAlwaysAndWhenInUseUsageDescription` y `NSLocationAlwaysUsageDescription` (aunque `isIosBackgroundLocationEnabled: false`, `app.json:76`) y `NSLocationTemporaryUsageDescriptionDictionary` | medio (Apple 5.1.1 rechaza textos vagos) | Fijar todos en español en `ios.infoPlist`, o quitar el módulo si la función está apagada (expo-sensors) | 1 |
| Deep links | `app.json:9`; config resuelta | [E] Esquema `buddy://` (y `co.buddy.app` en iOS). [L] Las rutas tienen guardias por rol en los layouts (§1.3). `food` y `health/watch` se abren por enlace aunque estén apagadas | bajo | `Redirect` en `food.tsx` y `health/watch.tsx` cuando la bandera está apagada. Cuando haya invitaciones: enlaces universales `https`, no el esquema | 1 |
| Rutas de dev | `src/app/dev/gallery.tsx:34`; `features.ts:22` | [L] La galería y el «plan de prueba» se activan con `EXPO_PUBLIC_DEV_TOOLS=1` también en un build de tienda | bajo | Comprobar en el perfil de EAS `production` que la variable no esté | 0,5 |
| Salud | `src/domain/assistant/engine.ts:434` | [L] El chat es por reglas; la llamada a un LLM es un esqueleto sin conectar. Cumple «nada de conectar APIs de IA» | — | Mantenerlo así en la V1 | — |
| Ayuda | `src/features/elder/screen.tsx:237`; `src/state/care.ts:400-404` | [L] «Pedir ayuda» crea una alerta **en el mismo teléfono**: el hijo no recibe nada en el suyo. Sí hay llamada directa al contacto principal (`screen.tsx:225`, `:303`) y al 123 (`:305`) | **alto** (contradice la promesa) | Con la API: `POST /help` y push de prioridad alta al cuidador. Mientras tanto, el texto no debe decir «avisamos a tu familiar», y la llamada debe quedar como primera opción | 2 (texto) + 6 (API y push) |

### 2.3 Recordatorios y alarmas

| Área | Archivo:línea | Qué pasa | Riesgo | Propuesta | Esfuerzo |
|---|---|---|---|---|---|
| Programación | `src/domain/notifications.ts:51-55`, `:165` | [L] Solo hay **notificaciones locales**. Medicamentos: aviso a la hora T y otro a T+N, por fecha (`DATE`), los próximos 8 días, con un tope de 44. Agua, comidas y chequeo: `DAILY`/`WEEKLY`. Total: como máximo **60** (`MAX_SCHEDULED`), por prioridad. A esos 60 se suman el resumen diario (`notifications.ts:13`) y la notificación de prueba (`:93`): 62 de 64, dentro del límite de iOS | bajo | Bien resuelto. Añadir una prueba que cuente las pendientes reales: plan, resumen y prueba ≤ 64 | 1 |
| Renovación | `src/features/elder/screen.tsx:116-142`; `domain/notifications.ts:123-126` | [L] El plan **solo se recalcula cuando la pantalla del adulto mayor está montada** y cambian sus datos. Si nadie la abre en 8 días, solo queda el aviso «Abre BUDDY». No se recalcula al volver del segundo plano (no hay `AppState` aquí) ni al cambiar de zona horaria | alto | Recalcular también con `AppState` en `active`, en el arranque (`startSession`) y con la tarea en segundo plano o el push del servidor cuando exista la API | 3 |
| Zona horaria | `src/domain/notifications.ts:68-72`, `:119` | [L] Las tomas se programan como **instantes absolutos** (`toISOString`) calculados con la hora local del momento. Si cambia la zona horaria (un viaje) o el reloj, siguen sonando en el instante viejo hasta que se reprograme. Los `DAILY` sí siguen la hora de pared | medio | Recalcular al cambiar la zona (comparar `Intl.DateTimeFormat().resolvedOptions().timeZone` y el desfase horario en cada `active`). Prueba unitaria con un desfase distinto | 2 |
| Reinicio | — | [D] expo-notifications vuelve a programar las notificaciones locales tras reiniciar el teléfono (su manifiesto declara `RECEIVE_BOOT_COMPLETED`). **No lo verifiqué**: no aparece en la introspección porque se fusiona al compilar | medio | Probarlo en un dispositivo: programar a +10 min, reiniciar y anotar | 1 (prueba) |
| Exactitud | `src/infrastructure/notifications.ts:52-60` | [L] Sin alarmas exactas: no se declara `SCHEDULE_EXACT_ALARM`/`USE_EXACT_ALARM`. [D] Con Doze o el ahorro de batería de algunos fabricantes (Xiaomi, Samsung, Huawei), los avisos pueden llegar tarde o no llegar | alto | Medir primero en gama baja. Si hay retraso, evaluar `USE_EXACT_ALARM` (Play exige justificarlo: recordatorio de medicamento) y una guía en la app para excluir BUDDY de la optimización de batería | 4 + pruebas |
| Canales | `src/infrastructure/notifications.ts:12`, `:37` | [L] Hay **un solo canal** («Recordatorios de BUDDY», importancia HIGH) para medicamentos, agua, comidas y el resumen. Si el usuario silencia el canal por el agua, también silencia los medicamentos | medio | Separar en tres: `medicamentos` (HIGH, con sonido y vibración), `rutina` (DEFAULT) y `resumen` (LOW). No se puede cambiar la importancia de un canal ya creado: hay que usar identificadores nuevos | 2 |
| Reemplazo | `src/infrastructure/notifications.ts:78-85` | [L] Primero cancela todas y luego programa una por una. Si la app se cierra a la mitad, quedan **menos avisos de los planeados** hasta el siguiente cálculo (el reintento sí reconstruye, `:80`) | medio | Cancelar solo las claves que salen del plan y programar solo las nuevas (diferencia por `key`) | 2 |
| Confirmación | — (no existe) | [L] No hay `setNotificationCategoryAsync` ni `addNotificationResponseReceivedListener`: el adulto mayor **tiene que abrir la app y buscar** la toma; tocar la notificación no lleva a esa toma | alto | Categoría con «Ya la tomé» y «Recordar en 10 min», más un oyente que llame a `doseActions` con la clave `med-{id}-{fecha}-{hora}`. Al tocar la notificación, abrir directamente la pantalla del adulto mayor con esa toma | 5 |
| Confirmación | `src/state/care.ts` (`answerDose`, `writeDose`) | [L] Al confirmar se guarda el historial (quién, rol, antes y después), se descuenta el inventario y se cancelan los avisos pendientes de esa toma (`cancelNotices`). Bien diseñado | bajo | Con la API: enviar la confirmación con `Idempotency-Key` = id del evento | ver §3 |
| Silencios | `src/features/elder/screen.tsx:141`; `notifications.ts:132`; `session.ts:58` | [L] `.catch(() => undefined)` al programar, cancelar y limpiar. `recordCancellationFailure` cubre solo la cancelación de tomas | medio | Registrar el fallo en el estado del adulto mayor («No pude programar tus avisos») y mostrárselo al cuidador | 2 |

### 2.4 Push y ubicación

| Área | Archivo:línea | Qué pasa | Riesgo | Propuesta | Esfuerzo |
|---|---|---|---|---|---|
| Push | — (no existe) | [L] No hay `getExpoPushTokenAsync` ni `getDevicePushTokenAsync`: no se registra ningún token | **alto** (sin push, el hijo no se entera) | Tras iniciar sesión y conceder el permiso: obtener el token con el `projectId` de `app.json` (`extra.eas.projectId`), `PUT /devices/{installationId}` con `{ token, platform, role }`, renovarlo al cambiar y borrarlo en `signOut`. [D] El push remoto no funciona en Expo Go: necesita development build | 5 |
| Push | `src/app/elder/permissions.tsx:55-68`; `elder/index.tsx:55` | [L] El permiso de notificaciones se pide en contexto («Activar avisos»), no al abrir la app. Bien | bajo | Pedirle el permiso también al cuidador, que recibirá el push | 1 |
| Ubicación | `src/infrastructure/location.ts:10-19`; `app.json:73-80` | [L] Solo en primer plano. El permiso se pide después de que el adulto mayor acepta compartir. Segundo plano desactivado en iOS y Android. Al revocar se borran las ubicaciones (`state/location.ts:40-47`) y se guardan como máximo 20 (`domain/location.ts:10`). Bien | bajo | Mantener el segundo plano apagado en la V1: evita la revisión estricta de Apple y la declaración de Play | — |
| Ubicación | config resuelta (Info.plist) | [E] Aparecen las claves «Always» con texto en inglés aunque el segundo plano esté apagado (ver 2.2) | medio | Fijar los textos o confirmar que el plugin no las añada | (incluido en 2.2) |
| Mapa | `src/components/location-map.tsx:6-7`; `app.json` | [L] `react-native-maps` en Android necesita una llave de Google Maps (`android.config.googleMaps.apiKey`), que no está. [D] Sin ella, el mapa sale en blanco o la app se cierra | medio | Llave restringida al paquete y al SHA-1, o en la V1 mostrar «Abrir en Mapas» sin mapa incrustado | 2 |

### 2.5 Accesibilidad para el adulto mayor

| Área | Archivo:línea | Qué pasa | Riesgo | Propuesta | Esfuerzo |
|---|---|---|---|---|---|
| Letra del sistema | `src/components/app-text.tsx:24-35`; `theme/provider.tsx:83` | [L] Todo el texto pasa por `AppText`, que respeta la letra del sistema (`allowFontScaling`) y la suma con la escala elegida en la app, con un tope de ×2. Por encima del 200 % de iOS (tamaños de accesibilidad hasta ~310 %) se corta en ×2 | bajo | Aceptable. Revisar en un dispositivo la pantalla del adulto mayor con la letra máxima | 2 (prueba) |
| Tamaños fijos | `src/features/boot/boot-screen.tsx:196-203`; `src/app/(auth)/index.tsx:165` | [L] Hay `fontSize` literales en la portada y en el título de entrada, fuera de `AppText` (`maxFontSizeMultiplier` 1,4–1,6) | bajo | Pasarlos a `AppText` con su tope | 1 |
| Áreas táctiles | `src/theme/index.ts:503`; `src/components/button.tsx:80-82` | [L] Mínimos: 48; adulto mayor 72; compacto 40 + `hitSlop` vertical 4 = 48. Los «chips» pequeños que encontré (`routine.tsx:189`, `medication/[id].tsx:182`, `summary.tsx:148`, `elder/screen.tsx:255`, `:280`) son `View` informativas, no tocables. El chip de rol de `sign-in.tsx:72-77` mide 36 + `hitSlop` 6 = 48 | bajo | Cumple 44 pt / 48 dp por diseño. No lo medí en pantalla | — |
| Lector de pantalla | `src/**` | [E] 114 `accessibilityLabel` y 101 `accessibilityRole` frente a 344 `onPress`/`Pressable`. No verifiqué cuántos usan `Button` (que ya lleva el rol) | medio | Recorrido con TalkBack y VoiceOver: alta de medicamento, pantalla del adulto mayor, confirmar toma, pedir ayuda | 4 (prueba) + arreglos |
| Contraste | `src/theme/__tests__/contrast.test.ts` | [L] El contraste se prueba de forma automática. Hay tema de alto contraste y modo oscuro (`app.json:10` `automatic`) | bajo | — | — |
| Carga cognitiva | `src/features/elder/screen.tsx` (592 líneas) | [L] En una sola pantalla conviven la tarea actual, lo de «más tarde», citas, agua, ubicación, llamar, pedir ayuda y el 123 | medio | Una tarea a la vez, con «Llamar» y «Pedir ayuda» fijos abajo. Validarlo con 3–5 adultos mayores antes de rediseñar | 8 |

### 2.6 Calidad de código

| Área | Archivo:línea | Qué pasa | Riesgo | Propuesta | Esfuerzo |
|---|---|---|---|---|---|
| Tipos | `tsconfig.json` | [E] `strict: true`. `tsc` y `lint` limpios. **0** usos de `any`, **0** `@ts-ignore`, 6 `as never` (dentro de `db.ts`/`sync.ts` para tipos genéricos) y 4 `eslint-disable` | bajo | — | — |
| Tamaño | `src/features/onboarding/hero.tsx` (1 045), `features/elder/screen.tsx` (592), `settings/[section].tsx` (545), `components/forms.tsx` (544), `features/setup/steps.tsx` (534), `buddy.tsx` (499) | [E] Componentes y pantallas gigantes | medio | Dividir solo lo que se vaya a tocar (p. ej. `settings/[section]` por sección cuando cambie la cuenta a Cognito). No refactorizar por refactorizar | según se toque |
| Capas | `src/domain/entitlements.ts:40` | [L] El dominio importa `react-native-purchases` (infraestructura) | bajo | Mover el proveedor de RevenueCat a `infrastructure/` | 1 |
| Dependencias | `package.json` | [E] Sin ningún import en `src/`: `@expo/ui`, `react-native-url-polyfill`, `expo-device`, `expo-symbols`, `expo-linking`, `expo-web-browser` (con plugin en `app.json:90`). `react-native-purchases` (módulo nativo; pagos pospuestos) solo se carga con `import()` dinámico en `entitlements.ts:40`. [L] `expo-linking` y quizá `expo-symbols` son dependencias de pares de expo-router: **confirmarlo antes de quitarlas** | medio (peso del binario y del permiso BILLING) | Quitar las que no sean pares, una por commit, con `expo-doctor` y `tsc` después de cada una | 2 |
| Errores | ver 2.3 «Silencios» y `session.ts:59` | [L] Hay varios `.catch(() => undefined)` en caminos que importan | medio | Ver 2.3 | (incluido) |
| Estados | `src/components/states.tsx` | [L] Existen `EmptyState`, `ErrorState` y `Skeleton`. No hay estado «sin conexión» porque no hay red | medio | Llega con la capa de API: `useApiStatus` con NetInfo o el error `network` del cliente | 2 |
| Textos | `src/i18n/es-CO.ts`; p. ej. `account-switch.tsx:21-32`, `forgot-password.tsx:107`, `sign-up.tsx:83`, `local/auth.ts:183`, `session.ts:85-109` | [E] Casi todo está en `es-CO.ts`, pero quedan **~56 `label=`/`title=` literales** en pantallas y mensajes de error en `state`/`infrastructure` | bajo | Pasarlos a `strings` cuando se toque cada archivo. Sin prisa: la app es solo es-CO | 3 |
| Textos | `app.json:6`, `:39`; `src/i18n/es-CO.ts:1317` | [L] La descripción dice «Versión de demostración con datos de ejemplo». La política promete «Puedes exportar … tus datos» y **no existe la exportación** | alto (tiendas y confianza) | Descripción real. Exportación simple (JSON o texto con `Share`) o quitar la frase | 1 + 4 |

### 2.7 Rendimiento

| Área | Archivo:línea | Qué pasa | Riesgo | Propuesta | Esfuerzo |
|---|---|---|---|---|---|
| Listas | `src/app/(caregiver)/medication/[id].tsx:174-182`; `alerts.tsx:65`, `:81` | [L] Solo el chat usa `FlatList` (`buddy.tsx:200`). El historial de tomas y las alertas se dibujan con `.map` dentro de un `ScrollView` y **crecen sin límite** | medio | Paginar el historial (últimos 14 días y «ver más») o `FlatList`. No agregar FlashList | 2 |
| Persistencia | `src/infrastructure/local/db.ts:148-156` | [L] Ver 2.1: cada escritura serializa la base completa | medio | Ver 2.1 | — |
| Reloj | `src/hooks/use-now.ts:4-9`; `elder/screen.tsx:104-111` | [L] La pantalla del adulto mayor se vuelve a dibujar cada 30 s y vuelve a calcular las tomas del día (`doseActions.sync`) | bajo | Aceptable. Pausarlo con la app en segundo plano | 1 |
| Bundle | `src/data/cum-index.json` (1,37 MB) | [L] Índice del INVIMA que se carga con `require` perezoso (`infrastructure/knowledge.ts:32`), pero entra en el bundle | medio | Medir el bundle con `npx expo export --platform android --output-dir <temporal>` (no lo ejecuté: escribe archivos). Valorar comprimirlo o servirlo desde la API | 1 medir + 4 |
| Imágenes | `assets/` (2,8 MB) | [E] 8 PNG de 230–330 KB (splash, ícono y robot; `logo-glow.png` y `splash-icon.png` parecen sin uso, no lo verifiqué) | bajo | Optimizar los PNG (sin cambiar de formato) y borrar los que no se usen | 1 |
| Cripto | `src/infrastructure/local/auth.ts:26` | [L] scrypt N=2^14 en JS: 16 MiB por intento. No medí el tiempo en gama baja | bajo (desaparece con Cognito) | — | — |

### 2.8 Pruebas

| Área | Archivo:línea | Qué pasa | Riesgo | Propuesta | Esfuerzo |
|---|---|---|---|---|---|
| Estado | `package.json` (jest) | [E] 55 suites y 980 pruebas, con cobertura de ramas del 64,7 %. **6 suites de integración se caen por tiempo en paralelo** en esta máquina; en serie pasan | medio | `maxWorkers: '50%'`, o `testTimeout` mayor solo para `src/__tests__/integration` y `v2x`. Medir qué hace lento el `beforeEach` (probablemente scrypt y el render completo del router) | 2 |
| Cobertura baja | — | [E] `infrastructure/local/media.ts` 0 %, `state/demo.ts` 4 %, `features/plans/plan-settings.tsx` 9 %, `features/setup/steps.tsx` 12 %, `features/elder/screen.tsx` 57 %, `state/session.ts` 71 %, `infrastructure/notifications.ts` 80 % | medio | Prioridad: `notifications.ts` (reemplazo parcial, canales, respuesta a la notificación), `session.ts` (cambios de cuenta) y `elder/screen.tsx` (plan aplicado) | 6 |
| Sin prueba | — | [L] No hay E2E (no existe `.maestro/`). No se prueba: el reinicio del teléfono, el cambio de zona horaria con avisos ya programados, el texto al 200 % en el dispositivo, TalkBack/VoiceOver, el flujo Cognito (no existe) ni la API (no existe) | alto | 4 flujos Maestro: registro, alta de medicamento, confirmar toma y «sin permiso de avisos». Pruebas del cliente de API con `fetch` simulado | 8 |
| Guía | `.claude/skills/buddy-testing` | [L] La skill menciona versiones viejas (Jest 29, RNTL 13, SDK 57) | bajo | Actualizarla | 0,5 |

### 2.9 iOS

| Área | Archivo:línea | Qué pasa | Riesgo | Propuesta | Esfuerzo |
|---|---|---|---|---|---|
| Info.plist | `app.json:13-16` (no hay `ios.infoPlist`) | [E] Ver 2.2: textos en inglés de Motion, FaceID y Location Always | medio | `ios.infoPlist` en español o quitar los módulos | (2.2) |
| Cifrado | `app.json` | [L] Falta `ITSAppUsesNonExemptEncryption` | bajo | `"ios": { "config": { "usesNonExemptEncryption": false } }` (solo TLS y cifrado estándar del sistema; confirmarlo con quien responda la declaración de exportación) | 0,5 |
| Privacy manifest | `app.json` | [L] No hay `ios.privacyManifests`. [D] Los módulos de Expo traen el suyo, pero la app debe declarar los datos que recoge (salud, ubicación, identificadores) en App Store Connect | medio | Completar la «etiqueta de privacidad» de App Store Connect. Agregar `privacyManifests` solo si una dependencia lo exige | 2 |
| Áreas seguras | `src/components/screen-container.tsx`, `bottom-tab-bar.tsx`, `feedback.tsx` | [L] Usan `useSafeAreaInsets`/`SafeAreaView` | bajo | Revisar en un iPhone con isla dinámica | 1 (prueba) |
| Teclado | `buddy.tsx`, `auth-shell.tsx`, `screen-container.tsx` (prop `keyboard`) | [L] Hay `KeyboardAvoidingView` en el chat, las pantallas de acceso y los formularios | bajo | Probar el alta de medicamento con un iPhone SE | 1 (prueba) |
| Modo oscuro | `app.json:10`; `theme/provider.tsx` | [L] `automatic` con temas claro, oscuro y alto contraste | bajo | — | — |
| Dev build | `package.json` | [L] Exigen development build: `expo-dev-client` (no está instalado, ver §0), `react-native-purchases`, el push remoto y, si se adopta, `@aws-amplify/react-native` (§3). [D] `react-native-maps` y `expo-camera` vienen en Expo Go | medio | Trabajar con `eas build --profile development` desde ya | — |
| Apple: privacidad | `src/app/legal/[doc].tsx:14`; `es-CO.ts:1311-1320` | [L] La política está solo dentro de la app; **no hay URL pública** (App Store Connect la pide) | alto | Publicar una URL, enlazarla en la app y en las fichas | 3 |
| Apple: borrar cuenta | `src/app/(caregiver)/settings/[section].tsx:139-147` | [L] Existe «Eliminar cuenta» dentro de la app (local). Con Cognito tiene que borrar en el servidor: usuario, datos y accesos vinculados | alto | `DELETE /me` en la API, que borra el usuario del pool, sus datos y los accesos del adulto mayor y la enfermera. El cliente solo llama y luego limpia lo local | 2 (cliente) |
| Apple: IA | `domain/assistant/engine.ts` | [L] No hay IA conectada. [D] Si en el futuro se envían datos a un proveedor de IA, Apple exige un aviso y consentimiento explícito | — | No aplica en la V1 | — |
| Apple: salud | — | [L] No se usa HealthKit (bien: evita requisitos extra). Los datos de medicación y ánimo cuentan como «datos de salud» en la etiqueta de privacidad | medio | Declararlos en App Store Connect («Salud y forma física», vinculados al usuario, sin seguimiento) | 1 |

### 2.10 Android

| Área | Archivo:línea | Qué pasa | Riesgo | Propuesta | Esfuerzo |
|---|---|---|---|---|---|
| Manifest | `app.json:25-29`; config resuelta | [E] INTERNET, SYSTEM_ALERT_WINDOW, VIBRATE, READ/WRITE_EXTERNAL_STORAGE, CAMERA, ACCESS_COARSE/FINE_LOCATION, RECORD_AUDIO. Sobran 4 (ver 2.2). Los permisos que añaden las librerías al compilar (POST_NOTIFICATIONS, RECEIVE_BOOT_COMPLETED y BILLING de RevenueCat) **no se ven en la introspección** | medio | `blockedPermissions` y, tras el primer build `preview`, revisar el APK con `aapt dump permissions` | 1 |
| Respaldo | ver 2.2 | [E] `allowBackup=true` | alto | `allowBackup: false` | (2.2) |
| Canales | ver 2.3 | [L] Un solo canal | medio | Tres canales | (2.3) |
| SDK mínimo | `app.json` (no hay `expo-build-properties`) | [L] No se fija `minSdkVersion`/`targetSdkVersion`: se usan los de Expo SDK 58. **No verifiqué** sus valores | bajo | Leerlos del primer build y anotarlos en la ficha (los adultos mayores suelen tener Android viejos) | 0,5 |
| Batería | — | [D] Doze, App Standby y los «optimizadores» de cada fabricante pueden retrasar o matar los avisos locales. No hay ninguna guía en la app ni `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` (Play lo restringe) | alto | Pantalla de ayuda por marca («Ajustes → Batería → BUDDY → Sin restricciones»), que se muestre si un aviso de prueba llega tarde. Medir antes con dispositivos reales | 4 |
| Gesto atrás | `app.json:31` | [L] `predictiveBackGestureEnabled: false` | bajo | Revisarlo cuando Android 16 lo exija | — |

---

## 3. Propuesta: capa única de autenticación (Cognito) y de cliente de API

**Restricción.** Cumple las reglas: nada clínico, nada de IA y ninguna dependencia sin decidir. Propongo el diseño; **no lo implementé**.

### 3.1 Autenticación con Cognito: qué cambia

Según lo que me indicaste, el cliente permite SRP y `USER_AUTH`, no `USER_PASSWORD_AUTH`. **No pude comprobarlo en AWS** (§0).

| Tema | Hoy | Con Cognito |
|---|---|---|
| Inicio de sesión | `signIn` local con scrypt (`local/auth.ts:219-227`) | `InitiateAuth` con `USER_SRP_AUTH` (o `USER_AUTH` + `PREFERRED_CHALLENGE=PASSWORD_SRP`). Respuesta: tokens, o el reto `NEW_PASSWORD_REQUIRED` |
| Primer acceso del adulto mayor | No existe | Reto `NEW_PASSWORD_REQUIRED` → pantalla «Crea tu contraseña» con letra grande, un solo campo y el requisito escrito → `RespondToAuthChallenge` con `NEW_PASSWORD` y la `Session` (dura poco: si vence, volver a iniciar sesión) |
| Usuario del adulto mayor | Correo | El adulto mayor escribe su `loginId` y la app arma `loginId@elder.buddy.invalid`. Nunca se le muestra el sufijo |
| Rol | `role` dentro del registro local | Lo dicen los *claims* del token que escribe el servidor (grupo, atributo `custom:` o la respuesta de `GET /me`). **Nunca** un dato que el cliente pueda editar (es la misma regla que `toUser` de Supabase, `supabase/auth.ts:19-37`) |
| Renovación | No aplica | `InitiateAuth` con `REFRESH_TOKEN_AUTH`: 5 min antes de que venza el access token, o al recibir un 401; **una sola renovación a la vez** (promesa compartida). Si la rotación del refresh token está activa, guardar el nuevo |
| Tokens | `buddy.session` en SecureStore (`local/auth.ts:30`, `:130`) | SecureStore, **una clave por token** (`buddy.auth.access`, `buddy.auth.refresh`, `buddy.auth.id`). Nunca AsyncStorage. Al cerrar sesión, `RevokeToken`/`GlobalSignOut` y borrar las claves |
| Crear o revocar el acceso del adulto mayor o la enfermera | En el teléfono | En la API (el servidor con AdminCreateUser); el cliente solo llama |
| Recuperar la contraseña | Código local | `ForgotPassword`/`ConfirmForgotPassword` para el cuidador. El adulto mayor no tiene correo: su cuidador restablece el acceso desde la API |
| Eliminar la cuenta | Local | `DELETE /me` en la API y después `purgeAccountData` local |

**Cómo implementar SRP (decisión tuya).**

| Opción | Pros | Contras | Datos verificados |
|---|---|---|---|
| **A. Amplify Auth v6** (`aws-amplify` + `@aws-amplify/react-native` y sus pares de RN) | Oficial y mantenido. SRP, `NEW_PASSWORD_REQUIRED` (`confirmSignIn`) y renovación resueltos | Más peso. **Por defecto guarda los tokens en AsyncStorage**: hay que cambiarlo a SecureStore con `cognitoUserPoolsTokenProvider.setKeyValueStorage` (verificarlo en docs.amplify.aws antes de instalar). Módulo nativo: requiere development build | [E] `npm view`: `aws-amplify` 6.22.2, Apache-2.0, 258 KB desempaquetado (sin sus dependencias); `@aws-amplify/react-native` 1.3.3, Apache-2.0, 419 KB. No medí el impacto real en el bundle |
| B. `amazon-cognito-identity-js` | Hace solo SRP y retos | En modo de mantenimiento dentro de Amplify; 1,39 MB desempaquetado | [E] 6.3.22, Apache-2.0, 1 394 773 bytes. No verifiqué si necesita polyfills en Hermes |
| C. `USER_AUTH` con `PREFERRED_CHALLENGE=PASSWORD` y `fetch` directo a `cognito-idp` | **Cero dependencias**, poco código | La contraseña viaja (por TLS) igual que en `USER_PASSWORD_AUTH`, que se excluyó a propósito. [D] La documentación dice que `PASSWORD` está en todos los planes, pero la referencia de la CLI dice que `USER_AUTH` exige el plan Essentials: **confirmar el plan del pool** | Documentación de AWS consultada; no se probó contra el pool |
| D. SRP propio con `@noble/hashes` (ya instalado) + BigInt | Sin dependencias nuevas | Criptografía hecha a mano: **no lo recomiendo** | — |

**Recomendación:** A, con almacenamiento en SecureStore y solo la categoría Auth. Si quieres cero dependencias y aceptas que la contraseña viaje por TLS, C. Lo decides tú antes de la etapa 10.

### 3.2 Cliente de API único: `src/infrastructure/api/client.ts` (sin dependencias nuevas)

```ts
// Tipos (resumen; no es código final)
export type ApiErrorCode =
  | 'not_configured' | 'network' | 'timeout' | 'unauthorized' | 'forbidden'
  | 'not_found' | 'conflict' | 'validation' | 'rate_limited' | 'server' | 'bad_response';
export class ApiError extends Error { code: ApiErrorCode; status?: number; retryAfterMs?: number; requestId?: string }

export interface TokenSource {              // lo implementa la capa de auth (Cognito)
  accessToken(): Promise<string | null>;    // renueva si falta poco para que venza
  refresh(): Promise<boolean>;              // una sola renovación a la vez
  onUnauthorized(): void;                   // cierra la sesión local
}

export function createApiClient(cfg: AwsConfig, tokens: TokenSource) {
  return {
    get:  <T>(path: string, parse: (x: unknown) => T, opts?: Opts) => …,
    post: <T>(path: string, body: unknown, parse: (x: unknown) => T, opts?: Opts & { idempotencyKey: string }) => …,
    put, del,
  };
}
```

Reglas:
1. **Configuración:** sale de `BACKEND_CONFIG.aws` (`env.ts:67`). Si es `null`, cada llamada lanza `not_configured`. Nunca se cae en silencio a local.
2. **Tiempo límite:** 15 s con `AbortController`, que da `timeout`.
3. **Autorización:** `Authorization: Bearer <access token>` (el *JWT authorizer* de API Gateway valida emisor y audiencia). Ante un 401 se renueva una vez y se reintenta una vez. Si vuelve a fallar, `onUnauthorized()` y error `unauthorized`.
4. **Reintentos:** solo en `network`, `timeout`, 5xx y 429. Como máximo 3, con espera exponencial y jitter (0,5 s, 1 s, 2 s) y respetando `Retry-After`. Solo en GET, PUT y DELETE, y en POST **solo con `Idempotency-Key`** (confirmar una toma y pedir ayuda usan como clave el id del evento generado en el teléfono). El servidor debe deduplicar por esa clave: hay que acordarlo en el contrato.
5. **Respuesta:** cada llamada recibe un `parse` (type guard escrito a mano, sin zod). Un JSON inesperado da `bad_response`, nunca un `as T`.
6. **Sin conexión:** las escrituras críticas del adulto mayor (confirmar toma, pedir ayuda) quedan en la cola del ChangeLog que ya existe (`db.ts:100-111`) y se envían al recuperar la red. La interfaz dice «Guardado en el teléfono; se enviará al volver la conexión».
7. **Privacidad:** no registra cuerpos ni encabezados. Los errores llevan `requestId` (`x-amzn-requestid`) para soporte, sin datos de salud.
8. **Pruebas:** `fetch` simulado. Casos: 200, 401 que se renueva, 401 que no se renueva, 429 con `Retry-After`, 503 con 3 intentos, *timeout*, JSON inválido, POST sin clave que no reintenta, dos 401 simultáneos que provocan **una** sola renovación.

---

## 4. Los 10 cambios más importantes, en orden

1. **Cifrar la base local en producción y apagar el respaldo de Android.** Hoy los datos de salud quedan en texto plano y van al respaldo de Google (`features.ts:21`, `db.ts:153`, `allowBackup=true`).
2. **Decidir la librería de SRP y conectar Cognito detrás de `BACKEND_CONFIG`**, con `NEW_PASSWORD_REQUIRED`, renovación y tokens en SecureStore (`env.ts:67`, `domain/auth.ts:53-84`).
3. **Cliente de API único** con tipos, tiempo límite, reintentos idempotentes y renovación ante 401 (§3.2).
4. **Que «Pedir ayuda» y las tomas sin confirmar lleguen al hijo**: API más push (`care.ts:400-404`; no se registra ningún token).
5. **Recalcular los recordatorios al abrir la app, al volver del segundo plano y al cambiar de zona horaria**, y añadir las acciones «Ya la tomé / Recordar» en la notificación (`elder/screen.tsx:116-142`, `domain/notifications.ts:119`).
6. **Permisos limpios**: bloquear RECORD_AUDIO, SYSTEM_ALERT_WINDOW y almacenamiento; textos de Info.plist en español; quitar Motion y FaceID si no se usan.
7. **Quitar Supabase y las dependencias sin uso**, y reinstalar `expo-dev-client` para que `expo install --check` funcione.
8. **Canales de Android separados** y una guía de batería medida en dispositivos de gama baja.
9. **Tiendas**: descripción real (`app.json:6`, `:39`), política en una URL pública, exportación de datos o quitar esa promesa (`es-CO.ts:1317`), borrado de cuenta en el servidor.
10. **Pruebas estables y E2E**: arreglar los 6 *timeouts*, subir la cobertura de `notifications.ts`/`session.ts` y escribir 4 flujos Maestro.

---

## 5. Plan en etapas de commits pequeños

Cada etapa sale de su propia rama, desde `feature/quitar-supabase-preparar-aws`, y termina con `npx tsc --noEmit`, `npx expo lint`, `npx jest` y `npx expo-doctor` en verde. **No empiezo ninguna hasta que apruebes el plan.**

| # | Commit | Qué cambia | Cómo se prueba |
|---|---|---|---|
| 0 | — (necesita tu permiso) | `npm install` para restaurar `expo-dev-client` | `npx expo install --check` sin errores |
| 1 | `test: estabilizar las suites de integración` | `maxWorkers` o `testTimeout` solo para `src/__tests__/integration` y `v2x` | `npx jest` dos veces seguidas sin fallos por tiempo |
| 2 | `chore(android): sin respaldo y sin permisos que no se usan` | `app.json`: `allowBackup: false` y `blockedPermissions` (RECORD_AUDIO, SYSTEM_ALERT_WINDOW, READ/WRITE_EXTERNAL_STORAGE) | `npx expo config --type introspect`: ya no aparecen; `allowBackup="false"` |
| 3 | `chore(ios): textos de permisos en español y declaración de cifrado` | `ios.infoPlist` (Motion, FaceID, Location Always) o quitar `expo-sensors` si se confirma; `usesNonExemptEncryption: false` | Introspección: todas las `*UsageDescription` en español |
| 4 | `chore: quitar Supabase` | Borrar `src/infrastructure/supabase/`, `syncIfRemote`, las pruebas Supabase y las 4 variables viejas; `AuthService.kind` pasa a `'local' \| 'cognito'`; `getAuthService` usa `BACKEND_CONFIG` | `git grep -i supabase -- src` solo da comentarios actualizados o nada; las pruebas siguen verdes |
| 5 | `chore(deps): quitar dependencias sin uso` | `npm uninstall` de `@supabase/supabase-js`, `react-native-url-polyfill`, `expo-sqlite` (y su plugin), y de las que confirmes (`@expo/ui`, `expo-device`, `react-native-purchases`…), **una por commit** | `expo-doctor`, `expo install --check`, `tsc` y `jest` después de cada una |
| 6 | `feat(seguridad): base local cifrada en producción` | `features.ts:21`: `encryptedStorage` encendido fuera de Jest; mostrar `health()` (`key_lost`/`tampered`) al usuario | Pruebas existentes de `encrypted-storage` + build `preview`: crear datos, cerrar, abrir, medir el arranque y reinstalar |
| 7 | `feat(api): cliente HTTP único` | `src/infrastructure/api/client.ts` + `errors.ts` + pruebas (§3.2). Todavía sin uso en pantallas | 9 casos con `fetch` simulado |
| 8 | `feat(auth): tokens en SecureStore` | `src/infrastructure/auth/token-store.ts` (una clave por token, borrado completo al cerrar sesión) | Pruebas unitarias con SecureStore simulado |
| 9 | `feat(auth): contrato con retos` | `domain/auth.ts`: `signIn` devuelve `signedIn \| newPasswordRequired`; `completeNewPassword`; el proveedor local se adapta (nunca pide reto) | Pruebas de `session.ts` y del proveedor local siguen verdes |
| 10 | `feat(auth): proveedor Cognito` | `createCognitoAuthProvider` con la librería que elijas (§3.1): SRP, reto, renovación con una sola promesa y cierre de sesión | Pruebas con la librería simulada + prueba manual en el pool de desarrollo con usuarios `[PRUEBA]` |
| 11 | `feat(auth-ui): acceso del adulto mayor con usuario y nueva contraseña` | `sign-in` con el campo «usuario» para el rol elder; pantalla «Crea tu contraseña» con letra grande | RNTL: reto → nueva contraseña → pantalla del adulto mayor; TalkBack manual |
| 12 | `feat(cuentas): accesos del adulto mayor y la enfermera por la API` | `session.ts:132-143` llama a la API; sin crear usuarios en el teléfono | Pruebas con el cliente simulado; prueba manual en el pool de desarrollo |
| 13 | `feat(avisos): recalcular al volver y al cambiar de zona` | `AppState` en `active` + comparación de la zona horaria → `applyPlan` | Unitaria con un desfase distinto; manual: cambiar la zona del teléfono |
| 14 | `feat(avisos): canales separados y acciones en la notificación` | 3 canales nuevos; categoría «Ya la tomé / Recordar en 10 min»; oyente de respuesta → `doseActions` | Unitarias del mapeo de clave a toma; prueba en el dispositivo con la app cerrada |
| 15 | `feat(push): registrar el token del dispositivo` | Token Expo → `PUT /devices/{id}`; borrarlo al cerrar sesión | Unitaria con el cliente simulado; prueba en un dev build |
| 16 | `feat(ayuda): pedir ayuda y confirmar tomas por la API` | `POST /help` y `POST /doses/{id}/confirm` con `Idempotency-Key`; cola sin conexión con el ChangeLog | Pruebas sin red y de reintento; manual con dos teléfonos |
| 17 | `fix(fotos): borrar fotos con el medicamento y con la cuenta` | Llamar a `deletePhoto` y borrar la carpeta completa en `deleteAccount` | Unitaria con `expo-file-system` simulado |
| 18 | `fix: no fallar en silencio` | Reemplazar los `.catch(() => undefined)` de §2.3 por un estado visible | Pruebas de cada mensaje |
| 19 | `docs(tiendas): textos reales y política pública` | `app.json:6`, `:39`; enlace a la URL de la política; exportación o quitar la frase | Revisión de textos; enlace abre la URL |
| 20 | `test(e2e): 4 flujos Maestro` | `.maestro/` | Ejecutarlos en un build `preview` |

Las etapas 10, 12, 15 y 16 dependen de que el backend exponga los endpoints y de que se escriba `docs/aws/CONTRATO-APP-AWS.md` (hoy no existe).

---

## 6. Lo que NO pude verificar y por qué

| Qué | Por qué | Cómo verificarlo |
|---|---|---|
| Configuración real de Cognito (flujos permitidos, cliente sin secreto, duración de los tokens, rotación del refresh, plan Lite o Essentials) | Con las credenciales de AWS de esta sesión, el pool `us-east-2_seBmtRR9M` y el cliente `34s7klo8s44oh61ji5s5kudbe` dan `ResourceNotFoundException`, y la API `qyvc1vzhmi` no aparece: probablemente es otra cuenta | `aws cognito-idp describe-user-pool-client` con el perfil de la cuenta correcta |
| Que la API responda y qué endpoints tiene | No llamé a la API: no hay contrato y no tengo tokens | Escribir el contrato y probar con un usuario `[PRUEBA]` |
| Que la app funcione en un teléfono | No ejecuté ningún build | Build `preview` en Android de gama baja y en un iPhone |
| Avisos tras reiniciar, con Doze o con el ahorro de batería | Requiere un dispositivo físico | Programar a +10 min, reiniciar o apagar la pantalla y anotar el retraso |
| Permisos finales del APK (POST_NOTIFICATIONS, RECEIVE_BOOT_COMPLETED, BILLING) | La introspección no incluye los manifiestos de las librerías | `aapt dump permissions` sobre el APK de `preview` |
| `minSdkVersion`/`targetSdkVersion` y la versión mínima de iOS | No hay `expo-build-properties`; no consulté los valores por defecto de SDK 58 | Leerlos del build |
| Tamaño del bundle | `expo export` escribe archivos; lo evité | `npx expo export --platform android --output-dir <carpeta temporal>` |
| Mapa en Android sin llave | Requiere un build | Abrir la pestaña Ubicación en `preview` |
| Cifrado AES y su impacto en el arranque | Solo hay pruebas unitarias | Build `preview` con la bandera encendida |
| TalkBack, VoiceOver y texto al 200 % | Requiere un dispositivo | Recorrido manual de los 4 flujos críticos |
| Que `expo-linking` y `expo-symbols` sean pares obligatorios de expo-router | No revisé `node_modules/expo-router/package.json` | `npm ls expo-linking expo-symbols` antes de quitarlas |
| Tamaño real de los tokens frente al límite de SecureStore | No tengo tokens del pool | Medirlo al primer inicio de sesión de prueba |
| Lectura completa de todas las pantallas | Leí las de autenticación, el adulto mayor, notificaciones, sesión, base y ubicación completas; el resto, por partes | — |
