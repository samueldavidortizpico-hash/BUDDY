# Parcial 03 — Seguridad y preparación para App Store / Google Play (áreas 7 y 11)

## 7. Seguridad

| Tema | Hallazgo | Evidencia |
|---|---|---|
| Datos de salud en reposo | **Medicamentos, tomas, chequeos, alertas, ubicaciones y chat se guardan en AsyncStorage SIN cifrar en producción.** El cifrado AES existe pero solo se activa con `__DEV__`. | `src/config/features.ts:22` (`encryptedStorage: __DEV__ && …`), `src/infrastructure/local/db.ts:153` |
| Copia de seguridad de Android | `app.json` no define `android.allowBackup`; si el valor por defecto es `true`, el JSON de salud sin cifrar viajaría a la copia de Google. | `app.json:17-31`. NO VERIFICADO en el AndroidManifest generado |
| Contraseñas locales | scrypt con sal propia, comparación en tiempo constante, bloqueo creciente (5 intentos, 30 s a 15 min). Bien. | `local/auth.ts:6-9`, `:26-29`, `:71-76` |
| PIN y códigos de recuperación | SHA-256 iterado 1 000 veces: débil para un PIN de pocos dígitos si alguien extrae el almacenamiento (fuerza bruta offline trivial). | `local/auth.ts:24`, `:52-58` |
| Tokens de Supabase | Cuando se active Supabase, la sesión irá a `expo-sqlite/localStorage` (texto plano en SQLite), no a SecureStore. Contradice la regla de `buddy-medical-safety` ("Tokens de sesión en `expo-secure-store`"). | `src/infrastructure/supabase/storage.native.ts:2-4`, `supabase/client.ts:21-23` |
| Secretos en el código | No hay llaves en `src/` (grep). Solo variables `EXPO_PUBLIC_*` (Supabase anon y RevenueCat públicas). `.env*` está en `.gitignore`. Falta `.env.example`, aunque `supabase/client.ts:3` lo cita. | `.gitignore` ("`.env*`", "`!.env.example`") |
| Datos de salud en logs | No hay `console.log/warn/error` fuera de las pruebas (grep). Bien. | — |
| Llamadas externas | RxNav y MedlinePlus reciben solo el nombre o código del medicamento, con tiempo límite (`AbortController`). Coincide con lo que declara la política. | `src/infrastructure/knowledge.ts:26-40`, `es-CO.ts:1316` |
| Aislamiento entre roles en el mismo celular | Frontera de acceso por cuenta y persona en cada lectura y escritura (`db.setAccessGuard`), y rol efectivo derivado de la sesión, no de parámetros. Bien diseñado, pero **es solo de aplicación**: todas las cuentas comparten el mismo JSON de AsyncStorage. | `src/state/session.ts:27`, `:186-198` |
| Capturas de pantalla | No hay `preventScreenCapture` ni `FLAG_SECURE` en ninguna pantalla con datos de salud (grep sin resultados). Aceptable para la V1, decisión del producto. | — |
| Rutas apagadas | `/food` y `/health/watch` siguen siendo rutas; la bandera solo oculta los botones. Se pueden abrir con `buddy://food`. | `routine/[section].tsx:124`, `settings/[section].tsx:389` |
| Dependencias | `npm audit --omit=dev`: 23 vulnerabilidades (1 crítica `cross-spawn`, 1 alta `ws`, 21 moderadas). Todas en herramientas de compilación y Metro, **no en el bundle de la app**. Riesgo real bajo, pero un `npm audit fix` las limpia. | Salida en `parcial-04` |
| Supabase RLS | No hay migraciones SQL en el repo (no existe `supabase/`), así que no hay políticas RLS que probar. | `supabase/sync.ts:10` cita `supabase/migrations`, que no existe |

## 11. Preparación para App Store y Google Play

| Requisito | Estado | Evidencia |
|---|---|---|
| Identificadores | `co.buddy.app` en iOS y Android. Confirmar que posees el dominio `buddy.co` (convención de Apple) o cambiarlo **antes** del primer envío: después no se puede cambiar. | `app.json:14`, `:18` |
| Descripción | Dice "Versión de demostración con datos de ejemplo": es motivo de rechazo (Apple 2.1, app incompleta o beta). | `app.json:6`, `:39` |
| Permisos Android | CAMERA, ubicación aproximada y precisa. La ubicación precisa exige justificar en Play Console y en la declaración de ubicación; si la función se pospone, **quitar los permisos**. | `app.json:25-28` |
| Textos de permisos iOS | Cámara, fotos y ubicación con propósito claro en español. Bien. | `app.json` plugins (`expo-camera`, `expo-image-picker`, `expo-location`) |
| Alarmas exactas Android | No se declara `SCHEDULE_EXACT_ALARM` ni `USE_EXACT_ALARM`. Los avisos con fecha pueden llegar tarde con Doze. Para una app de medicamentos, Play permite `USE_EXACT_ALARM` solo si es la función central y se declara. | `app.json:25-28`, `infrastructure/notifications.ts:59`. NO VERIFICADO en un celular |
| Mapa en Android | `react-native-maps` con Google Maps **sin llave** (`android.config.googleMaps.apiKey` no está en `app.json`). En Expo Go funciona porque Expo trae su llave; en un build de tienda el mapa sale en blanco o la app falla. | `components/location-map.tsx:3`, `app.json` sin `googleMaps`. NO VERIFICADO en build |
| Eliminar cuenta en la app | Existe (Apple 5.1.1(v)). Hoy solo borra lo local; con servidor debe borrar también en el servidor. | `state/session.ts` `deleteAccount` |
| Política de privacidad | Solo dentro de la app. Las dos tiendas exigen **una URL pública**. Le falta el responsable del tratamiento (nombre, NIT, dirección), el canal para ejercer derechos, las finalidades y el tiempo de retención (Ley 1581, decreto 1377). Promete "exportar datos", que no existe. | `src/i18n/es-CO.ts:1311-1320` |
| Soporte | `soporte@buddy.app`: confirmar que el dominio y el buzón existen. | `es-CO.ts:960` |
| Formularios de tienda | Data Safety (Play), etiqueta de privacidad (Apple), declaración de app de salud (Play), clasificación de contenido. No hay borradores en el repo. | — |
| Cuenta de demostración | Con cuentas locales, el revisor crea la suya. Con Supabase hará falta una cuenta de prueba con datos ficticios y las instrucciones en las notas de revisión. | — |
| Compras | Planes con precio en COP y botón de compra. Sin llaves de RevenueCat la compra falla con "no configurado": **Apple rechaza una pantalla de compra que no funciona** (2.1). Además vende funciones inexistentes (Apple 2.3.1, publicidad engañosa). | `config/plans.ts:80-121`, `plus.tsx:70-76` |
| Lenguaje médico | Los términos aclaran que no es un dispositivo médico (`es-CO.ts:1305`). El chat deriva las emergencias (`assistant/engine.ts:35`, `:182`). No encontré textos que diagnostiquen. | — |
| Cifrado de exportación (iOS) | No se declara `ITSAppUsesNonExemptEncryption`: cada envío pedirá la respuesta a mano. | `app.json` `ios` |
| Versionado | `eas.json` con `autoIncrement` y `appVersionSource: remote`. Bien. | `eas.json` |
| E2E | No existe la carpeta `.maestro/`: ningún flujo probado de punta a punta en un dispositivo. | — |
