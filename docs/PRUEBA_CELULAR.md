# Prueba con dos celulares

2026-12-21, contrato 1.0.0. Guía para probar BUDDY de punta a punta. **Nada de esto se ha probado todavía en un celular real.**

> Alineada con `buddy-backend/docs/demo-celular.md` (commit `9c09048`, ensayado en el servidor 19/19 el 21-dic). **En dev la corrida
> por minuto está apagada**: sin ella no hay escalamientos (paso 10). Antes de empezar, en `buddy-backend`:
> `AWS_PROFILE=buddy-dev node scripts/tick-dev.ts on` (90 min; al terminar, `off`). Atajo: `scripts/demo-celular.ts` crea la familia
> [PRUEBA] con tomas a +3, +8 y +15 min y la enciende; se limpia con `scripts/demo-celular-limpiar.ts`.

## Antes de empezar

| | |
|---|---|
| **Celular A — hijo (cuidador)** | Android (ideal Samsung o Xiaomi) o iPhone. Correo propio para registrarse |
| **Celular B — adulto mayor** | El otro. Letra grande activada si se puede (prueba el 200 %) |
| **Build** | **`pruebas`**: APK independiente (sin Metro ni túnel) contra el servidor **dev**, con el botón de ayuda y sin herramientas de desarrollo (`eas build --profile pruebas -p android`). `preview` va contra **prod** (existe desde el 21-dic), solo con datos [PRUEBA] |
| **Datos** | Solo [PRUEBA]: "[PRUEBA] Rosa", "[PRUEBA] Losartán 50 mg". Nada real |
| **Avisos push** | En dev el envío es **simulado** (`simulated: true`): no llega ningún push salvo que el backend encienda `push=expo` para estos usuarios (`buddy-backend/docs/envio-real.md`). Los recordatorios locales del celular B sí suenan |
| **Reloj** | Los dos celulares en hora automática y en la misma zona (Bogotá) |

Anotar al inicio: modelo, sistema (Android 14, iOS 18…), versión de BUDDY (Ajustes) y build (pruebas / preview).

## Pasos

| # | Celular | Qué haces | Qué debes ver |
|---|---|---|---|
| 1 | A | Abre BUDDY → crea cuenta con tu correo → escribe el código que llega | Entras al Inicio. Arriba no dice "Todo bien": dice que aún no hay persona registrada |
| 2 | A | Alertas (campana) | Tarjeta "Activa los avisos en este celular" → tócala → permiso del sistema → la tarjeta desaparece |
| 3 | A | Registra a "[PRUEBA] Rosa" | Aparece "Acceso de Rosa" con código de 10 caracteres y contraseña temporal. **Anótalos: se muestran una sola vez** |
| 4 | B | "Soy adulto mayor" → código y temporal → crea contraseña | Pide activar avisos (acéptalo) y pregunta "¿Compartes tus medicamentos con tu familia?" |
| 5 | B | "Sí, compartir con mi familia" | La tarjeta desaparece. Si sale "No se pudo guardar": anotar (puede ser el hash del texto, `docs/backend/README.md`) |
| 6 | A | Agrega "[PRUEBA] Losartán 50 mg", 1 tableta, a 2 y 4 minutos de ahora; existencias: 30 | Se guarda sin aviso amarillo. Si dice "Algunos cambios no se pudieron guardar", el plan no incluye existencias: anotar el plan |
| 7 | B | Espera la primera hora con la app cerrada y la pantalla apagada | La alarma **suena hasta 10 minutos** (perfil Normal) y, si diste el permiso de pantalla completa, enciende la pantalla con "Hora de tu medicamento". Al tocar "Abrir BUDDY y confirmar" se calla |
| 8 | B | "Ya lo tomé" | Mensaje de gracias. En A (desliza para recargar o espera 5 min): la toma confirmada; existencias 29 |
| 9 | B | Modo avión → segunda toma → "Ya lo tomé" → quita modo avión | En B: aviso "Sin conexión… se enviará". En A, al rato: confirmada, con la hora en que la marcó |
| 10 | A | Agrega otra toma a 2 minutos y **no** la marques en B. Espera 30 min | Alerta "Toma sin confirmar de las …" con "Puede que la haya tomado y no lo marcó". Nunca "emergencia". Con push real: aviso en A; al tocarlo abre Alertas |
| 11 | A | "Me encargo" en esa alerta | Pasa a "Atendida por …" |
| 12 | B | Responde la pregunta del día (si no aparece, A pone la hora del chequeo en el perfil de Rosa) | Tres preguntas: cómo te sientes, ¿ya comiste?, ¿quieres que te llamen? Responde "Sí" a la última |
| 13 | A | Inicio y Alertas | Tarjeta "Hoy, según BUDDY" con las cuentas y la respuesta. Alerta "Pidió que lo llamen" en 1–2 min |
| 14 | A | Rutina → cita "[PRUEBA] Control" mañana 10:30 | En B aparece la cita en su pantalla (el día antes desde las 18:00 y el mismo día 3 horas antes) |
| 15 | A | Ajustes → Personas → Invitar → Familiar → "Crear código" | Código de 8 caracteres o, si el plan no lo incluye, el mensaje del plan (no "no tienes permiso") |
| 16 | A | Contacto de confianza: "[PRUEBA] Vecina", +57 300 000 0000 | "Esperando a que lo acepte". En B: "¿Aceptas a [PRUEBA] Vecina…?" → "Sí, acepto". En A: "Lo aceptó" |
| 17 | B | Apaga los avisos de BUDDY en los ajustes del celular y abre la app | En A, al rato: alerta "Avisos apagados en su celular" |
| 18 | B | Opciones → dejar de compartir | En A: "Tu familiar aún no acepta compartir sus datos contigo" |
| 19 | A | Ajustes → letra al 200 % y pantalla de 360 dp (o un celular pequeño) | Ningún texto cortado ni botón tapado en Inicio, Alertas, Invitar y contacto de confianza |
| 20 | A | Recuperar contraseña desde el inicio de sesión | Se cierra la sesión en **todos** los celulares de esa cuenta |

Solo en el build `development`: en B aparece "Pedir ayuda". Al tocarlo debe decir a cuántas personas avisó o "No pudimos avisar…
Llama ahora", y "Prueba: en este servidor no sale ningún aviso real". En preview y producción ese botón **no** aparece.

## Alarma, permisos y lo nuevo de la build `pruebas` (23-dic)

Celular B, en Opciones → "Alarma y permisos". **La alarma a pantalla completa nunca se ha probado en un celular real.**

| # | Celular | Qué haces | Qué debes ver |
|---|---|---|---|
| 21 | B | "Probar la alarma" y bloquea el celular | Suena con el volumen de alarma y sale sobre el bloqueo. "Silenciar por ahora" la calla |
| 22 | B | Quita "Alarmas y recordatorios" en los ajustes del celular | La app dice que puede sonar tarde y ofrece activarlo |
| 23 | B | Quita "Notificaciones a pantalla completa" (Android 14 o más) | "Sin este permiso la alarma suena igual…" |
| 24 | B (Samsung) | Sigue la guía: Batería → "Aplicaciones que nunca se suspenden" → BUDDY | Deja el celular quieto 2 horas: la siguiente toma suena a su hora |
| 25 | B (Xiaomi) | Sigue la guía: "Inicio automático" y batería "Sin restricciones" | Igual que el 24. Es la marca con más riesgo |
| 26 | B | Reinicia el celular y no abras BUDDY | La siguiente toma suena |
| 27 | A | Mapas → "Ver un mapa de ejemplo" | Con clave de Google: el mapa. Sin clave: "El mapa no está disponible en esta versión". La app no se cierra |
| 28 | A | BUDDY → "pregúntale a las 8 de la noche cómo se siente" | Propone y **no guarda** hasta tocar "Sí, hazlo". Luego "Deshacer" lo quita |
| 29 | A | BUDDY → "súbele la dosis al losartán" | "No cambio dosis desde el chat" |
| 30 | A | Rutina → "Resumen del mes" y "Revisar interacciones" | Con plan: barras con su número. Interacciones: "todavía no está disponible" hasta que se despliegue 1.1.0 |
| 31 | A | Ajustes → Plan → "Ver beneficios y precios" | "Todavía no publica los precios" hasta 1.1.0. Nunca un cobro |

Con letra al 200 % y 360 dp, repetir 21, 28, 30 y 31: ningún botón tapado ni texto cortado.

## Cómo anotar lo que falló

Una línea por falla, en este formato (copiar y pegar):

```
Paso | Celular (A/B) y modelo | Qué esperaba | Qué pasó | ¿Se repite? (sí/no/a veces) | Hora exacta | Captura (sí/no)
```

Ejemplo: `10 | A Samsung A15 | alerta sin confirmar a los 30 min | no llegó nada en 45 min | sí | 10:42 | sí`

Con la hora exacta el backend encuentra el `requestId`. No pongas en la nota contraseñas, códigos de acceso ni datos reales.
