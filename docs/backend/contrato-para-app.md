# Contrato de la API para la app — 1.0.0

Fuente de verdad: [openapi.yaml](openapi.yaml) (esquemas, campos y quién puede cada ruta en `x-authz`). Cambios: [CHANGELOG-contrato.md](CHANGELOG-contrato.md).
Detalle de inicio de sesión, celulares, ayuda y tomas: [api-dev.md](api-dev.md). Esto es el resumen para construir la app.

## Ambientes

`config/app/dev.env` (valores públicos de dev) y `config/app/prod.env` (vacío hasta que exista prod). Mismos nombres en los dos.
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
10. **Sin CORS.** La API es para la app nativa, no para un navegador.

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
→ 200 { "deletionAt": "2026-12-27T13:04:00.000Z" }      (cancelable con DELETE /me/deletion; 409 si es ADMIN de alguien: traspasar antes)
```

Los cuerpos exactos están en `openapi.yaml`; si este archivo y el contrato no coinciden, manda el contrato.
