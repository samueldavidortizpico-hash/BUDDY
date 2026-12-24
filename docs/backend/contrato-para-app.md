# Contrato de la API para la app — 1.0.0

Fuente de verdad: [openapi.yaml](openapi.yaml) (esquemas, campos y quién puede cada ruta en `x-authz`). Cambios: [CHANGELOG-contrato.md](CHANGELOG-contrato.md).
Detalle de inicio de sesión, celulares, ayuda y tomas: [api-dev.md](api-dev.md). Esto es el resumen para construir la app.

## Ambientes

`config/app/dev.env` y `config/app/prod.env`: valores públicos (sin secretos), mismos nombres en los dos. **Prod existe desde el 2026-12-21.**

| | Dev | Prod |
|---|---|---|
| API | `https://qyvc1vzhmi.execute-api.us-east-2.amazonaws.com` | `https://b1r41h6kri.execute-api.us-east-2.amazonaws.com` |
| Pool de Cognito (us-east-2) | `us-east-2_seBmtRR9M` | `us-east-2_yqMQF7TJe` |
| Cliente cuidadores | `34s7klo8s44oh61ji5s5kudbe` | `200neqhg4qn7bd3abmgdf2a81a` |
| Cliente adultos mayores | `6n8me5ekg4cbttih5i749tqsa7` | `42fb6vcfsf7fh54902p8jjh2th` |
| `minAppVersion` | 0.1.0 | **1.0.0** (la primera publicada: no bloquea a nadie) |
| Texto vigente de los consentimientos (`textVersion`) | `v1-prueba` | **`piloto-1`** (borrador; se renueva con el texto del abogado: la app verá `needsRenewal`) |
| Avisos push del servidor | Simulados | Simulados (el envío real se enciende aparte) |

Al abrir, la app lee `GET /app-config` (sin sesión): si su versión es menor que `minAppVersion.<ios|android>`, pide actualizar y no sigue.

## Reglas que la app debe respetar

1. **Quién es quién sale del token.** La app nunca manda `userId` propio; el servidor lo toma del access token (`Authorization: Bearer`, nunca el ID token).
   Cuidadores entran por el cliente de cuidadores; adultos mayores, por el suyo (solo SRP). Rol y cliente cruzados: `403 ROLE_NOT_ALLOWED`.
2. **Recurso ajeno = `404 NOT_FOUND`.** Igual que uno que no existe. No mostrar "no tienes permiso".
3. **Decidir por `code`, nunca por `message`.** Un `kind`, `code` o campo desconocido se trata como genérico; nunca se falla por eso.
4. **Consentimiento.** Hasta que el adulto mayor acepta `CARE_DATA` desde su cuenta, FAMILY y NURSE reciben `403 CONSENT_PENDING` y nadie recibe alertas;
   el ADMIN solo prepara borradores. Al aceptar, la app manda `textVersion` y `textHash` (sha256 del texto que mostró) de `GET /app-config`.
   `needsRenewal: true` = el texto cambió: pedirlo otra vez; mientras tanto el consentimiento anterior sigue valiendo.
5. **Tomas.** Marcan el adulto mayor siempre; ADMIN y NURSE con consentimiento; FAMILY solo mira (no mostrarle botones).
   Una toma sin respuesta nunca pasa sola a omitida. Sin red: guardar con `answeredAt` y enviar al volver (hasta 7 días atrás).
   Repetir la misma petición es seguro. `409 VERSION_CONFLICT` = otro respondió otra cosa: releer y preguntar, no reintentar.
   La app no calcula ni sugiere nada sobre dosis: muestra lo que escribió el cuidador.
6. **Planes.** `GET /me/entitlements` solo informa; el servidor decide en cada ruta (`403 PLAN_REQUIRED`, `409 PLAN_LIMIT_REACHED`).
   Recordar, confirmar, ayuda y alertas **nunca** dependen del plan. Al vencer o bajar de plan nada se borra: lo que pasa del tope queda
   pausado (`pausedElderIds`, `paused` en vínculos), los más nuevos primero.
7. **Borrar cuenta.** `DELETE /me` o `DELETE /elders/{id}` (ADMIN) programan el borrado a **7 días**; repetirlo da la misma fecha.
   `DELETE /me/deletion` o `DELETE /elders/{id}/deletion` lo cancelan dentro del plazo. Antes, `GET /me/export` (máximo 3 al día).
8. **Límites.** `429 THROTTLED` trae `Retry-After`: esperar eso (o 5 s) y repetir una vez. Pedir ayuda, confirmar toma y latido no cuentan en el tope por cuenta.
9. **Avisos.** El texto del push es genérico; el detalle se pide a la API con sesión. Estados de entrega: `sent`, `handed_off`, `seen`, `confirmed`.
   En dev el envío es **simulado** (`simulated: true`).
10. **Hora del chequeo diario.** La fija el ADMIN (`checkinTime` en `PUT /elders/{id}/profile`) y el celular del adulto mayor la lee de `GET /me` para agendar su aviso local.
    Mandarla solo si la persona la cambió: `null` la apaga.
11. **Sin CORS.** La API es para la app nativa, no para un navegador.

## Rutas

| Área | Rutas | Quién |
|---|---|---|
| Público | `GET /health`, `GET /app-config` | Cualquiera, sin sesión |
| Mi cuenta | `GET /me`, `PUT /me`, `DELETE /me`, `DELETE /me/deletion`, `GET /me/entitlements`, `GET /me/export` | El dueño |
| Celulares | `PUT /devices/{deviceId}`, `DELETE /devices/{deviceId}` | El dueño |
| Adulto mayor | `POST /elders`, `GET /elders/{id}`, `DELETE /elders/{id}`, `DELETE /elders/{id}/deletion`, `PUT /elders/{id}/profile`, `POST /elders/{id}/temporary-password`, `GET /elders/{id}/export` | ADMIN (lectura del perfil: vinculados con consentimiento) |
| Consentimiento | `GET`, `PUT`, `DELETE /me/consents/{type}` | Solo el adulto mayor |
| Contacto de confianza | `GET`, `PUT`, `DELETE /elders/{id}/trusted-contact` | ADMIN; el adulto mayor lo acepta con su consentimiento |
| Equipo | `POST`, `GET /elders/{id}/invites`, `DELETE /elders/{id}/invites/{inviteId}`, `POST /invites/redeem`, `GET /elders/{id}/links`, `DELETE /elders/{id}/links/{caregiverId}`, `PUT /elders/{id}/primary` | ADMIN; canjear, cualquier cuidador; salirse, uno mismo |
| Medicamentos | `GET /elders/{id}/medications`, `PUT`/`DELETE .../medications/{medId}`, `PUT`/`DELETE .../schedules/{schedId}`, `PUT .../stock` | Escribe el ADMIN; leen los vinculados con consentimiento |
| Tomas | `GET /elders/{id}/occurrences`, `PUT /elders/{id}/occurrences/{occId}` | Regla 5 |
| Citas y resumen | `GET /elders/{id}/appointments`, `PUT`/`DELETE .../appointments/{apptId}`, `GET /elders/{id}/summary` | ADMIN (plan) |
| Ayuda y bienestar | `POST /me/help`, `PUT /me/checkins/{date}`, `PUT /me/heartbeat` | Solo el adulto mayor |
| Alertas | `GET /elders/{id}/alerts`, `PUT /elders/{id}/alerts/{alertId}`, `GET /elders/{id}/checkins` | Vinculados con consentimiento |

## 1.1.0 — qué viene (publicado el 2026-12-23 para que la app empiece; aún sin desplegar)

**Nada de la 1.0.0 cambia ni se quita.** Mientras `GET /app-config` diga `apiVersion` menor que 1.1.0, estas rutas responden `404` y estos campos no vienen.

### A. Catálogo de planes con precio y fidelidad — `GET /app-config` (pública)

```json
{ "apiVersion": "1.1.0",
  "plans": [
    { "plan": "GRATIS",   "price": { "currency": "COP", "monthly": 0,     "annual": 0 },      "features": {}, "limits": {} },
    { "plan": "PLUS",     "price": { "currency": "COP", "monthly": 7000,  "annual": 67200 },  "features": {}, "limits": {} },
    { "plan": "SALUD",    "price": { "currency": "COP", "monthly": 11000, "annual": 105600 }, "features": {}, "limits": {} },
    { "plan": "FAMILIAR", "price": { "currency": "COP", "monthly": 13000, "annual": 124800 }, "features": {}, "limits": {} } ],
  "loyalty": { "paidMonths": 10, "freeMonths": 2 },
  "payments": { "enabled": false } }
```

Fidelidad: 10 meses **seguidos** pagando el plan mensual = los 2 siguientes sin cobro; luego se reanuda el cobro automático. Se puede cancelar en cualquier momento. El plan anual no suma.
`GET /me/entitlements` (cuidador) añade `"billing": { "period": "MONTHLY", "paidInRow": 4, "freeMonthsLeft": 0, "cancelled": false }`; `null` si nunca pagó.
**El cobro sigue apagado**: con `payments.enabled: false` la app muestra precios, pero no vende. Los precios se leen de aquí, nunca escritos en la app.

### B. Perfil de alarma — campo `alarmProfile` del adulto mayor

Viene en `GET /elders/{id}` (vinculados) y `GET /me` (adulto mayor, para programar su alarma local). Lo cambia el ADMIN con `PUT /elders/{id}/profile`.

```json
{ "alarmProfile": { "preset": "NORMAL",
    "rings": [ { "ringMin": 10, "pauseMin": 5 }, { "ringMin": 5, "pauseMin": 5 }, { "ringMin": 3, "pauseMin": 0 } ],
    "elderReminderMin": 15, "caregiverNoticeMin": 28, "teamNoticeMin": 38 } }
```

| `preset` | Suena / pausa (min) | Recordatorio al adulto mayor | Aviso al ADMIN | Aviso a familia y enfermera |
|---|---|---|---|---|
| `NORMAL` (el que hay si nadie elige) | 10 / 5 / 5 / 5 / 3 | 15 | **28** | 38 |
| `SUAVE` | 3 / 10 / 3 / 10 / 3 | 13 | 29 | 39 |
| `INSISTENTE` | 10 / 2 / 8 | 12 | 20 | 30 |
| `CUSTOM` | 1 a 4 toques; `ringMin` 1–15, `pauseMin` 0–15 (el último, 0); total de 10 a 45 min | Al empezar el 2.º toque (con un solo toque, a la mitad) | Al terminar | +10 min |

- Para cambiarlo: `{ "alarmProfile": { "preset": "SUAVE" } }` o `{ "alarmProfile": { "preset": "CUSTOM", "rings": [...] } }`. Los tres `…Min` los calcula el servidor: la app los muestra, no los envía.
- La app programa la alarma local desde `rings`. Al confirmar u omitir la toma, cancela lo que falte.
- El aviso al ADMIN es la alerta `UNCONFIRMED` de siempre. La app la muestra como **"no confirmó la toma"**, con "Ver última posición" (sección D) y "Llamar" (`phone` del perfil). Nunca "emergencia" ni "no se la tomó".

### C. Foto del medicamento o de la caja

La foto sube y baja **directo a un depósito privado** con una URL firmada que vence a los 5 minutos. No se guarda la URL: se pide cada vez.

| Ruta | Quién | Qué hace |
|---|---|---|
| `POST /elders/{id}/medications/{medId}/photo` | ADMIN | `{ "contentType": "image/jpeg", "sizeBytes": 412345 }` → `{ "uploadUrl", "headers", "expiresAt" }`. La app hace `PUT uploadUrl` con esos `headers` **exactos** y el archivo tal cual |
| `GET …/photo` | Vinculados con consentimiento | `{ "url", "contentType", "expiresAt" }`; `404` si no hay |
| `DELETE …/photo` | ADMIN | `204` |

Tipos: `image/jpeg`, `image/png`, `image/webp`. Máximo **1 MB** (la app la reduce antes). Una sola por medicamento: subir otra la reemplaza. Se borra sola al eliminar el medicamento o la cuenta.
`GET /elders/{id}/medications` añade `photoAt` a cada medicamento (`null` = sin foto): sirve para saber si pedirla y si cambió. Si la subida se cortó, la URL de `GET` da 404 del depósito: tratarla como "sin foto".

### D. Última posición conocida, solo cuando se pide

| Ruta | Quién | Qué hace |
|---|---|---|
| `POST /elders/{id}/location/request` | ADMIN (consentimiento `LOCATION`, plan Plus) | `202 { "requestedAt", "expiresAt", "notice" }`. Vale 15 min; repetirla no crea otra. `notice`: `SENT` (enviado, no "recibido"), `NO_DEVICES` o `PENDING`: con estos dos, ofrecer llamar. Máximo 12 al día |
| `GET /elders/{id}/location` | ADMIN; FAMILY con consentimiento; NURSE 404 | `{ "location": { "lat", "lng", "accuracyM", "at", "ageMin" } \| null, "pendingRequest": { "requestedAt", "expiresAt" } \| null }` |
| `PUT /me/location` | Adulto mayor | `{ "lat", "lng", "accuracyM", "at" }` → `204`. Sin una petición abierta: `409 LOCATION_NOT_REQUESTED` |

- El celular del adulto mayor ve la petición en `GET /me` (`locationRequest: { "requestedAt", "expiresAt" } | null`) y recibe un push genérico. Toma **una** posición y la envía. Nada continuo ni en segundo plano.
- Mostrar siempre la antigüedad (`ageMin`) y la precisión: "hace 12 min, ±30 m". Es la última conocida, no dónde está ahora. `null` = "sin posición", nunca un mapa vacío.
- Se guarda solo la última y se borra a los 7 días. Al retirar el consentimiento se borra en el momento.

### E. Consentimientos nuevos — `/me/consents/{type}`

`type` acepta además `LOCATION` y `AI`. Mismo cuerpo que `CARE_DATA` (`textVersion`, `textHash`) y su texto vigente en `GET /app-config`. Cada uno se acepta y se retira por separado; solo los acepta el adulto mayor desde su cuenta.
Sin ellos: `403 LOCATION_CONSENT_PENDING` o `403 AI_CONSENT_PENDING`.

### F. Cuándo está disponible la IA (interacciones y asistente)

`GET /elders/{id}` trae al ADMIN `"ai": { "available": true, "assistant": true, "enabled": false, "consent": "NONE" }` (`consent`: `NONE`, `GRANTED` o `REVOKED`; `assistant: false` = hay interacciones pero no chat). Hacen falta las tres:
`available` (el servidor la tiene abierta para esa cuenta; en prod, **solo cuentas de prueba**), `enabled` (interruptor del ADMIN: `PUT /elders/{id}/profile` con `{ "aiEnabled": true }`) y `consent: "GRANTED"`.
Con `available: false` no se muestra nada de IA. Todo lo demás de BUDDY funciona igual sin ella.

| HTTP | `code` | Qué hace la app |
|---|---|---|
| 403 | `AI_DISABLED` | No está abierta para esta cuenta o el ADMIN la tiene apagada |
| 403 | `AI_CONSENT_PENDING`, `LOCATION_CONSENT_PENDING` | "Esperando que acepte"; no reintentar |
| 403 | `PLAN_REQUIRED` | Plan Salud o Familiar |
| 409 | `LOCATION_NOT_REQUESTED` | Descartar la posición; no reintentar |
| 429 | `THROTTLED` | Tope por persona (`Retry-After`) |
| 503 | `AI_UNAVAILABLE` | "Ahora no se puede revisar. Consulta con tu médico o farmacéutico." **Nunca** mostrarlo como "sin interacciones" |

### G. Revisión de interacciones — `POST /elders/{id}/interactions/checks` (ADMIN)

Cuerpo: `{}` revisa los medicamentos activos; `{ "candidate": "Ibuprofeno" }` añade uno que todavía no se ha guardado.

```json
{ "checkId": "…", "status": "PARTIAL", "checkedAt": "2026-12-23T15:04:00.000Z",
  "notice": "Que no aparezca nada no significa que sea seguro. Consulta con tu médico o farmacéutico antes de cambiar algo.",
  "checked": [
    { "medId": "…", "name": "Coumadin",  "coverage": "LABEL",      "ingredients": ["warfarina"] },
    { "medId": "…", "name": "Dipirona",  "coverage": "NO_LABEL",   "ingredients": ["metamizol sodico"] },
    { "medId": null, "name": "Xyzol",    "coverage": "UNKNOWN",    "ingredients": [] } ],
  "findings": [
    { "findingId": "…", "kind": "INTERACTION",
      "medicines": [ { "medId": "…", "name": "Coumadin" }, { "medId": null, "name": "Ibuprofeno" } ],
      "severity": "NOT_STATED", "section": "DRUG_INTERACTIONS",
      "quote": "…texto literal de la etiqueta, en inglés…",
      "summary": { "text": "…", "mechanism": "…", "by": "AI" },
      "source": { "name": "FDA (openFDA)", "id": "…", "version": "12", "date": "2026-05-01", "url": "https://dailymed.nlm.nih.gov/…", "consultedAt": "…" } } ] }
```

- `status`: `COMPLETE` (hubo etiqueta para todos), `PARTIAL` (alguno sin información) o `UNAVAILABLE` (de ninguno). **Mostrar siempre `notice`** y, con `PARTIAL`/`UNAVAILABLE`, qué medicamentos no se pudieron revisar: "No hay información verificada disponible".
- `coverage`: `LABEL` (revisado), `NO_LABEL` (la fuente no lo tiene), `UNKNOWN` (no reconocimos el nombre) o `FAILED` (no se pudo consultar; reintentar más tarde). Solo `LABEL` cuenta como revisado.
- Lista vacía: "No encontramos avisos en las fuentes consultadas". Prohibido "seguro", "sin riesgo", "todo bien" o un visto verde.
- `kind`: `INTERACTION` o `SAME_INGREDIENT` (dos medicamentos con el mismo principio activo, según el INVIMA).
- `severity` es la **sección de la etiqueta**, no una opinión nuestra: `BOXED_WARNING`, `CONTRAINDICATED`, `WARNING` o `NOT_STATED` ("no indicada por la fuente").
- `summary` puede ser `null`: entonces se muestra la cita y la fuente. Si viene, rotularlo "Resumen hecho con IA".
- Al ver o decidir: `PUT …/interactions/checks/{checkId}` con `{ "action": "SEEN" | "WILL_CONSULT" }` → `204`.

### H. Asistente BUDDY — `POST /elders/{id}/assistant/messages` (ADMIN)

```json
{ "text": "Recuérdale tomar agua 8 veces al día", "history": [ { "role": "user", "text": "Hola" }, { "role": "assistant", "text": "…" } ] }
```
`text` hasta 500 caracteres; `history` opcional, hasta 6 turnos, la guarda la app. Respuesta:

```json
{ "messageId": "…", "kind": "PROPOSAL", "reply": "¿Creo una meta de 8 vasos de agua?",
  "proposals": [ { "proposalId": "…", "status": "OPEN", "expiresAt": "…",
    "action": { "type": "set_water_goal", "glasses": 8, "times": [] },
    "missing": [ { "field": "time", "question": "¿A qué horas?", "quickReplies": ["8:00", "12:00"], "optional": true } ] } ] }
```

- `kind`: `ANSWER` (cómo usar la app), `PROPOSAL`, `REFUSAL` (pregunta médica: remite al médico o farmacéutico) o `URGENT` (muestra 123 y llamar; se contesta sin IA).
- `action` usa **los mismos nombres y campos** de `AssistantAction` de la app. Solo estas: `add_medication`, `add_appointment`, `add_note_for_elder`, `set_water_goal`, `add_meal_reminder`, `set_checkin_time`, `add_activity_goal`. Máximo 3 por mensaje. Nunca cambia, borra ni sugiere dosis: `doseAmount` llega solo si la persona lo escribió.
- **El asistente propone; la app ejecuta.** 1) mostrar la tarjeta; 2) al confirmar, `PUT …/assistant/proposals/{proposalId}` `{ "status": "CONFIRMED" }` → `200` con la acción guardada; 3) la app la ejecuta con las rutas normales (con sus permisos de siempre); 4) "Deshacer" borra con la ruta normal y manda `{ "status": "UNDONE" }`. "No" = `{ "status": "CANCELLED" }`.
  Vence a la hora: confirmar después da `409 CONFLICT`. Repetir el mismo estado es seguro.
- Ejecutar una acción sin que la persona toque "Confirmar" incumple el contrato.


## Errores

Cuerpo: `{ "code": "...", "message": "...", "requestId": "..." }`. Excepción: un `401` o el `429` del stage los da API Gateway, sin `code`.

| HTTP | `code` | Qué hace la app |
|---|---|---|
| 401 | (cualquiera o ninguno) | Renovar el token una vez y repetir; si falla, a inicio de sesión |
| 403 | `PROFILE_NOT_FOUND` | Cuidador sin perfil: `PUT /me` |
| 403 | `ROLE_NOT_ALLOWED` | Cerrar sesión; inicio del rol correcto |
| 403 | `CONSENT_PENDING` | Mostrar "esperando que acepte"; no reintentar |
| 403 | `PLAN_REQUIRED` | Ofrecer el plan; si el adulto mayor está pausado, explicarlo |
| 404 | `NOT_FOUND`, `INVITE_INVALID` | "No existe o no tienes acceso" |
| 400 | `INVALID_BODY`, `INVALID_PUSH_TOKEN`, `OCCURRENCE_FUTURE_DAY` | Error del formulario o de la app; no reintentar |
| 409 | `CONFLICT`, `VERSION_CONFLICT` | Releer y preguntar |
| 409 | `DEVICE_LIMIT_REACHED`, `INVITE_LIMIT_REACHED`, `CARE_LIMIT_REACHED`, `PLAN_LIMIT_REACHED` | Explicar el tope |
| 409 | `PRIMARY_OF_ELDER` | Solo en `DELETE /me`: es el cuidador principal de alguien. Ofrecer traspasarlo (`PUT /elders/{id}/primary`) o borrar antes a ese adulto mayor |
| 413 | — | Cuerpo demasiado grande |
| 429 | `THROTTLED` | Esperar `Retry-After` |
| 500 | `INTERNAL` | Reintentar con espera; dar el `requestId` a soporte |

## Ejemplos

```http
GET /app-config
→ 200 { "apiVersion": "1.0.0", "minAppVersion": { "ios": "0.1.0", "android": "0.1.0" },
        "plans": [{ "plan": "GRATIS", "features": [...], "limits": {...} }, ...],
        "consents": { "CARE_DATA": { "textVersion": "v1-prueba", "sha256": null }, ... }, "payments": { "enabled": false } }

PUT /me/consents/CARE_DATA            (adulto mayor)
{ "textVersion": "v1-prueba", "textHash": "<64 hex>" }
→ 200 { "type": "CARE_DATA", "status": "GRANTED", "textVersion": "v1-prueba", "currentTextVersion": "v1-prueba", "needsRenewal": false, ... }

PUT /elders/{elderId}/occurrences/{occId}
{ "status": "TAKEN", "version": 1, "answeredAt": "2026-12-20T13:04:00.000Z", "deviceId": "5c1e…" }
→ 200 { "status": "TAKEN", "answeredRole": "SELF", "answeredClient": "ELDER_APP", "version": 2, ... }

POST /me/help                          Idempotency-Key: <UUID por pulsación>
→ 200 { "alertId": "…", "merged": false, "notice": "SENT", "notifiedPeople": 3, "simulated": true }

DELETE /me
→ 200 { "deletionAt": "2026-12-27T13:04:00.000Z" }      (cancelable con DELETE /me/deletion; 409 PRIMARY_OF_ELDER si es ADMIN de alguien)
```

Los cuerpos exactos están en `openapi.yaml`; si este archivo y el contrato no coinciden, manda el contrato.
