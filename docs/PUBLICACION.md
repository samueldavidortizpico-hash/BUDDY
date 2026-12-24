# Publicación en Google Play y App Store: checklist

2026-12-21, rama `feat/integracion-produccion`, contrato 1.0.0. **No se ha compilado ni enviado nada a ninguna tienda.** El perfil
`production` está listo pero no se compila sin autorización escrita de Samuel.

Leyenda: ✅ hecho en el repo · ⬜ falta · **B** = bloquea la publicación. Quién: **S** Samuel · **L** Laura · **J** Juanes · **A** abogado.

## 1. Identidad de la app

| | Estado | Valor / qué falta | Quién | B |
|---|---|---|---|---|
| Nombre | ✅ | **BUDDY** (`app.json`) | | |
| Paquete Android / bundle iOS | ⚠️ | `co.buddy.app`. **No se puede cambiar después del primer envío.** Si la empresa no controla el dominio `buddy.co`, decidir ya otro (por ejemplo `com.<empresa>.buddy`) | S | **B** |
| Versión visible | ✅ | `1.0.0` en `app.json`; se sube a mano en cada lanzamiento (1.0.1 arreglos, 1.1.0 funciones) | S | |
| versionCode / buildNumber | ✅ | Los lleva EAS (`appVersionSource: remote`, `autoIncrement` en production): nunca se escriben a mano | | |
| Versión mínima exigida | ✅ | `minAppVersion` de `GET /app-config` (servidor). Subirla obliga a actualizar: solo ante un fallo grave | S | |
| Ícono (1024 px), ícono adaptable, monocromo y splash | ✅ | `assets/branding/`, `assets/images/android-icon-monochrome.png` (también es el ícono de los avisos en Android) | | |
| Ícono de la ficha de Play 512 × 512 y gráfico destacado 1024 × 500 | ⬜ | Exportar desde la marca | L | **B** |

## 2. Compilación (eas.json)

| Perfil | Servidor | Salida | Qué lleva |
|---|---|---|---|
| `development` | dev (`.env.development`) | APK interno, cliente de desarrollo | Herramientas de prueba y botón de ayuda (`EXPO_PUBLIC_FEATURE_HELP=1`, envío simulado) |
| `pruebas` | dev (valores en `eas.json`) | APK interno de release, **sin R8** | Botón de ayuda; sin herramientas de desarrollo |
| `preview` | **prod**, datos [PRUEBA] | APK interno | Igual que la tienda; solo cambia `EXPO_PUBLIC_BUILD_PROFILE=preview` |
| `production` | **prod** | AAB para Google Play | Todas las banderas de producción |

`scripts/check-eas-env.js` corre en EAS antes de instalar y **hace fallar** preview y production si: apuntan a dev (mismos valores que
`.env.development` o `EXPO_PUBLIC_STAGE=dev`), faltan las variables de prod, llevan base sin cifrar, pantalla de pruebas, galería o
botón de ayuda, compilan en modo Debug o, en Android, falta el archivo de Firebase. Pruebas: `src/config/__tests__/eas-env.test.ts`.

⬜ **B · Probar con R8 activo antes de publicar (S, L).** `preview` y `production` se compilan con R8 (minificación); `pruebas` va
sin R8 desde el 2026-12-22, porque su primer APK se cerraba al abrir (Room/WorkManager sin constructor; reglas en `app.config.js`).
Que `pruebas` abra **no** demuestra que las reglas funcionen: hay que instalar un APK `preview` en un celular real y comprobar que
abre, que inicia sesión y que llegan los avisos. Después, quitar la excepción de `pruebas` en `app.config.js`.

**Hoy preview y production fallan a propósito:** `buddy-prod` no existe y sus variables están vacías (`buddy-backend/config/app/prod.env`).

### Pendiente para después de la primera prueba en celular (Samuel, 2026-12-23)

**1. Actualizar Expo.** `expo-doctor` avisa de 20 paquetes. No se tocan antes de esa prueba, para no cambiar dos cosas a la vez.

- Suben de versión menor, revisar su CHANGELOG: `expo` 58.0.26 → 58.1.5, `expo-router` 58.0.32 → 58.1.2, `react-native-screens` 4.30.1 → 4.31.0.
- Solo parche, base: `react-native` 0.88.1 → 0.88.2, `react-native-worklets` 0.13.0 → 0.13.3, `jest-expo` 58.0.15 → 58.0.18.
- Solo parche, módulos: `expo-blur` → 58.0.7, `expo-camera` → 58.0.15, `expo-crypto` → 58.0.9, `expo-dev-client` → 58.0.23,
  `expo-file-system` → 58.0.18, `expo-glass-effect` → 58.0.6, `expo-image` → 58.0.19, `expo-linking` → 58.0.18, `expo-location` → 58.0.24,
  `expo-notifications` → 58.1.12, `expo-secure-store` → 58.0.4, `expo-splash-screen` → 58.0.16, `expo-sqlite` → 58.0.20, `expo-status-bar` → 58.0.6.

Cómo: `npx expo install --fix`, luego lint, typecheck, jest y `npx expo-doctor`. Cambia código nativo: exige otra build y repetir alarma, avisos,
cámara y base cifrada en el celular. La lista es del 2026-12-23; volver a sacarla con `npx expo install --check`.

**2. Asistente con IA.** No entra en la primera build de 1.1.0: sigue el chat local. Se conecta en una segunda, cuando el backend tenga la IA
funcionando en dev (`docs/backend/contrato-para-app.md`, H).

## 3. Avisos (FCM y APNs) — pasos para Samuel

Las credenciales viven en EAS y Firebase, **nunca en el repo** (`google-services.json` está en `.gitignore`).

**Firebase (Android)**
1. console.firebase.google.com → Crear proyecto "BUDDY" (sin Google Analytics).
2. Agregar app Android con el paquete definitivo (sección 1). Descargar `google-services.json`. No lo subas al repo.
3. Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada (JSON de FCM V1). Guárdalo fuera del repo.

**Expo (EAS)**
4. `npx eas-cli@latest login` (tú).
5. `npx eas-cli@latest credentials -p android` → perfil `production` → Google Service Account → *Manage your Google Service Account
   Key for Push Notifications (FCM V1)* → subir el JSON del paso 3. Repetir para `preview` y `development` si lo pide.
6. expo.dev → proyecto → Environment variables → crear `GOOGLE_SERVICES_JSON`, tipo **archivo**, visibilidad **secret**, con el
   `google-services.json` del paso 2, en los ambientes development y production (preview usa production).
7. Cuando exista `buddy-prod`: en el ambiente **production** crear las variables de `.env.production.example` con sus salidas
   (`EXPO_PUBLIC_STAGE=prod`, `EXPO_PUBLIC_BACKEND=aws`, URL, pool, dos clientes, URL de privacidad). No definir
   `EXPO_PUBLIC_BUILD_PROFILE` ni nada de desarrollo.
8. Backend: token de Expo en SSM y envío real encendido (`buddy-backend/docs/envio-real.md`). **Pedir que los avisos salgan con
   `channelId: "avisos"`**: la app crea ese canal con prioridad alta; sin él, Android los pone en un canal genérico.

**iPhone (cuando toque):** `eas credentials -p ios` crea la llave de APNs con la cuenta de Apple Developer.

## 4. Ficha de Google Play (texto sin promesas médicas)

**Título (30):** BUDDY: cuidado de tus mayores

**Descripción corta (80):** Recordatorios de medicamentos para tus papás y aviso a la familia si algo no está bien.

**Descripción larga:**

> Aunque no estés a su lado, sabes que está bien. Y si algo no lo está, te enteras a tiempo.
>
> BUDDY acompaña a los adultos mayores que viven solos y a los hijos que los cuidan a distancia.
>
> Para tu papá o tu mamá: una pantalla grande y sencilla que le recuerda cada medicamento a su hora. Con un toque dice "Ya lo
> tomé". Cada día, BUDDY le pregunta cómo se siente.
>
> Para ti: ves en un segundo cómo va el día. Si una toma queda sin confirmar, si pide que lo llamen o si su celular deja de
> comunicarse, BUDDY te avisa. Puedes invitar a otros familiares o a su cuidadora.
>
> • Recordatorios de medicamentos con la hora y la cantidad que tú escribes
> • Confirmación de cada toma y resumen del día
> • Pregunta diaria: cómo se siente, si ya comió y si quiere que lo llamen
> • Avisos a la familia cuando algo queda sin confirmar
> • Control de existencias y citas médicas
> • Registro ordenado para llevar a la consulta
>
> Tu familiar decide si comparte sus datos contigo, y puede dejar de hacerlo cuando quiera.
>
> BUDDY informa y acompaña: no es un dispositivo médico, no diagnostica, no receta ni cambia dosis. Las indicaciones de cada
> medicamento las da su médico. En una emergencia, llama a la línea de emergencias de tu país.

## 5. Capturas

| Tienda | Qué piden | Quién | B |
|---|---|---|---|
| Google Play | Mínimo 2 de teléfono (vertical 9:16, 1080 × 1920 recomendado). Sugeridas: Inicio del hijo con resumen, pantalla del adulto mayor con "Ya lo tomé", alertas, invitar familia | L | **B** |
| App Store | Las del tamaño de iPhone que App Store Connect marque como obligatorio (hoy 6,9″). Sin iPad (`supportsTablet: false`) | L | **B** (iOS) |

Siempre con datos [PRUEBA], sin nombres ni medicamentos reales. Sin barras de estado con notificaciones personales.

## 6. Política de privacidad y legal

| | Estado | Quién | B |
|---|---|---|---|
| Política publicada en URL https y en `EXPO_PUBLIC_PRIVACY_URL` | ⬜ Base en `docs/legal/POLITICA_DE_PRIVACIDAD.md`. **Desactualizada:** su sección 5 dice que no hay servidor propio; con AWS hay que publicar la 3B y revisarla entera | A + S | **B** |
| URL web para **pedir el borrado de la cuenta** (Google lo exige además del borrado dentro de la app) | ⬜ Página simple con el correo de soporte y los pasos; en la app ya existe (7 días para cancelar) | S | **B** |
| Términos y condiciones | ⬜ Borrador | A | **B** |
| Texto de privacidad dentro de la app | ✅ Con servidor ya dice dónde están los datos (`strings.legal.privacyServer`); antes decía "solo en este teléfono". ⬜ Es un borrador: falta el abogado, y la app lo dice en pantalla en privacidad y en los consentimientos (`strings.legal.draft`; se quita cuando lo apruebe). Está en el registro y en Ajustes | A | **B** |
| Consentimiento del adulto mayor (Ley 1581, datos sensibles) | ✅ En la app, con texto versionado y su sha256 (`CARE_DATA_TEXT`, que cambió el 2026-12-23; `TRUSTED_CONTACT_TEXT`; y los nuevos de posición e inteligencia artificial, `CONSENT_TEXT`). ⬜ El backend debe fijar esos hashes en `/app-config` y el abogado aprobar los textos | A + S | **B** |
| Correo y página de soporte | ⬜ | S | **B** |
| Cuenta de Google Play **de organización** (apps de salud) y Apple Developer de empresa | ⬜ | S | **B** |

## 7. Formulario "Seguridad de los datos" (Google Play) — lo que BUDDY realmente recoge

Recoger = sale del celular hacia el servidor de BUDDY (AWS, EE. UU., `us-east-2`). Cifrado en tránsito: **sí** (HTTPS).
Borrado: **sí**, desde la app (Ajustes > Legal y permisos, 7 días para cancelar) y por la URL de la sección 6.
Venta de datos, publicidad, analítica o rastreo: **no**.

| Categoría de Google | Dato | ¿Recoge? | Obligatorio | Para qué |
|---|---|---|---|---|
| Información personal → Nombre | Nombre del cuidador y del adulto mayor | Sí | Sí | Funcionalidad, gestión de la cuenta |
| Información personal → Correo | Correo del cuidador (inicio de sesión) | Sí | Sí | Gestión de la cuenta |
| Información personal → Teléfono | Del adulto mayor y del contacto de confianza | Sí | No | Funcionalidad |
| Información personal → Otra | Año de nacimiento y género | Sí | No | Funcionalidad |
| Salud y actividad física → Salud | Medicamentos, horarios, tomas confirmadas, existencias, citas, respuestas de la pregunta diaria, pedidos de ayuda | Sí | Sí | Funcionalidad |
| IDs del dispositivo u otros | Identificador de instalación y token de avisos de Expo | Sí | Sí | Funcionalidad (avisos) |
| Actividad en la app | Última señal del celular y si tiene los avisos encendidos (latido) | Sí | Sí | Funcionalidad (aviso "no podemos verificar") |
| Fotos | Foto del envase | **No** hoy. **Sí** cuando se despliegue el contrato 1.1.0 (depósito privado) | No | Funcionalidad |
| Ubicación, contactos, audio, mensajes, archivos, navegación | — | **No**: la ubicación está encendida solo en `pruebas`. Si se enciende en la tienda: aproximada y precisa, a petición, 7 días | | |
| Información de la app y rendimiento | Sin reporte de fallos hoy | **No** | | |

**¿Se comparte con terceros?** Con proveedores que trabajan para BUDDY (AWS, Expo y Google/Apple para entregar avisos): no cuenta
como compartir. Para explicar un medicamento, la app envía **solo su nombre** a RxNorm y MedlinePlus (NLM, EE. UU.): declararlo
como *Salud → compartido → funcionalidad* (criterio conservador; que lo confirme el abogado). **A**

## 8. Permisos y su justificación

| Permiso | Para qué | Notas |
|---|---|---|
| `POST_NOTIFICATIONS` | Recordatorios de cada toma y avisos a la familia | Se pide en contexto (adulto mayor: al empezar; cuidador: en Alertas) |
| `SCHEDULE_EXACT_ALARM` | Que el recordatorio del medicamento suene a su hora aunque el celular ahorre batería | El usuario lo concede; sin él suena unos minutos tarde. Si Play pide declaración: "recordatorio de medicamentos, función principal". No se usa `USE_EXACT_ALARM` |
| `USE_FULL_SCREEN_INTENT` | Mostrar la alarma del medicamento sobre el bloqueo | Android 14 o más lo concede solo a apps de alarma o llamadas; Play pide declararlo: "alarma de medicamentos, función principal". Sin él la alarma suena igual, como aviso |
| `CAMERA` | Fotografiar el envase del medicamento (opcional) | Solo al tocar "Fotografiar" |
| `RECEIVE_BOOT_COMPLETED`, `INTERNET`, `VIBRATE` | Reprogramar tras reiniciar, hablar con el servidor, vibrar | Normales |
| Bloqueados en `app.json` | Ubicación, micrófono, ventanas flotantes, almacenamiento externo, reconocimiento de actividad | Ubicación y reloj están apagados (Futuro) |

## 9. Clasificación de contenido y público

- Cuestionario IARC: sin violencia, sin contenido sexual, sin apuestas, sin compras dentro de la app hoy → **Para todos / 3+**.
- Público objetivo: **18 años o más** (no dirigida a niños).
- Declaración de **apps de salud** en Play Console: "gestión de medicamentos y recordatorios"; no es dispositivo médico.
- **Prueba cerrada**: si la cuenta de Play es personal y nueva, 12 personas durante 14 días antes de producción. **J + L** reclutan.

## 10. Ficha de privacidad de Apple (App Privacy)

Sin rastreo (*Data Used to Track You*: ninguno). Todo **vinculado a la identidad** y solo para **App Functionality**:

| Tipo de Apple | Datos |
|---|---|
| Health & Fitness → Health | Medicamentos, tomas, existencias, citas, pregunta diaria, pedidos de ayuda |
| Contact Info → Name, Email Address, Phone Number | Cuidador, adulto mayor, contacto de confianza |
| Identifiers → Device ID | Identificador de instalación y token de avisos |
| Usage Data → Product Interaction | Latido (última señal y permiso de avisos) |

Notas para el revisor: cuenta de prueba de cuidador y de adulto mayor en prod con datos [PRUEBA]; explicar que BUDDY no
diagnostica ni da dosis. `usesNonExemptEncryption: false` ya está en `app.json`.

## 11. Lo que bloquea el lanzamiento (resumen)

1. `buddy-prod` desplegado y sus valores en EAS (S, con el backend).
2. Paquete definitivo (S), Firebase + FCM en EAS y envío real encendido (S).
3. Prueba completa en dos celulares reales (`docs/PRUEBA_CELULAR.md`) con Samsung o Xiaomi e iPhone (S, L, J).
4. Política de privacidad actualizada y publicada, URL de borrado, términos, textos de consentimiento aprobados (A, S).
5. Cuentas de tienda de organización, ficha, capturas y gráfico (S, L).
6. Autorización escrita de Samuel para compilar `production`.

No bloquea pero falta antes de crecer: reporte de fallos, latido en segundo plano (`docs/LATIDO_SEGUNDO_PLANO.md`), pagos
(`FEATURES.checkout`, J investiga), botón de ayuda en producción (`FEATURES.help`, tras probar el aviso real).
