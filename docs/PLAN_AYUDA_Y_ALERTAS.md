# Plan de pantallas: pedir ayuda y lista de alertas

2026-12-15. **Solo es un plan: no hay nada implementado.** Sale de leer, sin copiarlo, el contrato 0.10.0 del backend, que todavía
no está confirmado. No se llama a ninguna de estas rutas hasta que Samuel dé el hash del commit. Las pantallas son de Laura; `src/api` es de
Samuel.

## Textos de los avisos (los envía el servidor, tal cual)

| Cuándo | A quién | Título | Texto |
|---|---|---|---|
| 10 min sin respuesta | Adulto mayor | Tienes un recordatorio | Abre BUDDY para verlo. |
| 30 min sin respuesta | Cuidador principal | Tienes una alerta en BUDDY | Abre la app para ver los detalles. |
| 40 min sin respuesta y nadie la atendió | Familiares y enfermera | Tienes una alerta en BUDDY | Abre la app para ver los detalles. |
| Botón de ayuda | Todos los vinculados a la vez | Te piden ayuda en BUDDY | Abre la app ahora. |

La app no los reescribe. No llevan nombres, medicamentos, horas ni datos de salud, ni la palabra "emergencia". Las pantallas de abajo
tampoco nombran el medicamento ("1 toma sin respuesta", nunca cuál) ni usan esa palabra.

## 1. Adulto mayor: botón de ayuda

**Dónde:** el botón "Pedir ayuda" que ya existe abajo en su pantalla (`src/features/elder/screen.tsx`), a todo el ancho y de 72 de alto o
más. Siempre visible, con ícono y texto, rol de botón y etiqueta "Pedir ayuda". Hoy solo guarda la ayuda en ese teléfono.

**Al tocarlo:** un solo toque, sin confirmación. Al instante se abre la hoja, sin esperar a la red, con **llamar por teléfono siempre
a la vista**. Arriba cambia el estado, que el lector de pantalla anuncia:

| Respuesta | Qué dice la hoja |
|---|---|
| Esperando | Avisando a tu familia… |
| `SENT` | Le enviamos un aviso a tu familia. Si no te responden, llama. |
| `SENT` con `merged: true` | Ya le enviamos un aviso a tu familia. Si no te responden, llama. |
| `PENDING` | Todavía no pudimos avisar. Lo seguimos intentando. Llama ahora. |
| `NO_DEVICES` o `NO_CONSENT` | No pudimos avisar a tu familia. Llama ahora. |
| Sin red o error | No hay conexión: nadie recibió tu aviso. Llama ahora. + "Intentar otra vez" |

- **Nunca** "recibido", "ya vienen" ni "tu familia ya sabe": `SENT` solo significa que el servicio de envío lo aceptó.
- Con `simulated: true` (servidor de desarrollo) la hoja dice "[PRUEBA] No salió ningún aviso real".
- Un UUID nuevo por pulsación en `Idempotency-Key`; el mismo al reintentar por red.
- El botón no se apaga ni se limita: pulsarlo otra vez siempre se envía.
- El botón rojo de la hoja dice hoy "Emergencias 123". Propuesta: "Llamar al 123".

## 2. Cuidador: lista de alertas

**Dónde:** "Novedades", que ya se abre desde la campana (`src/app/(caregiver)/alerts.tsx`). Sin pantalla nueva. La enfermera y los
familiares ven la misma lista.

**Cada tarjeta:**

| Tipo | Título | Detalle |
|---|---|---|
| `HELP` | Pidió ayuda | Hora; "Pulsó 3 veces" si fue más de una. Primera acción: **Llamar** |
| `UNCONFIRMED` | 1 toma sin respuesta de las 8:00 a. m. | Hora de la toma y cuántas siguen sin respuesta |

| Estado | Qué se ve | Acción |
|---|---|---|
| `OPEN` | "Nadie la ha atendido" y quién la vio: "La vio Nora, 8:34" | **Me encargo** |
| `ACKED` | "Se encarga Nora, 8:34" | Ninguna |
| `RESOLVED` | "Ya no quedan tomas sin respuesta" | Ninguna |

- **Vista:** se envía `SEEN` al abrir la alerta, no por aparecer en la lista.
- **Atendida:** "Me encargo" envía `ACKED`. Si otra persona llegó antes, la respuesta trae quién fue y se muestra su nombre.
- **Atender no marca la toma.** Si quedan pendientes, una tarjeta `ACKED` lo sigue diciendo: "1 toma sigue sin respuesta".
- Orden del servidor: la más nueva primero, 30 días, 50 como máximo. Las abiertas van arriba.
- El estado nunca va solo por color. Se vuelve a leer al abrir, al volver a la app y al tocar un aviso.

**Estados que no pueden fallar en silencio:**

| Caso | Qué dice |
|---|---|
| Lista vacía | No hay alertas en los últimos 30 días. (No dice "Todo bien") |
| Sin red | No pudimos leer las alertas. Lo que ves es de las 8:10. + "Reintentar" |
| `CONSENT_PENDING` | [Nombre] todavía no acepta compartir sus datos. Mientras tanto no hay alertas. |
| Avisos apagados en este celular | No recibirás alertas en este celular. + "Activar avisos" |

## 3. Orden de trabajo cuando se confirme el 0.10.0

1. Samuel: copia del contrato en un commit aparte; `src/api/alerts.ts` (3 rutas, validadas con `parse.ts`) y sus pruebas.
2. Samuel: se prueba en la pantalla de desarrollo con cuentas [PRUEBA].
3. Laura: la hoja de ayuda y las tarjetas, detrás de una bandera apagada.
4. Se enciende solo con el **envío real** probado en dos celulares. Con el simulado, un adulto mayor creería que avisó a alguien.

**Pruebas mínimas:** cada fila de las tablas; mismo UUID al reintentar y otro al volver a pulsar; que sin red siempre se pueda llamar;
que ningún texto contenga "emergencia", "recibido" ni un nombre de medicamento; lector de pantalla y letra al máximo.

## 4. Lo que falta decidir

1. **A quién llama el adulto mayor.** El contrato trae el teléfono del adulto mayor, pero **no el de sus cuidadores**. Los contactos de hoy
   viven solo en el teléfono donde se crearon: en otro celular la hoja no tendría a quién llamar, salvo al 123. Es lo más
   importante de esta lista.
2. Si las alertas del servidor y las locales conviven en "Novedades" o las locales se apagan al conectar la cuenta. Juntas, una misma toma
   saldría dos veces.
3. Cambiar "Emergencias 123" por "Llamar al 123".
