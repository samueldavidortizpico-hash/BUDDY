# API de desarrollo (buddy-dev) — guía para la app

Entorno **dev** con datos de prueba `[PRUEBA]` solamente. Contrato completo: [openapi.yaml](openapi.yaml).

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
   del adulto mayor (`AdminUserGlobalSignOut`). Su refresh deja de servir **al instante**, pero el access token ya emitido
   **sigue sirviendo en la API hasta que vence** (hasta 60 min; a los 37 min seguía sirviendo, ver Medición). La app vuelve a la pantalla de inicio en
   cuanto falle la renovación.

### Errores y qué hace la app

| Dónde | Error | Qué pasó | Qué hace la app |
|---|---|---|---|
| API | `401` (con o sin `code`) | access vencido, inválido o ID token | renovar una vez y reintentar; si la renovación falla, a inicio |
| API | `403 PROFILE_NOT_FOUND` | cuidador sin perfil | `PUT /me` o canje con `displayName` |
| API | `403 ROLE_NOT_ALLOWED` | rol y cliente no coinciden | cerrar sesión; inicio del rol correcto |
| API | `429` | límite del stage o contador de una ruta | esperar y reintentar más tarde, sin bucle |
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

**Access token tras `temporary-password`** (run 2, 21:19Z a 21:57Z; parada a los 37 min por falta de memoria del equipo; **no** llegó a los 60 min):

- En el instante: `GET /me` con el access anterior → **200**. Cognito `GetUser` con ese mismo access → `NotAuthorizedException: Access Token has been revoked`. El refresh → rechazado.
- A los 37 min (último sondeo, cada 30 s desde el minuto 0): `GET /me` → **200**, sin ningún fallo.
- **Conclusión:** el autorizador de API Gateway valida firma y `exp`, pero no consulta la revocación. El access emitido antes de `temporary-password` sirve en la API **hasta que vence** (60 min como máximo; el corte exacto no se midió). Cognito solo corta los refresh. Si hace falta cortarlo antes, habría que comprobar una versión de sesión en DynamoDB en cada petición: decisión de diseño pendiente, no implementada.

## Rutas

**⚠ Las 5 rutas de `medications` (marcadas "NO DESPLEGADA") todavía no están en dev. No llamarlas.**

| Método y ruta | Auth | Respuestas |
|---|---|---|
| `GET /health` | pública | `200 {"status":"ok","version":"<commit>"}` |
| `GET /me` | access token | `200` perfil, rol y vínculos · `401` · `403 PROFILE_NOT_FOUND` |
| `PUT /me` | access token | `200` perfil · `400 INVALID_BODY` · `401` · `403 ROLE_NOT_ALLOWED` |
| `PUT /devices/{deviceId}` | access token | `204` · `400 INVALID_BODY` / `INVALID_PUSH_TOKEN` · `401` · `403` · `409 DEVICE_LIMIT_REACHED` / `CONFLICT` |
| `DELETE /devices/{deviceId}` | access token | `204` (idempotente) · `400` · `401` · `403` |
| `POST /elders` | access token CAREGIVER + cabecera `Idempotency-Key` | `201` `{elderId, loginId, temporaryPassword}` (solo esta vez, `no-store`) · `200` reintento ya hecho (sin contraseña) · `400` · `403 ROLE_NOT_ALLOWED` / `PLAN_REQUIRED` · `409` otra petición con la misma clave · `429 THROTTLED` |
| `GET /elders/{elderId}` | access token, vinculado | `200` perfil (`loginId` solo para el ADMIN) · `404` si no hay vínculo |
| `PUT /elders/{elderId}/profile` | access token, ADMIN | `200` · `400` · `404` |
| `POST /elders/{elderId}/temporary-password` | access token, ADMIN | `200 {temporaryPassword}` (`no-store`, vence en 24 h, cierra las sesiones del adulto mayor) · `404` · `429` |
| `GET`/`PUT`/`DELETE /me/consents/CARE_DATA` | access token del **adulto mayor** | `200` / `200` (`{textVersion}`) / `204` · `403 ROLE_NOT_ALLOWED` si no es ELDER · `404` otro tipo |
| `POST /elders/{elderId}/invites` | ADMIN | `201 {inviteId, code, kind, expiresAt}` (código solo esta vez, `no-store`, 30 min) · `400` · `403 PLAN_REQUIRED` · `404` · `409 INVITE_LIMIT_REACHED` |
| `GET /elders/{elderId}/invites` | ADMIN | `200 {invites: [{inviteId, kind, createdAt, expiresAt}]}` (vigentes, sin código) · `404` |
| `DELETE /elders/{elderId}/invites/{inviteId}` | ADMIN | `204` (idempotente) · `404` |
| `POST /invites/redeem` | cuidador (cliente de cuidadores) | `200 {elderId, linkRole}` · `400` (falta `displayName` sin perfil) · `403 ROLE_NOT_ALLOWED` / `PLAN_REQUIRED` · `404 INVITE_INVALID` · `409` ya vinculado · `429 THROTTLED` |
| `GET /elders/{elderId}/links` | ADMIN | `200 {links: [{caregiverId, displayName, linkRole, isPrimary, status, escalationOrder}]}` · `404` |
| `DELETE /elders/{elderId}/links/{caregiverId}` | ADMIN (a otro) o FAMILY/NURSE (a sí mismo) | `204` · `404` · `409` el ADMIN no puede quitarse |
| `PUT /elders/{elderId}/primary` | ADMIN | `204` (él queda FAMILY, el destino ADMIN) · `400` · `404` destino no es FAMILY/NURSE activo |
| **NO DESPLEGADA** `GET /elders/{elderId}/medications` | ADMIN; adulto mayor, FAMILY y NURSE con consentimiento | `200 {configVersion, timeZone, medications: [{…, schedules: […]}]}` · `403 CONSENT_PENDING` · `404` |
| **NO DESPLEGADA** `PUT /elders/{elderId}/medications/{medId}` | ADMIN | `200` medicamento · `400` · `404` · `409 VERSION_CONFLICT` / `CARE_LIMIT_REACHED` / `CONFLICT` |
| **NO DESPLEGADA** `DELETE /elders/{elderId}/medications/{medId}` | ADMIN | `204` (idempotente, borra también sus horarios) · `400` · `404` · `409 CONFLICT` |
| **NO DESPLEGADA** `PUT /elders/{elderId}/medications/{medId}/schedules/{schedId}` | ADMIN | `200` horario · los mismos errores que el medicamento |
| **NO DESPLEGADA** `DELETE /elders/{elderId}/medications/{medId}/schedules/{schedId}` | ADMIN | `204` (idempotente) · `400` · `404` · `409 CONFLICT` |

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
- Límite del stage: 10 peticiones/s, ráfaga de 20. Por encima, `429`.

## Medicamentos y horarios (entrega D, contrato 0.5.0)

> **⚠ TODAVÍA NO ESTÁ EN DEV.** Estas 5 rutas están escritas pero sin desplegar: **no las llames todavía**. Hoy API Gateway
> responde `404 {"message":"Not Found"}`, sin `code`. Este aviso se quita al desplegar la entrega D.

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
- **Todavía no hay tomas.** `GET …/occurrences` llega en la entrega E y marcar una toma, en la F. Hasta entonces, la app calcula
  los avisos locales con los horarios.
- **Avisos en el celular del adulto mayor:** al abrir la app, leer `GET …/medications` y reprogramar los avisos locales (máximo
  64 pendientes en iOS). **Límite conocido:** si no abre la app después de un cambio, no se entera hasta la etapa 3.
- **Desde la entrega E:** el servidor genera las tomas de 7 días. La app programa las **64 más cercanas** y reprograma cada vez
  que se abre.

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
  `DEVICE_LIMIT_REACHED`, `CONFLICT`, `ROLE_NOT_ALLOWED`, `CONSENT_PENDING`, `PLAN_REQUIRED`, `THROTTLED`, `INTERNAL`
  (500, sin detalles). Entrega C: `INVITE_INVALID` (404, el mismo para código inexistente, vencido, usado o revocado) e
  `INVITE_LIMIT_REACHED` (409). Entrega D: `VERSION_CONFLICT` y `CARE_LIMIT_REACHED` (409).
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
