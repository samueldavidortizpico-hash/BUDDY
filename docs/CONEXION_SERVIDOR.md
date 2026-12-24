# Conexión al servidor (modo servidor)

Con `EXPO_PUBLIC_BACKEND=aws` (ya en `.env.development` y en EAS `preview`) la app usa el servidor de AWS. El servidor manda; la
base local cifrada es su caché y su cola de envíos. Las pantallas de Laura no se reescribieron: leen la base local, como antes.
Con `local`, todo sigue viviendo en el teléfono.

## Cómo funciona

| Pieza | Archivo | Qué hace |
|---|---|---|
| Cuentas | `src/infrastructure/cognito-auth.ts` | Cognito detrás del mismo contrato que las cuentas locales. Cuidador: correo, código por correo al registrarse, `PUT /me`. Adulto mayor: código de acceso de 10 caracteres y, la primera vez, su contraseña nueva. |
| Traducción | `src/sync/mappers.ts` | Servidor ↔ local, puro. Lo que el servidor no guarda (principio activo, para qué sirve, foto, alergias, condiciones…) queda **solo en el celular donde se escribió**. |
| Cola de envíos | `src/sync/server-sync.ts` | El registro de cambios cifrado. Sin red se guarda y se envía después, en orden. `VERSION_CONFLICT`/`NOT_FOUND`: gana el servidor y se relee. Otro rechazo: se descarta y se dice. Lo que falta enviar no se pisa al releer. |
| Orquestador | `src/sync/index.ts` | Al abrir, al volver, tras cada cambio (1,5 s), cada 5 min. Uno a la vez. Espera creciente o `Retry-After`. |
| Avisos | `src/features/sync/server-notices.tsx` | "Sin conexión, N cambios guardados", "Otra persona cambió algo", "No se pudo guardar", "Falta el consentimiento". Consentimiento del adulto mayor. |
| Recordatorios | `src/reminders` | En el celular del adulto mayor, las tomas se avisan con el instante del servidor; el plan local ya no programa medicamentos (no se duplican). |

La persona creada en el celular recibe el id del servidor al guardarse (`POST /elders`) y todo lo suyo pasa a ese id
(`db.rekeyElder`). Su código de acceso y la contraseña temporal se muestran una vez y no se guardan.

## Fases

| Fase | Qué | Estado |
|---|---|---|
| A | Capa de datos: caché, cola, conflictos, orquestador | Hecha, con pruebas (`src/sync/__tests__`) |
| B | Sesión por rol, perfil, alta del adulto mayor y su acceso, consentimiento | Hecha. **Falta probar en celular** |
| C | Medicamentos con su horario, tomas del servidor, marcar sin red | Hecha. **Falta probar en celular** |
| D | Existencias (`PUT …/stock`, las cuenta y descuenta el servidor) y citas | Hecha (`src/sync`). **Falta probar en celular** |
| E | Resumen del día (`GET …/summary`, tarjeta "Hoy, según BUDDY") e historial de 30 días en la caché | Hecha. **Falta probar en celular** |
| F | Chequeo diario (3 preguntas del servidor), alertas del servidor, contacto de confianza, invitaciones, vínculos y canje de código | Hecha (`src/features/care`). **Falta probar en celular** |

Siguen **solo en este celular**: agua, comidas, actividades, contactos y médico/teléfono/preguntas de las citas. La enfermera
(`nurse`) no tiene sesión de servidor todavía. El botón de ayuda solo existe en el build `development`. Prueba completa con dos
celulares: `docs/PRUEBA_CELULAR.md`.

## Prueba en celular (A–C), iPhone y Android

Con un build `development` o `preview` (servidor dev, datos `[PRUEBA]`):

1. **Registro del cuidador:** crear cuenta → llega el código por correo → entrar. Sin perfil en BUDDY se crea solo.
2. **Alta del adulto mayor:** registrar a la persona → en "Acceso de …" aparece el código y la contraseña temporal (una vez).
   Sin internet: dice que se creará al volver y no se pierde nada.
3. **Primer inicio del adulto mayor** (otro celular): "Soy adulto mayor" → código y temporal → crear contraseña → aceptar
   "¿Compartes tus medicamentos…?".
4. **Medicamento:** el cuidador agrega uno con dos horas → en el celular del adulto mayor aparecen las tomas de hoy y suenan a
   su hora (no dos veces).
5. **Marcar sin red:** modo avión en el celular del adulto mayor → "Lo tomé" → quitar modo avión → el cuidador lo ve confirmado.
6. **Conflicto:** dos celulares de cuidador editan el mismo medicamento → el segundo ve "Otra persona cambió algo antes".
7. **Recuperar contraseña:** código por correo → contraseña nueva → se cierra la sesión en TODOS los celulares.
8. **Dejar de compartir** (Opciones del adulto mayor) → el cuidador ve "Tu familiar aún no acepta compartir…".

Anotar modelo, sistema y resultado de cada paso. Nada de esto se ha probado todavía en un celular real.
