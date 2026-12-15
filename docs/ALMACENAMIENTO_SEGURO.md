# Almacenamiento seguro (V4 Fase 3)

Hallazgos que resuelve: **S-01** (datos de salud sin cifrar en AsyncStorage) y parte de **S-02/S-03** de
`docs/AUDITORIA_BMAD.md`. Hoy toda la base es un JSON (`buddy.db`) en AsyncStorage (`src/infrastructure/local/db.ts`).

## Qué es esta base y qué no (decisión 2026-12-12)

**La base local es un respaldo; la fuente de verdad será el servidor** cuando existan las etapas 2 y 3 del plan del
backend (medicamentos y horarios; confirmación de tomas). Hoy esas etapas no existen: **este teléfono tiene la única
copia**. Si se pierde el teléfono o la clave, se pierden los datos. No prometer lo contrario.

**Bloquea la salida a producción:** cubrir el cambio de celular y la pérdida de la clave. "Empezar de nuevo" evita que la
persona quede fuera de la app, pero **no recupera nada**: deja a un adulto mayor sin medicamentos ni recordatorios hasta
que alguien los registre otra vez. Ver "Cambio de celular", abajo.

## Opciones comparadas (Expo SDK 57)

| | A. Cifrado autenticado sobre el almacenamiento actual | B. Base local cifrada (SQLite + SQLCipher) |
|---|---|---|
| Cómo | AES-256-GCM de `expo-crypto` (ya instalado: `aesEncryptAsync`, `AESEncryptionKey`, `node_modules/expo-crypto/build/aes/index.d.ts`); clave en `expo-secure-store` (Keychain/Keystore) | `expo-sqlite` con la opción de SQLCipher del plugin de configuración |
| Expo Go | Sí: `expo-crypto` y `expo-secure-store` vienen en Expo Go | No: SQLCipher exige build propia (development build) |
| Dependencias nuevas | Ninguna | Ninguna en `package.json`, pero sí cambio de `app.json` y build nativa |
| Cambio de código | Un envoltorio del `storage` de zustand (un archivo) | Reescribir la capa de datos a tablas (A-02) |
| Rendimiento | Igual que hoy (se cifra el JSON completo en cada escritura) | Mejor con mucho volumen: escribe solo lo que cambia |
| Riesgo | Bajo | Medio-alto: migración de esquema, build nueva, más superficie de error |

**Elegida: A (menor riesgo).** Cifra los datos de salud ya, sin dependencias ni build nueva, y funciona en Expo Go. B
sigue siendo la meta para cuando el volumen crezca (A-02) y se haga la build propia; la interfaz `Cipher` permite pasar
de una a otra sin tocar las pantallas.

## Implementación (`src/infrastructure/local/encrypted-storage.ts`)

- **Bandera:** `FEATURES.encryptedStorage` (`src/config/features.ts`): encendida en desarrollo **y en producción** desde
  el 2026-12-11 (auditoría S1); apagada solo en Jest. Sigue pendiente medir el arranque en un teléfono de gama baja.
- **Interruptor de desarrollo:** `EXPO_PUBLIC_PLAIN_DEV_DB=1` abre **otra** base sin cifrar (`buddy.db.dev`), solo con
  `__DEV__` y solo para datos [PRUEBA]. Por defecto se cifra. No toca `buddy.db.enc`. En producción no tiene efecto: lo
  comprueban `src/config/__tests__/encryption.test.ts` y `npm run check:encryption` (empaqueta Android e iOS con la
  variable puesta y exige que esa base no esté en el paquete; corre en CI).
- **Cifrado:** AES-256-GCM (autenticado). El nombre de la base va como dato asociado: un archivo no se puede cambiar por
  otro. La clave (256 bits) se genera una vez y vive en el SecureStore con el nombre `buddy.db.key`.
- **Migración sin pérdida:** lee el original en claro → guarda `buddy.db.bak` → cifra → escribe `buddy.db.enc` →
  **verifica descifrando** → solo entonces borra el original. El respaldo se borra en la **siguiente apertura exitosa**.
- **Si la migración falla, no se abre** (2026-12-15): se borra el cifrado a medias, el original queda como estaba y la
  portada ofrece "Reintentar". Antes la app seguía escribiendo en claro, también en producción.
  **Excepción a saber:** hasta que la migración termine, el original sigue en claro; y el respaldo `buddy.db.bak`, hasta la
  siguiente apertura. Solo le pasa a quien ya tenía una base en claro (versiones de prueba anteriores al 2026-12-11); una
  instalación nueva nace cifrada.
- **Si no abre, se dice por qué** (2026-12-12). La causa llega por `onRehydrateStorage` a `useOpenFailure` y la portada la
  muestra al instante; antes zustand se tragaba el error y solo se veía "Abriendo tus datos guardados". En ningún caso se
  escribe ni se borra nada, y tampoco se abre con el respaldo, porque lo confirmado ahí no se guardaría:

  | Causa | Qué pasó | Salida |
  |---|---|---|
  | `key_lost` | El archivo está; su clave no | "Empezar de nuevo", con confirmación |
  | `tampered` | La clave está; el archivo no se descifra | "Reintentar" o "Empezar de nuevo", con confirmación |
  | `unavailable` | El teléfono no dejó leer la clave o el archivo | "Reintentar" |
  | `slow` | Pasaron 15 s sin terminar | "Reintentar" |

- **Empezar de nuevo:** vuelve a intentar abrir el archivo; cierra la sesión (sin la base no hay PIN de entrega); copia el archivo
  cifrado a `buddy.db.apartado.<fecha>.enc`, comprueba la copia y solo entonces quita el original; apaga los avisos de la
  base apartada. Nada se borra. **Eliminar la cuenta borra también todo lo apartado** y las fotos que ya nadie usa; como
  lo apartado no se puede abrir, no se sabe de qué cuenta era y se borra entero.
- **Registros:** ningún dato de salud ni la clave se escriben en la consola. Temporal, solo en desarrollo: una línea con el
  tipo de fallo (`diagnoseOpen`). Quitarla cuando se confirme el caso de Expo Go.

## Pruebas (`src/infrastructure/__tests__/encrypted-storage.test.ts` y `src/__tests__/integration/base-cifrada.test.ts`)

Cifrado y descifrado ida y vuelta; manipulación detectada (un byte cambiado) sin sobrescribir; migración desde datos en
claro con respaldo y borrado en la siguiente apertura; clave perdida; interrupción a mitad de migración (corte después de
escribir el cifrado y antes de borrar el original); si cifrar falla, no abre ni escribe en claro; datos alterados apartados sin
borrarse; con `__DEV__` falso y la bandera apagada, la base sigue cifrada. Usan AES-256-GCM real de Node con el mismo
formato (IV de 12 bytes + texto cifrado + etiqueta de 16) que `combined('base64')` de expo-crypto.

## Copias de seguridad y límites

- **AsyncStorage:** en Android, un valor muy grande (≈ 2 MB por fila del CursorWindow) puede no leerse; el cifrado
  agrega ~33 % por base64. Hoy la base es pequeña, pero crece con el registro de cambios (A-03). Por eso B es la meta.
- **Android `allowBackup`:** Expo lo deja activado. La copia en la nube de Google se llevaría `buddy.db.enc` pero **no**
  la clave del Keystore, así que en un celular nuevo esos datos no se pueden abrir (el código lo detecta como
  `key_lost`). Recomendación: `android.allowBackup: false` en `app.json` cuando se haga la build propia, y que la copia
  real sea la del servidor (docs/SINCRONIZACION.md). Aplicado el 2026-12-11: `android.allowBackup: false` en `app.json`.

## Cambio de celular: ¿sobrevive la clave? (verificado 2026-12-12)

**No hay una forma oficial de Expo que sirva en los dos sistemas. La solución es el servidor, no el llavero.**

| | iPhone | Android |
|---|---|---|
| La clave | BUDDY usa el valor por defecto, `WHEN_UNLOCKED`. Según Apple, esos elementos "migrate to a new device when using encrypted backups". Las opciones `*_THIS_DEVICE_ONLY` no migran | No pasa. Expo excluye SecureStore de las copias porque, restaurado, "it's impossible to decrypt" |
| Los datos | No pasan: AsyncStorage excluye su carpeta de las copias por defecto (`RNCAsyncStorage.mm`, `RCTAsyncStorageExcludeFromBackup`) | Google Drive: no (`allowBackup: false`). De teléfono a teléfono: **algunos fabricantes los pasan igual**, según la documentación de Android |
| Qué vería la persona | BUDDY vacío | BUDDY vacío o, en esos fabricantes, **clave perdida** |

- **Llavero de iCloud:** Apple lo permite (`kSecAttrSynchronizable`), pero `expo-secure-store` no expone esa opción.
- Expo advierte que SecureStore no debe ser la única fuente de datos irreemplazables.
- **Sin verificar:** si la clave pasa a otro iPhone con una copia de iCloud (la guía de seguridad de Apple dice que esa
  copia del llavero solo se restaura en el mismo dispositivo), la transferencia directa entre iPhones y qué fabricantes de
  Android pasan los datos. Hace falta probarlo con teléfonos.
- Fuentes: docs.expo.dev `versions/v58.0.0/sdk/securestore`; Apple `kSecAttrAccessibleWhenUnlocked`,
  `kSecAttrSynchronizable` e "iCloud Backup security"; developer.android.com `identity/data/autobackup`.

## Expo Go en iPhone: la clave se perdió al actualizar (2026-12)

Expo Go cambió dónde guarda SecureStore cada proyecto (expo/expo #54780, 2026-12-03): "Expo Go projects can no longer read
records from before this fix". Las cuentas locales también viven ahí. Solo afecta a Expo Go, no a una app instalada.
Pendiente de confirmar en el iPhone del responsable.

## Falta (dispositivo)

Probar en iPhone y Android: primera apertura con datos existentes (migración), reinicio, cambio de celular, desinstalar y
reinstalar, y medir el tiempo de escritura con una base grande. El cifrado ya está encendido en producción: estas pruebas
son requisito para publicar.
