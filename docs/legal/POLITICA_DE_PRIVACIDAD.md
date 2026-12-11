# Política de tratamiento de datos personales de BUDDY

> **Borrador listo para completar (2026-12-11).** Los huecos van entre `[[ ]]` y deben llenarse antes de publicar.
> Búscalos con `grep -n "\[\[" docs/legal/POLITICA_DE_PRIVACIDAD.md`. El texto describe lo que la app hace HOY
> (V1: datos solo en el teléfono). Cuando exista el servidor (etapas 2 a 5, ver `docs/auditoria/AUDITORIA-2026-12-11.md` §9)
> hay que actualizar las secciones 3, 5 y 6 **antes** de activarlo. Conviene que la revise un abogado: esto no es asesoría legal.
>
> Huecos:
> - `[[RESPONSABLE]]`: nombre o razón social del responsable del tratamiento.
> - `[[NIT_O_CC]]`: NIT (empresa) o cédula (persona natural).
> - `[[DOMICILIO]]`: ciudad de domicilio.
> - `[[DIRECCION]]`: dirección física.
> - `[[CORREO_PRIVACIDAD]]`: correo para consultas y reclamos, p. ej. `privacidad@[[DOMINIO]]`.
> - `[[TELEFONO]]`: teléfono de contacto.
> - `[[DOMINIO]]`: dominio donde se publica, p. ej. `buddy.co`. La URL final sería `https://[[DOMINIO]]/privacidad`.
> - `[[FECHA_VIGENCIA]]`: fecha desde la que rige.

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

- La base de datos del teléfono está **cifrada** (AES-256-GCM) y su clave queda en el almacén seguro del sistema
  (Keychain en iPhone, Keystore en Android).
- Las contraseñas y el PIN no se guardan en claro: se guarda un resumen protegido (scrypt).
- BUDDY desactiva la copia de seguridad automática de Android. En iPhone, la copia que tú hagas del teléfono (iCloud o
  computador) puede incluir los datos de la app, como los de cualquier otra app.
- Si desinstalas BUDDY, el sistema borra sus datos del teléfono.

## 4. Qué datos tratamos y para qué

| Datos | De quién | Para qué | ¿Obligatorio? |
|---|---|---|---|
| Nombre, correo y contraseña de la cuenta | Familiar que administra | Crear la cuenta y proteger el acceso | Sí |
| Nombre del adulto mayor, su PIN y preferencias de pantalla | Adulto mayor | Mostrarle su pantalla y que solo él o su familia la abran | Sí |
| Medicamentos, dosis y horarios que escribe el familiar | Adulto mayor (**dato sensible**) | Recordar cada toma a la hora | Sí, para usar los recordatorios |
| Respuestas: "ya lo tomé", "no lo tomé", cómo durmió, cómo se siente, agua y comidas | Adulto mayor (**dato sensible**) | Registrar el día y avisar a la familia si algo queda sin confirmar | No |
| Alergias, condiciones y citas médicas | Adulto mayor (**dato sensible**) | Tenerlas a mano para la familia y el médico | No |
| Fotos de cajas de medicamentos | Adulto mayor | Reconocer el envase al registrarlo | No |
| Contactos de confianza (nombre y teléfono) | Terceros que el familiar elige | Mostrar a quién llamar | No |
| Ubicación del teléfono | Adulto mayor (**dato sensible**) | Que la familia sepa dónde está, solo si él acepta | No |

**Datos sensibles.** Los datos de salud y la ubicación son sensibles (art. 5, Ley 1581). Nadie está obligado a darlos.
BUDDY los usa solo para las finalidades de esta tabla, nunca para publicidad, y nunca los vende ni los cede.

**Ubicación.** Solo se toma si el adulto mayor acepta compartirla, y solo con la app abierta (nunca en segundo plano).
Puede dejar de compartirla cuando quiera desde su pantalla de opciones.

**Notificaciones.** Los recordatorios se programan en el propio teléfono. Por defecto no muestran el nombre del
medicamento en la pantalla bloqueada.

## 5. Qué sale del teléfono

BUDDY no tiene servidor propio en esta versión. Solo estas consultas salen del teléfono:

1. **Información de medicamentos.** Para mostrar para qué sirve un medicamento, BUDDY consulta servicios públicos de la
   Biblioteca Nacional de Medicina de EE. UU. (RxNorm y MedlinePlus) enviando **solo el nombre o el código del
   medicamento**, nunca el nombre de la persona ni otros datos de su perfil.
2. **Mapas.** Al ver la ubicación en un mapa, el proveedor de mapas del teléfono (Google Maps en Android, Apple Maps en
   iPhone) recibe la zona que se dibuja. Al tocar "Cómo llegar", se abre la app de mapas con esa dirección.
3. **Compartir y exportar.** Si exportas tus datos o compartes una invitación, eres tú quien elige a qué app o persona
   se envían.

BUDDY no usa herramientas de analítica, publicidad ni rastreo, ni envía datos a servicios de inteligencia artificial.

## 6. Quién más puede ver los datos

- **En el mismo teléfono:** cada cuenta ve solo sus datos.
- **La enfermera o cuidadora** entra en este mismo teléfono con su propio acceso, que crea el familiar administrador con
  el consentimiento del adulto mayor. Ve solo a la persona que cuida, y el administrador puede quitarle el acceso.
- **Otros familiares:** hoy la invitación se crea, pero aceptarla desde otro celular necesita el servidor, que aún no
  existe. Nadie ve los datos desde otro teléfono.
- **Autoridades:** solo si una ley o una orden judicial lo exige.

## 7. Autorización

Al crear la cuenta, el familiar acepta esta política y declara que tiene la **autorización del adulto mayor** para
registrar sus datos, incluidos los sensibles. El adulto mayor da su propio consentimiento en la app para lo opcional,
como compartir su ubicación, y puede retirarlo en cualquier momento.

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

- **Exportar:** Ajustes > Privacidad y legal > Exportar mis datos (archivo JSON).
- **Borrar los datos:** Ajustes > Privacidad y legal > Eliminar todos mis datos.
- **Borrar la cuenta:** Ajustes > Cuenta.

Al borrar se eliminan también las fotos guardadas.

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
- La app no pide permisos que no usa (micrófono, almacenamiento compartido, superposición de pantalla).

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
4. **Enlace en la app**: cuando exista la URL, agregarla al texto de `strings.legal.privacy` en `src/i18n/es-CO.ts`. Ese
   texto ya resume esta política.
5. **Al conectar el servidor**, antes de activarlo: reescribir las secciones 3, 5 y 6 (dónde se guarda, proveedor y
   país, transferencia internacional si aplica) y pedir el consentimiento nuevo dentro de la app.
