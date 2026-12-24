# Política de tratamiento de datos personales de BUDDY

> # ⚠ BORRADOR: DEBE REVISARLO UN ABOGADO COLOMBIANO ANTES DE PUBLICARSE
>
> No es asesoría legal. Contrastado con el código el 2026-12-15. Los huecos van entre `[[ ]]` y deben llenarse antes de
> publicar. Búscalos con `grep -n "\[\[" docs/legal/POLITICA_DE_PRIVACIDAD.md`.
>
> **Dos cosas cambian este texto:**
> 1. **Cuenta en la nube (Cognito, AWS).** Ya está construida, pero hoy solo la usa la pantalla de desarrollo: las pantallas
>    de la app siguen con cuentas guardadas en el teléfono. La sección 3B describe la nube y **se publica solo cuando esas
>    pantallas la usen**; ese mismo día se ajustan las secciones 3, 5, 6, 8 y 9.
> 2. **Ubicación.** Apagada en la V1 (decisión 2026-12-15, `FEATURES.location`): sin pestaña y sin permiso. Es cierto a partir de
>    la rama `fix/planes-sin-promesas`: no publicar este texto con una versión anterior. Si se enciende, esta política cambia antes.
>
> Huecos:
> - `[[RESPONSABLE]]`: nombre o razón social del responsable del tratamiento.
> - `[[NIT_O_CC]]`: NIT (empresa) o cédula (persona natural).
> - `[[DOMICILIO]]`: ciudad de domicilio.
> - `[[DIRECCION]]`: dirección física.
> - `[[CORREO_PRIVACIDAD]]`: correo para consultas y reclamos, p. ej. `privacidad@[[DOMINIO]]`.
> - `[[TELEFONO]]`: teléfono de contacto.
> - `[[DOMINIO]]`: dominio donde se publica. La URL final sería `https://[[DOMINIO]]/privacidad`.
> - `[[FECHA_VIGENCIA]]`: fecha desde la que rige.
> - `[[BASE_LEGAL_TRANSFERENCIA_INTERNACIONAL]]` y `[[PLAZOS_DE_CONSERVACION]]` (sección 3B): los define el abogado.

---

**Última actualización:** [[FECHA_VIGENCIA]]
**Dirección pública de esta política:** https://[[DOMINIO]]/privacidad

## 1. Quién es responsable de tus datos

El responsable del tratamiento es **[[RESPONSABLE]]**, identificado con **[[NIT_O_CC]]**, con domicilio en [[DOMICILIO]],
dirección [[DIRECCION]], correo **[[CORREO_PRIVACIDAD]]** y teléfono [[TELEFONO]].

Esta política cumple la Ley 1581 de 2012 y el Decreto 1377 de 2013 (compilado en el Decreto 1074 de 2015) de Colombia.

## 2. Qué es BUDDY

BUDDY ayuda a una familia a acompañar a un adulto mayor que vive solo: recordatorios de medicamentos, confirmación de
tomas y un resumen para el familiar que lo cuida. BUDDY **no es un dispositivo médico**: no diagnostica, no receta y no
cambia dosis.

## 3. Dónde están tus datos hoy

**En esta versión, todos los datos se guardan solo en el teléfono donde se usa BUDDY.** No hay un servidor de BUDDY que los
reciba, ni copias en la nube hechas por BUDDY.

- La base de datos del teléfono (personas, medicamentos, tomas, respuestas, citas, contactos y mensajes) está
  **cifrada** (AES-256-GCM) y su clave queda en el almacén seguro del sistema (Keychain en iPhone, Keystore en Android).
- Las **fotos** se guardan en la carpeta privada de la app, que otras apps no pueden abrir. BUDDY no las cifra aparte.
- También queda sin cifrar, en la memoria privada de la app, la **información general** de los medicamentos consultados
  (sección 5), sin el nombre de ninguna persona.
- Las contraseñas y el PIN no se guardan en claro: se guarda un resumen protegido (scrypt).
- BUDDY desactiva la copia de seguridad automática de Android. En iPhone, la copia que tú hagas del teléfono (iCloud o
  computador) puede incluir datos de la app, como las fotos.
- Si desinstalas BUDDY, el sistema borra su base de datos y sus fotos. En iPhone, lo que está en el Keychain (las cuentas y la
  clave) puede quedarse después de desinstalar. Para no dejar nada, elimina la cuenta en la app **antes** de desinstalarla.

## 3B. Cuenta en la nube `[[PUBLICAR_SOLO_AL_ACTIVARLA]]`

> No forma parte del texto público mientras las pantallas de la app usen cuentas guardadas en el teléfono.

- **Inicio de sesión:** lo maneja Amazon Cognito, un servicio de Amazon Web Services (AWS). Recibe tu correo y tu contraseña, y
  guarda la contraseña protegida: BUDDY no puede leerla.
- **Qué se guarda en la nube:** tu nombre y correo; el nombre del adulto mayor y quiénes lo cuidan; y los medicamentos y
  horarios que escribes, que nadie más ve hasta que el adulto mayor acepta. Solo si acepta se crean sus tomas.
  También el identificador del celular que recibe los avisos.
- **Dónde:** en centros de datos de AWS en **Estados Unidos** (Ohio, `us-east-2`). Es un envío de datos a otro país:
  `[[BASE_LEGAL_TRANSFERENCIA_INTERNACIONAL]]`.
- **Cuánto tiempo:** `[[PLAZOS_DE_CONSERVACION]]`.
- En el teléfono, la sesión se guarda en el almacén seguro del sistema.

## 4. Qué datos tratamos y para qué

| Datos | De quién | Para qué | ¿Obligatorio? |
|---|---|---|---|
| Nombre, correo y contraseña de la cuenta | Familiar que administra | Crear la cuenta y proteger el acceso | Sí |
| Nombre del adulto mayor, su PIN y preferencias de pantalla | Adulto mayor | Mostrarle su pantalla y que solo él o su familia la abran | Sí |
| Medicamentos, dosis y horarios que escribe el familiar | Adulto mayor (**dato sensible**) | Recordar cada toma a la hora | Sí, para usar los recordatorios |
| Respuestas: "ya lo tomé", "no lo tomé", cómo durmió, cómo se siente, agua y comidas | Adulto mayor (**dato sensible**) | Registrar el día y avisar a la familia si algo queda sin confirmar | No |
| Alergias, condiciones y citas médicas | Adulto mayor (**dato sensible**) | Tenerlas a mano para la familia y el médico | No |
| Fotos de cajas de medicamentos | Adulto mayor | Tenerlas a la vista al registrar el medicamento. BUDDY no las lee ni las analiza | No |
| Mensajes que escribe el familiar a BUDDY | Familiar que administra | Proponerle acciones con reglas que funcionan en el teléfono | No |
| Nombre, correo y contraseña de la enfermera o cuidadora | Enfermera o cuidadora | Darle su propio acceso en este teléfono | No |
| Contactos de confianza (nombre y teléfono) | Terceros que el familiar elige | Mostrar a quién llamar | No |

**Datos sensibles.** Los datos de salud son sensibles (art. 5, Ley 1581). Nadie está obligado a darlos.
BUDDY los usa solo para las finalidades de esta tabla, nunca para publicidad, y nunca los vende ni los cede.

**Ubicación.** **No está activa en esta versión.** BUDDY no pide el permiso de ubicación del teléfono ni lee dónde está nadie.
Si usaste una versión de prueba anterior y compartiste la ubicación, las últimas posiciones (máximo 20) pueden seguir en la base
cifrada de ese teléfono. Ya no se muestran ni se agregan más, y se borran con "Eliminar todos mis datos" o al eliminar la cuenta.

**Notificaciones.** Los recordatorios se programan en el propio teléfono. Por defecto no muestran el nombre del
medicamento en la pantalla bloqueada; el familiar puede activarlo. Los avisos de **citas** sí muestran su título y el lugar, y
el resumen diario del familiar muestra cómo va el día.

## 5. Qué sale del teléfono

BUDDY no envía tus datos a un servidor propio en esta versión. Solo esto sale del teléfono:

1. **Información de medicamentos.** Para mostrar para qué sirve un medicamento, BUDDY consulta servicios públicos de la
   Biblioteca Nacional de Medicina de EE. UU. (RxNorm y MedlinePlus) enviando **solo el nombre o el código del
   medicamento**, nunca el nombre de la persona ni otros datos de su perfil. Como en cualquier consulta por internet, esos
   servicios ven la dirección IP de tu conexión.
2. **Mapas.** Al tocar "Cómo llegar" en una cita, se abre la app de mapas del teléfono con la dirección de esa cita.
3. **Enlaces.** Si tocas "Leer en MedlinePlus.gov", esa página se abre en tu navegador con sus propias reglas.
4. **Compartir y exportar.** Si exportas tus datos o compartes una invitación, eres tú quien elige a qué app o persona
   se envían.

BUDDY no usa herramientas de analítica, publicidad ni rastreo. **Esta versión no usa inteligencia artificial** ni envía datos a
servicios que la usen.

## 6. Quién más puede ver los datos

- **En el mismo teléfono:** cada cuenta ve solo sus datos.
- **La enfermera o cuidadora** entra en este mismo teléfono con su propio acceso, que crea el familiar administrador con
  el consentimiento del adulto mayor. Ve solo a la persona que cuida, y el administrador puede quitarle el acceso.
- **Otros familiares:** hoy la invitación se crea, pero todavía no se puede aceptar desde otro celular. Nadie ve los datos
  desde otro teléfono.
- **Autoridades:** solo si una ley o una orden judicial lo exige.

## 7. Autorización

Al crear la cuenta, el familiar acepta esta política y declara que tiene la **autorización del adulto mayor** para
registrar sus datos, incluidos los sensibles. El adulto mayor, o quien lo represente, puede
retirar esa autorización en cualquier momento (secciones 8 y 9).

## 8. Tus derechos

Como titular puedes (art. 8, Ley 1581):

- **Conocer, actualizar y corregir** tus datos.
- **Pedir prueba** de la autorización que diste.
- **Saber** qué uso se ha dado a tus datos.
- **Revocar la autorización o pedir que se borren**, cuando no haya un deber legal de conservarlos.
- **Acceder gratis** a tus datos.
- **Quejarte ante la Superintendencia de Industria y Comercio (SIC)**, después de haber consultado o reclamado ante el
  responsable.

**En la app, sin pedirle nada a nadie:**

- **Exportar:** Ajustes > Privacidad y legal > Exportar mis datos (en formato JSON, a la app que elijas).
- **Borrar los datos:** Ajustes > Privacidad y legal > Eliminar todos mis datos. Conserva tu cuenta.
- **Borrar la cuenta:** Ajustes > Cuenta.

Al borrar se eliminan también las fotos guardadas. La información general de medicamentos consultados (sección 3) se borra al
desinstalar la app.

## 9. Cómo hacer consultas y reclamos

Escribe a **[[CORREO_PRIVACIDAD]]** con tu nombre, cómo contactarte y lo que pides.

- **Consultas:** se responden en máximo **10 días hábiles**. Si no es posible, te avisamos el motivo y respondemos en
  máximo 5 días hábiles más (art. 14, Ley 1581).
- **Reclamos** (corregir, actualizar, borrar o revocar): se responden en máximo **15 días hábiles**, prorrogables
  8 días hábiles más con aviso (art. 15, Ley 1581).

Como hoy los datos están solo en tu teléfono, BUDDY no puede verlos ni borrarlos a distancia. Las opciones de la sección 8
hacen ese trabajo al instante.

## 10. Seguridad

Además de lo descrito en la sección 3:

- Las conexiones salen siempre por HTTPS.
- La pantalla del adulto mayor se protege con PIN.
- La app bloquea permisos que no usa (micrófono, almacenamiento compartido, superposición de pantalla).

Ningún sistema es infalible: si detectamos un incidente que afecte tus datos, te avisaremos y avisaremos a la SIC como
exige la ley.

## 11. Menores de edad

BUDDY está hecha para adultos. No está dirigida a menores de 18 años.

## 12. Cambios a esta política

Si cambia lo que hacemos con tus datos (por ejemplo, cuando exista el servidor de BUDDY), actualizaremos esta política,
te lo diremos en la app y te pediremos autorización de nuevo cuando la ley lo exija. Esta política rige desde
[[FECHA_VIGENCIA]]. Los datos se conservan mientras tengas la cuenta o hasta que los borres.

---

## Pendientes para publicar (no forman parte del texto público)

1. **Llenar los huecos** `[[ ]]` y publicar en `https://[[DOMINIO]]/privacidad`. App Store y Google Play exigen esta URL
   en la ficha de la app (auditoría P5).
2. **Formulario de datos en las tiendas**: "Data safety" en Google Play y "App Privacy" en App Store deben coincidir con
   la sección 5. Hoy no se recopila nada en servidores propios.
3. **Registro Nacional de Bases de Datos (SIC)**: revisar con el abogado si el responsable está obligado a inscribirse
   (depende de sus activos) y hacerlo antes de tener servidor.
4. **Texto dentro de la app:** `strings.legal.privacy` no menciona las fotos sin cifrado propio ni los avisos de
   citas. Debe coincidir con esta política.
5. **Enlace en la app**: cuando exista la URL, agregarla al texto de `strings.legal.privacy` en `src/i18n/es-CO.ts`. Ese
   texto ya resume esta política.
6. **Al conectar el servidor**, antes de activarlo: publicar la sección 3B, ajustar las que dependen de ella y pedir el
   consentimiento nuevo dentro de la app.
7. **Textos nuevos por aprobar (2026-12-23):** `CARE_DATA_TEXT` (cambió), posición e inteligencia artificial (`CONSENT_TEXT` en
   `src/features/elder/server-consents.tsx`) y la política dentro de la app con servidor (`strings.legal.privacyServer`).
   **Hay que unificar el de inteligencia artificial:** el borrador del backend (`docs/legal/consentimiento-ia-borrador.md`) nombra a Amazon y a Anthropic,
   dice que los datos van a Estados Unidos e incluye el chat; el de la app no. El que se apruebe debe ser el mismo en los dos lados.
8. **Preguntas para el abogado:** base legal para guardar datos de salud en Estados Unidos; en esta versión el adulto mayor no autoriza nada
   dentro de la app: si basta que el familiar declare su autorización o hace falta prueba de ella; plazos de conservación; y datos de terceros (contactos).
