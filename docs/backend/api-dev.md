# API de desarrollo (buddy-dev) — guía para la app

Entorno **dev** con datos de prueba `[PRUEBA]` solamente. Contrato completo: [openapi.yaml](openapi.yaml).

## Para la app

**Contrato 0.23.0, versión `ae5628e`: desplegado en dev el 2026-12-20.** Las 48 rutas están activas: ninguna responde ya `404` por falta de despliegue. Guía para la app: [contrato-para-app.md](contrato-para-app.md).
Probado en dev con envío simulado: 246 de 247 comprobaciones de humo (detalle en `cambios-aws.md`, 2026-12-20). Falta ver el aviso de ayuda con nombre en un celular de verdad.
**Nuevo en 0.22.0: tope de 120 peticiones por minuto y cuenta.** `429 THROTTLED` trae `Retry-After` en segundos: esperar eso y repetir. Pedir ayuda, confirmar una toma y el latido no tienen ese tope.
Al volver la red, conviene releer **una vez al final** y no después de cada cambio.
Solo añade: lo que la app ya usaba no cambia. Detalle de la ayuda en [Ayuda y alertas](#ayuda-y-alertas-etapa-3-contrato-0100).

| Ruta | Quién | Petición | Respuesta `200` (resumida) |
|---|---|---|---|
| `POST /me/help` | Adulto mayor | Sin cuerpo. Cabecera `Idempotency-Key: <UUID>`, uno por pulsación | `{ "alertId": "mj5x…", "merged": false, "notice": "SENT", "notifiedPeople": 3, "simulated": true }` |
| `GET /elders/{elderId}/alerts` | ADMIN, FAMILY, NURSE | — | `{ "alerts": [ { "alertId": "mj5x…-u", "kind": "UNCONFIRMED", "state": "OPEN", "dueAt": "…", "pendingDoses": 1, "openedAt": "…", "seenBy": [], "ackedBy": null } ] }` |
| `PUT /me/checkins/{yyyy-mm-dd}` (0.11.0) | Adulto mayor | `{ "answers": { "q1": "GOOD", "q2": "YES", "q3": "NO" } }`. Solo hoy o ayer, día local suyo | `{ "date": "2026-12-15", "answers": { … }, "questionsVersion": 1, "receivedAt": "…" }` |
| `GET /elders/{elderId}/checkins?from=&to=` (0.11.0) | Adulto mayor; ADMIN, FAMILY, NURSE con consentimiento | Máximo 31 días | `{ "timeZone": "America/Bogota", "today": "2026-12-15", "checkins": [ … ] }`. Un día sin responder no aparece |
| `PUT /me/heartbeat` (0.12.0) | Adulto mayor | `{ "deviceId": "<el de PUT /devices>", "notifPermission": "GRANTED" }` o `"DENIED"` | `204`, sin cuerpo |
| `PUT /elders/{elderId}/alerts/{alertId}` | ADMIN, FAMILY, NURSE | `{ "status": "SEEN" }` o `{ "status": "ACKED" }` | La misma alerta, con `"state": "ACKED"` y `"ackedBy": { "userId", "displayName", "linkRole", "at" }` |

**No hay códigos de error nuevos:** todas usan los que la app ya conoce. Lo nuevo es `notice`, que llega con `200`.

| Respuesta | Dónde | Qué hace la app |
|---|---|---|
| `200`, `notice: SENT` | ayuda | "Aviso enviado a N personas". Nunca "recibido" ni "ya vienen" |
| `200`, `notice: PENDING` | ayuda | El envío falló y se reintenta. Ofrecer llamar por teléfono |
| `200`, `notice: NO_DEVICES` | ayuda | Nadie tiene un celular registrado. Ofrecer llamar |
| `200`, `notice: NO_CONSENT` | ayuda | Quedó registrada, pero no se avisa a nadie. Ofrecer llamar, y aceptar el consentimiento |
| `400 INVALID_BODY` | marcar | Error de la app: `status` solo admite `SEEN` o `ACKED`. No reintentar |
| `401` | todas | Renovar el token y repetir una vez |
| `403 CONSENT_PENDING` | alertas | Decir que falta que el adulto mayor acepte compartir sus datos. Vaciar las alertas guardadas en el celular |
| `403 ROLE_NOT_ALLOWED` | ayuda | Es una cuenta de cuidador, o el cliente equivocado: ocultar el botón |
| `404 NOT_FOUND` | alertas | Ya no hay vínculo, o la alerta no existe. Volver a `GET /me` y quitar a esa persona si no aparece |
| `409 CONFLICT`, `429`, `5xx` o sin red | todas | Reintentar con espera. En la ayuda, con el **mismo** `Idempotency-Key`, y ofrecer llamar sin esperar al reintento |

**Chequeo diario (contrato 0.11.0, versión `560c36f`, en dev desde el 2026-12-15 y en verde):**

- `q1` "¿Cómo te sientes hoy?": `GOOD` Bien, `FAIR` Regular, `BAD` Mal. `q2` "¿Ya comiste algo?": `YES` Sí, `NOT_YET` Todavía no. `q3` "¿Quieres que te
  llamen?": `YES` o `NO`. Se muestran tal cual, sin puntajes, colores de gravedad ni consejos.
- `q3: YES` abre una alerta `kind: CALL` (una por día, con `checkinDate`) y avisa al ADMIN. Las demás respuestas no avisan a nadie.
- Sin red: guardar la respuesta con su fecha y reintentar. Si ya pasó más de un día, llega `400 INVALID_BODY`: descartarla.
- **Recordatorio:** el ADMIN fija `checkinTime` ("09:30", o `null` para apagarlo) con `PUT /elders/{elderId}/profile`; el celular del adulto mayor lo lee en
  `GET /me` y programa un aviso local. No sale ningún push.

**Latido (contrato 0.12.0 a 0.14.0, versión `66df609`, en dev desde el 2026-12-15 y en verde):**

- Lo envía la app del adulto mayor al iniciar sesión, al abrirse, al volver a primer plano y **cada 6 horas** en segundo plano (sin garantía: lo decide el
  sistema). Si el permiso de avisos no se ha pedido o está apagado, `DENIED`. Sin ubicación ni batería: con un campo de más, `400`.
- Registrar primero el celular con `PUT /devices/{deviceId}`: el latido de uno que no sea el activo da `204`, pero no cuenta.
- `GET /elders/{elderId}` añade, **solo para el ADMIN**: `lastSeenAt` y `notifPermission` (con consentimiento), y `sessionExpiresAt` (siempre).

**Tipos de alerta.** En la pantalla de bloqueo, todos salen con el mismo texto genérico. Este es el texto propuesto dentro de la app:

| `kind` | Quién la ve y a quién avisa | Dentro de la app |
|---|---|---|
| `UNCONFIRMED`, `HELP` | Como en la 0.10.0 | Como en la 0.10.0 |
| `CALL` | La ven los tres; avisa al ADMIN | "Pidió que lo llamen" |
| `PERMISSION` | La ven los tres; avisa al ADMIN, una vez por cambio | "Su celular tiene apagadas las notificaciones: no sonará ningún recordatorio" |
| `SILENCE` (`lastSeenAt`) | La ven los tres; avisa al ADMIN a las 24 h y, si en 60 min nadie la atiende, a FAMILY y NURSE. De 22:00 a 07:00 espera a las 07:00 | "El celular no se comunica desde ayer a las 18:40". **Nunca** decir que a la persona le pasó algo |
| `SESSION_EXPIRING` (`sessionExpiresAt`) | Solo el ADMIN, 30, 7 y 1 día antes, también sin consentimiento | "La sesión de su celular vence el 15 de diciembre. Vuelve a iniciarla con una contraseña temporal" |

- **`DEVICE_LOST` (contrato 0.20.0):** solo el ADMIN, una vez. El único celular del adulto mayor ya no admite avisos, casi siempre porque se desinstaló la app. Texto propuesto: "Su
  celular ya no recibe avisos. Abre BUDDY en su teléfono". `GET /elders/{elderId}` trae entonces `activeDevice: null`. Al registrar un celular queda `RESOLVED`.
- `state: RESOLVED` si ya no hace falta: volvió a comunicarse, encendió las notificaciones o inició sesión otra vez.
- Sin consentimiento, `GET /elders/{elderId}/alerts` sigue dando `403`, también al ADMIN. El aviso de la sesión le llega igual: mostrarle
  `sessionExpiresAt` de `GET /elders/{elderId}`.

**Contacto de confianza (contrato 0.21.0).** Una persona de fuera de la app: la escribe el ADMIN y la acepta el adulto mayor. Nadie más la ve (`404`).

| Ruta | Quién | Petición | Respuesta |
|---|---|---|---|
| `GET /elders/{elderId}/trusted-contact` | ADMIN y adulto mayor | — | `{ "contact": null }` o `{ "contact": { "contactId": "…", "name": "…", "phone": "+57…", "version": 1, "updatedAt": "…", "consent": "PENDING" } }` |
| `PUT /elders/{elderId}/trusted-contact` | ADMIN | `{ "name": "…", "phone": "+57…", "version": 1 }`. Al crear, sin `version` | Como el `GET` |
| `DELETE /elders/{elderId}/trusted-contact` | ADMIN | — | `204` |
| `PUT /me/consents/TRUSTED_CONTACT` | Adulto mayor | `{ "textVersion": "…", "contactId": "<el que vio>" }` | `200`; `409 VERSION_CONFLICT` si el ADMIN lo cambió: volver a leerlo y mostrarlo |
| `DELETE /me/consents/TRUSTED_CONTACT` | Adulto mayor | — | `204` |

- Cambiar el nombre o el teléfono lo devuelve a `PENDING`: el adulto mayor lo acepta otra vez.
- **A ese contacto todavía no se le avisa.** A los 5 min de una ayuda sin atender se registra un aviso simulado. La app no debe prometer que se le llamará.

**Existencias (contrato 0.15.0), citas y resumen del día (0.16.0). Plan PLUS o más del ADMIN; si no, `403 PLAN_REQUIRED`:**

| Ruta | Quién | Petición | Respuesta `200` (resumida) |
|---|---|---|---|
| `PUT /elders/{elderId}/medications/{medId}/stock` | ADMIN | `{ "quantity": 30, "alertDays": 5, "version": 2 }`. La primera vez, sin `version`. `quantity: null` deja de contar (`204`) | `{ "quantity": 30, "alertDays": 5, "countedAt": "…", "version": 3 }` |
| `GET /elders/{elderId}/medications` (añade `stock`) | Como antes | — | Cada medicamento que se cuenta trae `"stock": { "quantity": 29, "alertDays": 5, "daysLeft": 14, "countedAt": "…", "version": 4 }` |
| `GET /elders/{elderId}/appointments` | ADMIN; los demás y el adulto mayor, con consentimiento | — | `{ "timeZone": "…", "today": "…", "appointments": [ { "apptId": "…", "title": "…", "localDate": "2026-12-20", "localTime": "10:00", "reminderMin": 60, "startsAt": "…", "version": 1 } ] }` |
| `PUT /elders/{elderId}/appointments/{apptId}` | ADMIN | `{ "title": "…", "localDate": "2026-12-20", "localTime": "10:00", "place": "…", "notes": "…", "reminderMin": 60 }` (`null` = sin recordatorio) | La cita |
| `DELETE /elders/{elderId}/appointments/{apptId}` | ADMIN | — | `204` |
| `GET /elders/{elderId}/summary?date=YYYY-MM-DD` | ADMIN con consentimiento | Hoy si falta `date`; hasta 90 días atrás | `{ "date": "…", "doses": { "total": 4, "taken": 2, "skipped": 0, "unconfirmed": 1, "upcoming": 1 }, "checkin": { … }, "lastSeenAt": "…" }` |

- **Existencias:** `quantity` va en la unidad de la dosis (`doseUnit`). Cada toma marcada la baja sola; deshacerla la devuelve. Por eso `version` cambia a
  menudo: con `409 VERSION_CONFLICT`, releer la lista y volver a mostrar la cantidad. Una toma marcada sin red antes de la última cuenta no descuenta.
- `daysLeft: null` = pausado o sin horarios vigentes. Texto propuesto: "Alcanza para 14 días". No decir "compre" ni cuánto.
- **Alerta nueva `LOW_STOCK`**, solo para el ADMIN, a las 09:00 del adulto mayor: "Quedan pocas existencias" y los medicamentos de `medIds`. Queda `RESOLVED` cuando
  vuelve a contar. Avisa una vez por cuenta.
- **Citas:** la app genera el UUID, como en los medicamentos, con las mismas reglas de `version`. El aviso lo envía el servidor al adulto mayor y al ADMIN
  (`type: APPOINTMENT`, con `apptId`): no programar otro local. En dev es simulado: no llega a ningún celular.
- **Resumen:** `unconfirmed` se muestra "sin confirmar", nunca "no se la tomó". Texto propuesto: "2 de 4 confirmadas, 1 sin confirmar". Sin colores de gravedad.

**Plan de la cuenta (contrato 0.18.0). `GET /me/entitlements`:**

`{ "plan": "PLUS", "validUntil": "2027-01-15T00:00:00.000Z", "features": { "reminders": true, "stock_control": true, "nurse": false, … } }`

- Sirve para decidir qué mostrar. El servidor lo vuelve a comprobar en cada ruta: ante `403 PLAN_REQUIRED`, volver a leerlo.
- `reminders`, `confirm`, `help_button` y `unconfirmed_alert` son siempre `true`: nunca esconderlas ni ofrecer un plan al usarlas.
- El plan que cuenta es el del ADMIN del adulto mayor. A FAMILY y NURSE la respuesta les da su propio plan, que no cambia lo que ven de esa persona.
- El adulto mayor recibe el plan de su ADMIN, sin `validUntil`. No mostrarle precios ni ofertas.
- Todavía no se puede comprar: no hay pagos conectados.
- **`limits` (contrato 0.19.0):** `{ "elders": 3, "family": 5, "nurses": 2 }`. Adultos mayores por cuenta; familiares y enfermeras por adulto mayor. No copiar los números en la app: pueden cambiar.
- **`409 PLAN_LIMIT_REACHED`** al crear un adulto mayor o una invitación: el plan sí incluye la función, pero ya llegó a su tope. Las invitaciones sin canjear cuentan; revocar una libera el sitio.

**Nombre en el aviso de ayuda (contrato 0.19.0). `helpFirstName` en `PUT /elders/{elderId}/profile`, solo el ADMIN:**

- Con `"Luis"`, el aviso dice "Luis te pide ayuda en BUDDY". Con `null`, como nace, "Te piden ayuda en BUDDY". Ningún otro aviso lleva nombre.
- Solo letras, espacios, guion y apóstrofo; máximo 20. Cifras, corchetes o emoji: `400`. Se puede proponer la primera palabra del nombre, pero que el ADMIN la revise ("Don Luis").
- Advertirle de que se verá en la pantalla bloqueada de todos los cuidadores. El valor actual viene en `GET /elders/{elderId}`, solo para el ADMIN.

**Borrar la cuenta y exportar los datos (contrato 0.17.0). Todos los planes:**

| Ruta | Quién | Respuesta |
|---|---|---|
| `DELETE /me` | Cuidador o adulto mayor | `200 { "deletionAt": "2026-12-22T15:00:00.000Z" }`. Si es ADMIN de alguien, `409 PRIMARY_OF_ELDER` |
| `DELETE /me/deletion` | Cuidador o adulto mayor | `204`: cancelado |
| `DELETE /elders/{elderId}` | ADMIN | `200 { "deletionAt": "…" }` |
| `DELETE /elders/{elderId}/deletion` | ADMIN | `204`: cancelado. `403 ROLE_NOT_ALLOWED` si lo pidió la propia persona |
| `GET /me/export` | Cuidador o adulto mayor | Archivo JSON. Máximo 3 al día; después, `429` |
| `GET /elders/{elderId}/export` | ADMIN con consentimiento | Archivo JSON, con el mismo límite |

- **Plazo de 7 días.** Hasta `deletionAt` todo sigue igual, también los avisos, y se puede cancelar. `GET /me` y `GET /elders/{elderId}` traen `deletionAt` (`null` si
  no hay nada pendiente): mostrarlo siempre, con el botón de cancelar a quien pueda.
- **`PRIMARY_OF_ELDER`:** ofrecer las dos salidas: traspasar (`PUT /elders/{elderId}/primary`) o borrar también a la persona que cuida. No reintentar.
- **El adulto mayor** puede pedir el borrado de su cuenta y cancelar el que pidió su ADMIN. Si su ADMIN lo pidió, mostrárselo al abrir la app.
- **Antes de confirmar el borrado del adulto mayor,** pedir doble confirmación y decir que perderá los recordatorios y que no se puede deshacer después de la fecha.
- **Al borrar una cuenta con suscripción,** decir que eso no la cancela en la tienda.
- Después de la fecha, la sesión deja de servir: `403 PROFILE_NOT_FOUND` y Cognito rechaza la renovación. Borrar los tokens y volver al inicio.
- Quien se registró pero nunca creó su perfil recibe `403 PROFILE_NOT_FOUND`: llamar antes `PUT /me`.
- **Exportar:** guardar el archivo donde elija la persona; son datos de salud. No dejar copia en la caché de la app.

**Alertas de tipo desconocido:** habrá más valores de `kind`. La app debe mostrar los que no conozca como una alerta genérica, nunca fallar.

**Después de recuperar la contraseña, cerrar todas las sesiones.** Vale para la app y para cualquier otro cliente, por ejemplo la web:

1. `ConfirmForgotPassword` con el código y la contraseña nueva;
2. entrar con la contraseña nueva;
3. `GlobalSignOut`;
4. volver a entrar, porque el paso 3 cierra también esa sesión.

Sin el paso 3, las sesiones abiertas antes siguen vivas hasta 30 días (medido el 2026-12-15). El acceso ya emitido vale hasta 60 min aunque se cierren.

**En dev no sale ningún aviso real** (`simulated: true`), y las alertas de dosis solo aparecen mientras se prueba. La ayuda funciona siempre.

## Conexión

| Dato | Valor |
|---|---|
| URL base | `https://qyvc1vzhmi.execute-api.us-east-2.amazonaws.com` |
| Región | `us-east-2` |
| User pool de Cognito | `us-east-2_seBmtRR9M` |
| App client de cuidadores (público, sin secreto) | `34s7klo8s44oh61ji5s5kudbe` |
| App client de adultos mayores (público, sin secreto) | `6n8me5ekg4cbttih5i749tqsa7`. Solo SRP. Refresh de 365 días con rotación (ver Autenticación). |

Si el stack se recrea, la URL cambia: la fuente de verdad es la salida `ApiUrl` del stack `buddy-dev`.
Sin CORS: la API es para la app nativa, no para un navegador.


## Autenticación (flujo completo para la app)

Medido en dev el 2026-12-11 con usuarios `[PRUEBA]` (`scripts/medir-sesion-dev.ts`), salvo lo marcado "según documentación".

### Reglas comunes

- Rutas protegidas: cabecera `Authorization: Bearer <access token>`. Solo el **access token** (`token_use=access`);
  el ID token da `401`.
- El access token dura **60 minutos** en los dos clientes.
- Cada rol entra por **su** cliente. Si no coinciden, todas las rutas responden `403 ROLE_NOT_ALLOWED`: la app debe
  cerrar sesión y volver a la pantalla de inicio del rol correcto.
- Los errores de Cognito se distinguen por el **nombre** de la excepción (`err.name`), nunca por el texto.
- Ningún token se guarda fuera de SecureStore ni se manda a logs, analítica o reportes de errores.

### Cuidadores: cliente `34s7klo8s44oh61ji5s5kudbe`

1. **Inicio:** `InitiateAuth` con `USER_AUTH` (`USERNAME`, `PASSWORD`, `PREFERRED_CHALLENGE=PASSWORD`) o SRP
   (`USER_SRP_AUTH` + `PASSWORD_VERIFIER`). `USER_PASSWORD_AUTH` no está habilitado.
2. **Sin perfil en BUDDY:** `GET /me` → `403 PROFILE_NOT_FOUND`. La app llama `PUT /me` (o canjea una invitación con
   `displayName`: `POST /invites/redeem`).
3. **Renovación:** `InitiateAuth` con `REFRESH_TOKEN_AUTH`. Sin rotación: el refresh no cambia y dura **30 días** desde
   el inicio.

4. **Registro** (probado en dev el 2026-12-15): `SignUp` → código por correo → `ConfirmSignUp` → entrar → `PUT /me`. Antes de confirmar, entrar da
   `UserNotConfirmedException`. Un registro no permitido da `UserLambdaValidationException`. En dev, solo con correos de Samuel o Laura.
5. **Recuperar la contraseña** (probado en dev el 2026-12-15): `ForgotPassword` → código → `ConfirmForgotPassword` → entrar con la nueva →
   **`GlobalSignOut`** → entrar otra vez. El cierre global no es opcional: recuperar **no** cierra las sesiones abiertas antes. Los access token ya
   emitidos siguen valiendo hasta 60 min.

### Adultos mayores: cliente `6n8me5ekg4cbttih5i749tqsa7`

Solo SRP. Refresh de **365 días** con rotación y gracia de **60 s**. El usuario es `<loginId>@elder.buddy.invalid` (la app
pide solo el `loginId` de 10 caracteres y añade el dominio).

1. **Primer inicio (lo hace el cuidador en el celular del adulto mayor):** `InitiateAuth` `USER_SRP_AUTH` con `SRP_A` →
   reto `PASSWORD_VERIFIER` → `RespondToAuthChallenge`. Como la contraseña es temporal, la respuesta es el reto
   **`NEW_PASSWORD_REQUIRED`**, no tokens: la app pide una contraseña nueva y responde `RespondToAuthChallenge`
   (`ChallengeName=NEW_PASSWORD_REQUIRED`, `Session` del paso anterior, `USERNAME`, `NEW_PASSWORD`). La sesión del reto
   dura **3 minutos** (`AuthSessionValidity=3`): si se pasa, se empieza de nuevo. La contraseña temporal vence a las
   **24 h**; después solo el ADMIN puede emitir otra (`POST /elders/{id}/temporary-password`).
2. **Guardar** el access y el refresh en SecureStore.
3. **Renovación:** `GetTokensFromRefreshToken` (`ClientId`, `RefreshToken`). **No** `REFRESH_TOKEN_AUTH`: con rotación
   no está permitido. Cada renovación devuelve access, ID **y un refresh nuevo**. La app debe:
   - guardar el refresh nuevo **antes** de usar el access nuevo;
   - hacer **una sola renovación a la vez** (cola o candado): si dos piden a la vez con el mismo refresh, la segunda
     emite otro refresh y **anula el de la primera** (medido, ver abajo). Guardar siempre el último recibido;
   - renovar unos minutos antes de que venza el access (`exp`), o al recibir `401` de la API, y reintentar la petición una vez.
4. **Caducidad a los 365 días:** la rotación **no** alarga la sesión. Cada refresh nuevo vale solo lo que le queda al
   primero: la sesión termina 365 días después del primer inicio, rote las veces que rote (según documentación:
   [refresh tokens](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-refresh-token.html)).
   Ese día `GetTokensFromRefreshToken` falla y hace falta un inicio nuevo, que el adulto mayor no sabe hacer solo: ver el
   plan de aviso al ADMIN en `docs/plan-etapa3-aviso-365.md`.
5. **Contraseña temporal nueva** (`POST /elders/{id}/temporary-password`, la pide el ADMIN): cierra todas las sesiones
   del adulto mayor (`AdminUserGlobalSignOut`). **Tras emitir `temporary-password`, un access token ya emitido puede servir
   hasta 60 min; el refresh queda revocado al instante.** No medido: corte exacto a los 60 min (lo hace el autorizador JWT por
   `exp`). Medido: a los 46,2 min seguía sirviendo. La app vuelve a la pantalla de inicio en cuanto falle la renovación.

### Errores y qué hace la app

| Dónde | Error | Qué pasó | Qué hace la app |
|---|---|---|---|
| API | `401` (con o sin `code`) | access vencido, inválido o ID token | renovar una vez y reintentar; si la renovación falla, a inicio |
| API | `403 PROFILE_NOT_FOUND` | cuidador sin perfil | `PUT /me` o canje con `displayName` |
| API | `403 ROLE_NOT_ALLOWED` | rol y cliente no coinciden | cerrar sesión; inicio del rol correcto |
| API | `429` | límite de la API, de la cuenta (120 por minuto) o de una ruta | esperar lo que diga `Retry-After`, o 5 s si no viene, sin bucle |
| Renovación | `RefreshTokenReuseException` | se usó un refresh ya rotado fuera de la gracia, o se perdió el último | borrar tokens; a inicio (el adulto mayor necesita al cuidador) |
| Renovación | `NotAuthorizedException` | refresh revocado (contraseña temporal, cierre global) o vencido (365 d / 30 d) | borrar tokens; a inicio |
| Inicio | `NotAuthorizedException` | contraseña o usuario incorrectos (el cliente no revela si el usuario existe), contraseña temporal vencida, o sesión del reto vencida | mensaje genérico; si es el adulto mayor, pedir al ADMIN una contraseña temporal nueva |
| Inicio | `InvalidPasswordException` | la contraseña nueva no cumple la política | pedir otra |
| Inicio / renovación | `TooManyRequestsException`, `LimitExceededException` | límites de Cognito | esperar con retroceso |
| Red | sin respuesta | — | reintentar con retroceso; **nunca** borrar tokens por un error de red |

Solo `RefreshTokenReuseException` y el texto de `Access Token has been revoked` se vieron en dev; el resto de nombres
salen de la referencia de la API de Cognito y no se provocaron.

### Medición en dev (2026-12-11)

**Gracia de 60 s** (cliente de adultos mayores; cada experimento con su propia sesión):

| Experimento | Resultado |
|---|---|
| Rotar R0 → R1 y reusar R0 cada 5 s | R0 sirvió hasta los **57,6 s**; a los **62,8 s** ya daba `RefreshTokenReuseException` (primera corrida: 57,9 s y 63,2 s) |
| Control: rotar y no tocar R0 | R1 sirve a los 70 s |
| Reusar R0 **una** vez a los 10 s (dentro de la gracia) | devuelve R2; **R1 queda anulado** (`RefreshTokenReuseException`), R2 sirve |
| Reusar R0 a los 65 s (fuera de la gracia) | falla R0; **R1 sigue sirviendo** (no se revoca la sesión entera) |

Conclusión: la gracia es de ~60 s y sirve para reintentar una renovación cuya respuesta se perdió. Pero el refresh
que vale es siempre el **último emitido**: un reintento dentro de la gracia anula el que devolvió el intento anterior.

**Access token tras `temporary-password`** (dos corridas, las dos cortadas por falta de memoria del equipo; **ninguna llegó a los 60 min**):

- En el instante: `GET /me` con el access anterior → **200**. Cognito `GetUser` con ese mismo access → `NotAuthorizedException: Access Token has been revoked`. El refresh → rechazado.
- 2026-12-11 (21:19Z a 21:57Z): a los 37 min, último sondeo, `GET /me` → **200**, sin ningún fallo.
- 2026-12-13 (16:55Z a 17:41Z): mismo resultado en el instante, y a los **46,2 min**, último sondeo, `GET /me` → **200**. 91 sondeos, uno cada 30 s, sin ningún fallo.
- **Conclusión:** el autorizador de API Gateway valida firma y `exp`, pero no consulta la revocación. El access emitido antes de `temporary-password` sirve en la API **hasta que vence** (60 min como máximo, por su `exp`; **el corte a los 60 min sigue sin medirse**). Cognito solo corta los refresh. Si hace falta cortarlo antes, habría que comprobar una versión de sesión en DynamoDB en cada petición: decisión de diseño pendiente, no implementada.

## Rutas

| Método y ruta | Auth | Respuestas |
|---|---|---|
| `GET /health` | pública | `200 {"status":"ok","version":"<commit>"}` |
| `GET /me` | access token | `200` perfil, rol, vínculos y, para el adulto mayor, `activeDevice` · `401` · `403 PROFILE_NOT_FOUND` |
| `PUT /me` | access token | `200` perfil · `400 INVALID_BODY` · `401` · `403 ROLE_NOT_ALLOWED` |
| `PUT /devices/{deviceId}` | access token | `204` · `400 INVALID_BODY` / `INVALID_PUSH_TOKEN` · `401` · `403` · `409 DEVICE_LIMIT_REACHED` / `CONFLICT` |
| `DELETE /devices/{deviceId}` | access token | `204` (idempotente) · `400` · `401` · `403` |
| `POST /elders` | access token CAREGIVER + cabecera `Idempotency-Key` | `201` `{elderId, loginId, temporaryPassword}` (solo esta vez, `no-store`) · `200` reintento ya hecho (sin contraseña) · `400` · `403 ROLE_NOT_ALLOWED` / `PLAN_REQUIRED` · `409 PLAN_LIMIT_REACHED` · `409` otra petición con la misma clave · `429 THROTTLED` |
| `GET /elders/{elderId}` | access token, vinculado | `200` perfil (`loginId` y `activeDevice` solo para el ADMIN) · `404` si no hay vínculo |
| `PUT /elders/{elderId}/profile` | access token, ADMIN | `200` · `400` · `404` |
| `POST /elders/{elderId}/temporary-password` | access token, ADMIN | `200 {temporaryPassword}` (`no-store`, vence en 24 h, cierra las sesiones del adulto mayor) · `404` · `429` |
| `GET`/`PUT`/`DELETE /me/consents/CARE_DATA` | access token del **adulto mayor** | `200` / `200` (`{textVersion}`) / `204` · `403 ROLE_NOT_ALLOWED` si no es ELDER · `404` otro tipo |
| `POST /elders/{elderId}/invites` | ADMIN | `201 {inviteId, code, kind, expiresAt}` (código solo esta vez, `no-store`, 30 min) · `400` · `403 PLAN_REQUIRED` · `404` · `409 PLAN_LIMIT_REACHED` / `INVITE_LIMIT_REACHED` |
| `GET /elders/{elderId}/invites` | ADMIN | `200 {invites: [{inviteId, kind, createdAt, expiresAt}]}` (vigentes, sin código) · `404` |
| `DELETE /elders/{elderId}/invites/{inviteId}` | ADMIN | `204` (idempotente) · `404` |
| `POST /invites/redeem` | cuidador (cliente de cuidadores) | `200 {elderId, linkRole}` · `400` (falta `displayName` sin perfil) · `403 ROLE_NOT_ALLOWED` / `PLAN_REQUIRED` · `404 INVITE_INVALID` · `409` ya vinculado · `429 THROTTLED` |
| `GET /elders/{elderId}/links` | ADMIN | `200 {links: [{caregiverId, displayName, linkRole, isPrimary, status, escalationOrder}]}` · `404` |
| `DELETE /elders/{elderId}/links/{caregiverId}` | ADMIN (a otro) o FAMILY/NURSE (a sí mismo) | `204` · `404` · `409` el ADMIN no puede quitarse |
| `PUT /elders/{elderId}/primary` | ADMIN | `204` (él queda FAMILY, el destino ADMIN) · `400` · `404` destino no es FAMILY/NURSE activo |
| `GET /elders/{elderId}/medications` | ADMIN; adulto mayor, FAMILY y NURSE con consentimiento | `200 {configVersion, timeZone, medications: [{…, schedules: […]}]}` · `403 CONSENT_PENDING` · `404` |
| `PUT /elders/{elderId}/medications/{medId}` | ADMIN | `200` medicamento · `400` · `404` · `409 VERSION_CONFLICT` / `CARE_LIMIT_REACHED` / `CONFLICT` |
| `DELETE /elders/{elderId}/medications/{medId}` | ADMIN | `204` (idempotente, borra también sus horarios) · `400` · `404` · `409 CONFLICT` |
| `PUT /elders/{elderId}/medications/{medId}/schedules/{schedId}` | ADMIN | `200` horario con `appliesFrom` · los mismos errores que el medicamento |
| `DELETE /elders/{elderId}/medications/{medId}/schedules/{schedId}` | ADMIN | `204` (idempotente) · `400` · `404` · `409 CONFLICT` |
| `GET /elders/{elderId}/occurrences?from=YYYY-MM-DD&to=YYYY-MM-DD` | adulto mayor; ADMIN, FAMILY y NURSE con consentimiento | `200 {timeZone, today, occurrences: […]}` · `400` · `403 CONSENT_PENDING` · `404` |
| `PUT /elders/{elderId}/occurrences/{occId}` | adulto mayor; ADMIN y NURSE con consentimiento | `200` la toma · `400` · `403 CONSENT_PENDING` · `404` · `409 VERSION_CONFLICT` / `CONFLICT` |

| `POST /me/help` | access token del **adulto mayor**; cabecera `Idempotency-Key` (UUID, opcional) | `200 {alertId, merged, notice, notifiedPeople, simulated}` · `403 ROLE_NOT_ALLOWED` |
| `GET /elders/{elderId}/alerts` | ADMIN, FAMILY y NURSE con consentimiento | `200 {alerts: […]}` · `403 CONSENT_PENDING` · `404` |
| `PUT /elders/{elderId}/alerts/{alertId}` | ADMIN, FAMILY y NURSE con consentimiento | `200` la alerta · `400` · `403 CONSENT_PENDING` · `404` · `409 CONFLICT` |

- `deviceId`: un UUID que la app genera una vez por instalación.
- Cuerpo de `PUT /devices`: `{"expoPushToken": "...", "platform": "ios"|"android", "appVersion"?: "..."}`.
  Máximo 2 KB, sin campos extra, máximo 10 dispositivos por cuidador. Un **adulto mayor tiene un solo celular**:
  registrar otro borra los anteriores. La respuesta nunca devuelve el token.
- **Invitaciones (entrega C):** el código son 8 caracteres (`ABCD2345`); la app puede mostrarlo como `ABCD-2345` y al
  canjear acepta minúsculas, guiones y espacios. FAMILY exige plan FAMILIAR y NURSE plan SALUD o más (plan del ADMIN). El
  canje cuenta intentos por usuario (10), IP (30) y código (5) cada 30 min, también los fallidos. Quien canjea no ve
  nada del adulto mayor hasta que él acepte el consentimiento (`403 CONSENT_PENDING`).
- Un usuario autenticado en Cognito pero **sin perfil en BUDDY** recibe `403 PROFILE_NOT_FOUND` en todas las rutas protegidas,
  salvo `PUT /me`, que crea su perfil de cuidador.
- Límite del stage: 10 peticiones/s, ráfaga de 20. Por encima, `429`. Por cuenta: 120 por minuto, con `THROTTLED` y `Retry-After`.

## Celular activo del adulto mayor (contrato 0.9.0)

Un adulto mayor tiene un solo celular activo. Al registrar otro, el anterior queda desplazado y se entera por `GET /me`:

```json
{ "role": "ELDER", "activeDevice": { "deviceId": "3f2c…", "registeredAt": "2026-12-13T15:00:00.000Z" } }
```

La app lo revisa en cada apertura y al volver a primer plano, **antes** de programar los avisos locales:

| `activeDevice` | Qué hace la app |
|---|---|
| es este celular | Programa sus avisos como siempre |
| es otro celular | **Cancela sus avisos locales** y muestra "Los recordatorios suenan en otro celular", con "Usar este celular" (`PUT /devices`) y "Seguir sin recordatorios". No se registra sola ni cierra la sesión |
| `null` | Nadie recibe avisos: pide el permiso si falta y se registra |
| sin red | No cambia nada: es preferible un aviso doble que ninguno |

- El celular desplazado puede seguir viendo y marcando tomas.
- **El ADMIN** recibe en `GET /elders/{elderId}` `activeDevice: { platform, registeredAt }`, sin el `deviceId`. Antes del
  consentimiento el campo no viene. `null` significa que ningún celular recibe los avisos.
- `registeredAt` es desde cuándo está activo; abrir la app otra vez no lo cambia.

## Medicamentos y horarios (entrega D, contrato 0.5.0)

**Desplegada en dev el 2026-12-13.** Las 5 rutas ya se pueden llamar.

**Crear y editar son el mismo `PUT`.** La app genera el UUID del medicamento y el de cada horario. Si la red falla, repite la
misma petición: no se crea otro.

```json
PUT /elders/{elderId}/medications/0b6f…
{ "name": "[PRUEBA] Pastilla", "strength": "50 mg", "form": "TABLET", "doseAmount": 1, "doseUnit": "UNIT",
  "instructions": "Con agua", "status": "ACTIVE" }

PUT /elders/{elderId}/medications/0b6f…/schedules/91ac…
{ "times": ["08:00", "20:00"], "daysOfWeek": [0, 1, 2, 3, 4, 5, 6], "startDate": "2026-12-12" }
```

- **`version`:** no enviarla al crear. Al editar, enviar la última que devolvió la API.
- **El `PUT` reemplaza todo.** Un campo opcional que no se envía queda borrado.
- **Pausar y reanudar:** `status` `PAUSED` o `ACTIVE`, con el resto del medicamento.
- **`409 VERSION_CONFLICT`:** otro celular lo cambió. Volver a leer la lista, mostrar el estado actual y dejar que la persona
  decida. **No reintentar a ciegas.** `409 CONFLICT` sí se puede reintentar igual.
- **`404` al editar algo que la app tenía:** otro celular lo borró. Quitarlo de la pantalla. Un id borrado no se reutiliza.
- **`409 CARE_LIMIT_REACHED`:** tope técnico de 100 medicamentos por persona o 10 horarios por medicamento. No depende del
  plan: no ofrecer una mejora de plan.
- **Horas:** son locales del adulto mayor (`timeZone` de la respuesta), no del celular del cuidador.
- **Horario de la app → API:** "cada N horas" se envía como la lista de `times`; la lista vacía de días, como los siete números
  (0 = domingo). La API admite varios horarios por medicamento.
- **Nombres:** la API usa mayúsculas (`TABLET`, `ACTIVE`).
- **Borrador:** antes del consentimiento solo lo ve el ADMIN. Los demás reciben `403 CONSENT_PENDING`, también el adulto mayor.

## Tomas (entrega E, contrato 0.6.0)

**Desplegada en dev el 2026-12-13** (versión 4c0ad06).

```json
GET /elders/{elderId}/occurrences?from=2026-12-13&to=2026-12-19
{ "timeZone": "America/Bogota", "today": "2026-12-13", "occurrences": [
  { "occId": "20261213-0800-0b6f…-91ac…", "medId": "0b6f…", "schedId": "91ac…",
    "localDate": "2026-12-13", "localTime": "08:00", "dueAt": "2026-12-13T13:00:00.000Z", "timeZone": "America/Bogota",
    "name": "[PRUEBA] Pastilla", "strength": "50 mg", "form": "TABLET", "doseAmount": 1, "doseUnit": "UNIT",
    "instructions": "Con agua", "status": "PENDING", "version": 1, "updatedAt": "2026-12-13T12:00:00.000Z" } ] }
```

- **El servidor genera 7 días, contando hoy.** Aparecen al momento de guardar un horario, siempre que haya consentimiento. El
  historial es la misma ruta con otras fechas: hasta 31 días por petición y 90 hacia atrás.
- **Avisos en el celular del adulto mayor:** en cada apertura, pedir las tomas de hoy a hoy + 6, cancelar los avisos locales y
  programar las **64 más cercanas** (límite de iOS) con `dueAt`, nunca con `localTime`. **Límite conocido:** si no abre la app
  después de un cambio, no se entera hasta la etapa 3.
- **"Sin confirmar"** lo calcula la app: `PENDING` con `dueAt` pasado. Nunca mostrarlo como omitida.
- **`appliesFrom`** en la respuesta del `PUT` de un horario: desde qué día rigen las horas nuevas. Si es mañana, decírselo al
  cuidador: hoy ya empezó y sigue con las horas de antes, para no avisar dos veces de la misma dosis.
- **Pausar, borrar o quitar un día** quita las tomas pendientes futuras. Las pasadas siguen en el historial.
- **Consentimiento:** al aceptar aparecen las tomas; al retirarlo, desaparecen las futuras y los demás reciben
  `403 CONSENT_PENDING`, también el ADMIN. La app del adulto mayor debe cancelar entonces sus avisos locales.
- **Cambiar la `timeZone`** del adulto mayor mueve las tomas desde mañana; las de hoy conservan su instante.

**No probado en dev:**

- **Un cambio de hora real** (horario de verano). Solo en pruebas locales, con Nueva York el 2027-03-14 y el 2027-11-07. Bogotá no
  cambia de hora.
- **El borrado automático a los 90 días** (TTL de DynamoDB). Se comprobó que cada toma lleva la fecha de vencimiento correcta, no
  que DynamoDB la borre. Puede tardar unos días después de vencer; la API no deja consultar más de 90 días atrás.

## Marcar una toma (entrega F, contrato 0.8.0)

**Desplegada en dev el 2026-12-13** (versión 4c0ad06; el límite de días, en a8df1b7).

```json
PUT /elders/{elderId}/occurrences/20261213-0800-0b6f…-91ac…
{ "status": "TAKEN", "version": 1, "answeredAt": "2026-12-13T13:04:00.000Z", "deviceId": "5c1e…" }
```

- **`status`:** `TAKEN`, `SKIPPED` o `PENDING` (deshacer). Responde la toma con `answeredAt`, `answeredRole` (`SELF`, `ADMIN`,
  `NURSE`), `answeredClient` (`ELDER_APP`, `CAREGIVER_APP`) y su `version` nueva.
- **Qué días:** las de hoy, aunque falte su hora, y hasta 7 días atrás. "Hoy" es el campo `today` de la lista, no la fecha del
  celular. De mañana en adelante: `400 OCCURRENCE_FUTURE_DAY` y nada cambia. La app no debe mostrar los botones en esas tomas. Si
  llega este error, quitar la respuesta de la cola y avisar; no reintentar.
- **Sin red:** guardar en el celular la respuesta con su hora y enviarla al volver, con `answeredAt`. Entra aunque el cuidador
  haya editado o cancelado la toma mientras tanto: la primera respuesta nunca se pierde. Hasta 7 días hacia atrás.
- **Repetir la misma petición** responde `200` sin cambiar nada: se puede reintentar siempre.
- **`409 VERSION_CONFLICT`:** otra persona ya respondió otra cosa. Volver a leer la toma, mostrarla y preguntar. No reintentar.
- **`deviceId`** es el de `PUT /devices`. Si no está registrado por quien marca, se ignora y la respuesta se guarda igual.
- **FAMILY no puede marcar** (`404`): no mostrarle los botones.
- **Posponer** se queda en el celular: la API no lo guarda.

## Ayuda y alertas (etapa 3, contrato 0.10.0)

**En dev los avisos son simulados: no llega ninguno a ningún celular** (`simulated: true`). La revisión de cada minuto está
apagada salvo durante las pruebas, así que las alertas de dosis no aparecen solas. La ayuda y sus alertas sí funcionan siempre.

```json
POST /me/help      Idempotency-Key: 7d0e…  (sin cuerpo)
{ "alertId": "mj5x…-7d0e…", "merged": false, "notice": "SENT", "notifiedPeople": 3, "simulated": true }

GET /elders/{elderId}/alerts
{ "alerts": [ { "alertId": "mj5x…-u", "kind": "UNCONFIRMED", "openedAt": "2026-12-14T13:30:00.000Z", "dueAt": "2026-12-14T13:00:00.000Z",
  "state": "ACKED", "pendingDoses": 1, "seenBy": [ … ],
  "ackedBy": { "userId": "…", "displayName": "[PRUEBA] Nora", "linkRole": "NURSE", "at": "2026-12-14T13:34:00.000Z" } } ] }

PUT /elders/{elderId}/alerts/{alertId}      { "status": "SEEN" }  o  { "status": "ACKED" }
```

- **Botón de ayuda:** nada lo bloquea. Un UUID nuevo por pulsación; el mismo al reintentar por red. `merged: true` = se sumó a la
  alerta de hace menos de 2 min y no se avisó otra vez.
- **`notice`:** `SENT` significa *enviado*. La app no debe decir "recibido" ni "ya vienen". Con `NO_DEVICES`, `PENDING`, `NO_CONSENT` o sin
  red, ofrecer llamar por teléfono.
- **Cuándo se avisa de una dosis sin respuesta:** según el perfil de alarma de esa persona (`src/shared/alarm.ts`). Con NORMAL, el de quien no elige: 15 min al adulto mayor, 28 al ADMIN (ahí se abre la alerta), 38 a FAMILY y NURSE. Si
  alguien la atiende antes del tercero, ese ya no se envía. Varias tomas a la misma hora son una sola alerta.
- **Al abrir una alerta**, enviar `SEEN`. El botón "Me encargo" envía `ACKED`.
- **Atender no marca la dosis.** `pendingDoses` dice cuántas siguen sin respuesta. Para marcarlas, `PUT …/occurrences/{occId}`.
- **`state`:** `OPEN`, `ACKED` (alguien se encarga) o `RESOLVED` (ya no quedan tomas sin respuesta a esa hora).
- **Datos del push** (cuando sea real): `type` (`REMINDER`, `ALERT`, `HELP`), `noticeId` y, para cuidadores, `elderId` y `alertId`. Descartar un
  `noticeId` repetido.

## Cambios de la entrega A (desplegada el 2026-12-10)

### `GET /me`: `linkRole` sustituye a `permissions`

Cada vínculo deja de traer `permissions` (lista de textos) y trae `linkRole`: `ADMIN` (cuidador principal, uno por
adulto mayor), `FAMILY` o `NURSE`. Los permisos de cada rol los decide el servidor; la app no debe deducir nada de
otra cosa. Si el servidor no reconoce el rol guardado, `linkRole` llega como `null` y ese vínculo no da permisos.
El perfil trae además `locale` (`es` | `en`) y `timeZone` (IANA).

Antes (desplegado hoy):

```json
{
  "userId": "00000000-prueba-cuidador", "role": "CAREGIVER", "displayName": "[PRUEBA] Ana",
  "links": [
    { "otherUserId": "00000000-prueba-adulto", "direction": "CARES_FOR", "status": "ACTIVE",
      "isPrimary": true, "permissions": ["VIEW_ALERTS"] }
  ]
}
```

Después (entrega A):

```json
{
  "userId": "00000000-prueba-cuidador", "role": "CAREGIVER", "displayName": "[PRUEBA] Ana",
  "locale": "es", "timeZone": "America/Bogota",
  "links": [
    { "otherUserId": "00000000-prueba-adulto", "direction": "CARES_FOR", "status": "ACTIVE",
      "isPrimary": true, "linkRole": "ADMIN" }
  ]
}
```

Hoy ningún usuario tiene vínculos (las altas llegan en la entrega B), así que en la práctica `links` sigue vacío.

### `PUT /me` (nueva)

Crea el perfil de cuidador del usuario autenticado, o lo actualiza si ya es cuidador. Es la forma de entrar a BUDDY
después de registrarse en Cognito: antes de llamarla, `GET /me` responde `403 PROFILE_NOT_FOUND`.

```json
{ "displayName": "[PRUEBA] Laura", "locale": "es", "timeZone": "America/Bogota" }
```

- `displayName`: obligatorio, de 1 a 80 caracteres después de quitar espacios a los lados, sin caracteres de control.
- `locale` (`es` | `en`) y `timeZone` (nombre IANA, por ejemplo `America/Bogota` o `UTC`; no `+05:00`): opcionales.
  Al crear, si faltan, quedan `es` y `America/Bogota`. Al actualizar, si faltan, no cambian.
- Sin campos extra (`role`, `userId`, etc. dan `400`): el rol y el usuario los decide el servidor. Máximo 2 KB.
- Respuesta `200`: `{"userId", "role": "CAREGIVER", "displayName", "locale", "timeZone"}`.
- Un adulto mayor recibe `403 ROLE_NOT_ALLOWED`: su perfil lo gestiona su cuidador principal.
- Se puede repetir sin efectos raros: la segunda llamada solo actualiza.

## Qué cliente usa cada rol

Un adulto mayor entra **solo** con el cliente de adultos mayores, y un cuidador **solo** con el de cuidadores. Si no
coinciden, todas las rutas protegidas responden `403 ROLE_NOT_ALLOWED` (`PUT /me` también, aunque no haya perfil).

## Formato de errores

Los errores de la API (los produce la Lambda) siempre tienen esta forma:

```json
{ "code": "PROFILE_NOT_FOUND", "message": "Usuario sin perfil en BUDDY", "requestId": "..." }
```

- Decidir por `code`, nunca por `message` (el texto puede cambiar).
- `requestId` sirve para pedir soporte: con él se encuentra la petición en los logs.
- Códigos actuales: `UNAUTHORIZED`, `PROFILE_NOT_FOUND`, `NOT_FOUND`, `INVALID_BODY`, `INVALID_PUSH_TOKEN`,
  `DEVICE_LIMIT_REACHED`, `CONFLICT`, `ROLE_NOT_ALLOWED`, `CONSENT_PENDING`, `PLAN_REQUIRED`, `PLAN_LIMIT_REACHED`, `THROTTLED`, `INTERNAL`
  (500, sin detalles). Entrega C: `INVITE_INVALID` (404, el mismo para código inexistente, vencido, usado o revocado) e
  `INVITE_LIMIT_REACHED` (409). Entrega D: `VERSION_CONFLICT` y `CARE_LIMIT_REACHED` (409).
  Contrato 0.8.0: `OCCURRENCE_FUTURE_DAY` (400).
- **Excepción:** si falta el token, o es inválido o está vencido, responde API Gateway antes de la Lambda:
  `401` con cuerpo `{"message":"Unauthorized"}`, **sin `code` ni `requestId`**. Lo mismo para el `429` del límite del stage.
  La app debe tratar todo `401` como "volver a iniciar sesión o refrescar el token", tenga `code` o no.
- Recurso ajeno o inexistente: `404 NOT_FOUND` uniforme (no revela si existe).

## Verificado en dev (2026-12-07)

Con un usuario `[PRUEBA]` creado y borrado en la misma prueba, login `USER_AUTH` + `PASSWORD`:

| Petición | Resultado |
|---|---|
| `GET /health` | `200` |
| `GET /me` sin token | `401 {"message":"Unauthorized"}` |
| `GET /me` con ID token | `401 UNAUTHORIZED` |
| `GET /me` con access token, sin perfil | `403 PROFILE_NOT_FOUND` |
| `GET /me` con access token, con perfil `CAREGIVER` | `200` |
