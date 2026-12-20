# Hora exacta de los avisos en Android: plan de pruebas

2026-12-15. **Nada de esto se ha probado en un teléfono.** Compara los avisos sin permiso, con `SCHEDULE_EXACT_ALARM` y con la entrega
`alarmClock`. `USE_EXACT_ALARM` queda como opción, solo si Play Console la confirma.

**Cambio 2026-12-19 (rama feat/produccion-aws):** se adopta la variante C para producción: `app.json` pide
`SCHEDULE_EXACT_ALARM`, los avisos de medicamento van con `delivery: 'alarmClock'` y, si falta el permiso, Opciones > Permisos
del adulto mayor ofrece "Permitir alarmas a la hora". Sin el permiso la librería cae sola a la entrega aproximada (A).
Falta medir C y E1–E4 en celular antes de publicar. Completa los casos 2 y 11 de `PRUEBAS_AVISOS_TOMAS.md`. Solo con datos [PRUEBA].

## Qué se sabe

**Meta (Samuel, 2026-12-15): ningún aviso perdido y ninguno con más de 5 min de retraso.**

| | Sin permiso (hoy) | `SCHEDULE_EXACT_ALARM` | `USE_EXACT_ALARM` |
|---|---|---|---|
| Cómo programa `expo-notifications` | `setAndAllowWhileIdle`: aproximada | `setExactAndAllowWhileIdle`: casi exacta | Igual que la anterior |
| Retraso según Android | Hasta 1 h, o más con ahorro de batería o reposo (Doze) | Casi a la hora | Casi a la hora |
| Quién lo concede | — | La persona, en Ajustes. Negado de fábrica desde Android 14 | El sistema, al instalar. No se puede quitar |
| Desde | — | Android 12 | Android 13 (en Android 12 no existe: seguiría aproximada) |
| Google Play | — | Uso más amplio | Solo apps cuya función central lo exige; nombra alarmas, temporizadores y calendarios |

- **Google Play no menciona los recordatorios de medicamentos**, ni a favor ni en contra, y pide una declaración en Play Console. Hay riesgo
  de rechazo. La página no se pudo leer palabra por palabra: confirmar el texto en Play Console antes de decidir.
- En reposo, **cada app puede sonar una vez cada 9 min** con esos dos métodos, también con permiso. Dos tomas a las 8:00 y 8:05 pueden
  retrasarse (caso 6).
- `expo-notifications` tiene otra entrega, `delivery: 'alarmClock'`, que Android no retrasa ni en reposo. También necesita uno de los
  dos permisos; sin él vuelve a ser aproximada. Es la variante C. Android muestra el ícono de alarma: hay que ver si confunde.
- La persona puede quitar `SCHEDULE_EXACT_ALARM` cuando quiera. Hay que ver qué pasa con los avisos ya programados (casos E1 a E3).

Fuentes: developer.android.com `develop/background-work/services/alarms` y `training/monitoring-device-state/doze-standby`;
docs.expo.dev `versions/v58.0.0/sdk/notifications`; support.google.com `answer/16558241`; y `ExpoSchedulingDelegate.kt` instalado.

## Teléfonos y builds

**Teléfonos:** un Samsung de gama media y un Xiaomi o Redmi. Si se puede, un Pixel o Motorola de control. Android 13 o más para comparar.
Si solo hay uno, empezar por el Xiaomi, que suele ser el más estricto con las apps cerradas.

| Variante | Cambio | Dónde |
|---|---|---|
| A | Ninguno | `develop` |
| B | `"android.permission.SCHEDULE_EXACT_ALARM"` en `android.permissions` de `app.json` | Rama de prueba, sin unir |
| C | B, más `delivery: 'alarmClock'` en los avisos de medicamentos | Rama de prueba, sin unir |

`USE_EXACT_ALARM` no necesita medirse aparte: programa igual que B o C. Solo cambia quién da el permiso, y eso lo decide Play Console.

- Build propia, **nunca Expo Go**: ahí el permiso y la batería son de Expo Go. `npx eas-cli@latest build --profile preview --platform android`.
- Con `preview` se prueban los avisos del plan local, creando medicamentos [PRUEBA] en la app. La pantalla de desarrollo no entra en esa build;
  para las tomas del servidor hace falta una con `--profile development`.
- En B y C, dar el permiso en Ajustes > Apps > Acceso especial > **Alarmas y recordatorios** > BUDDY, y después abrir la app y cambiar un
  horario para que reprograme. Sin ese paso se estaría midiendo A.
- Las variantes se reemplazan entre sí. Entre una y otra: desinstalar, instalar, dar el permiso de avisos y crear los medicamentos otra vez.

## Antes de medir

1. Fecha y hora automáticas. Anotar modelo, versión de Android y de la capa (One UI, HyperOS).
2. Dar el permiso de avisos. Canal "Medicamentos" con sonido; No molestar apagado.
3. Batería **como viene de fábrica**. No quitar restricciones todavía: así lo tendrá la familia.
4. Con el teléfono por cable, anotar si puede usar alarmas exactas y cómo quedaron programadas. El formato cambia según la marca:

```powershell
adb shell dumpsys package co.buddy.app | Select-String "EXACT_ALARM|POST_NOTIFICATIONS"
adb shell dumpsys alarm | Select-String "co.buddy.app" -Context 0,6
```

## Permiso de avisos (Android 13 o más)

| # | Pasos | Esperado | Samsung | Xiaomi |
|---|---|---|---|---|
| P1 | Instalar y abrir. | No pide el permiso al abrir; lo pide en contexto. | ☐ | ☐ |
| P2 | Negarlo. | La app sigue y dice que no habrá avisos. | ☐ | ☐ |
| P3 | Negarlo dos veces. | Ya no pregunta y lleva a Ajustes. | ☐ | ☐ |
| P4 | Activarlo en Ajustes y volver. | Se programan sin reinstalar. | ☐ | ☐ |
| P5 | Silenciar solo el canal "Medicamentos". | No suena. **Anotar si BUDDY lo dice**: hoy no lo comprueba. | ☐ | ☐ |

## Permiso de alarma exacta (B y C)

| # | Pasos | Qué anotar | Samsung | Xiaomi |
|---|---|---|---|---|
| E1 | Instalar sin dar el permiso. | Los avisos llegan igual, aproximados. Ninguno se pierde. | ☐ | ☐ |
| E2 | Darlo con avisos ya programados y **no** abrir BUDDY. | Si siguen aproximados hasta abrirla. | ☐ | ☐ |
| E3 | Quitarlo con avisos programados. | **Si los pendientes se pierden**, y si vuelven al abrir BUDDY. | ☐ | ☐ |
| E4 | Pedirle a un adulto mayor o a su familiar que lo active. | Si lo logra sin ayuda. Si no, hace falta una guía. | ☐ | ☐ |

## Casos de hora

Cada caso en A, B y C, con **3 avisos o más**. No tocar el teléfono mientras se espera: encender la pantalla lo saca del reposo.

| # | Caso | Cómo |
|---|---|---|
| 1 | Control | App abierta, pantalla encendida. |
| 2 | App cerrada | Quitar de recientes, bloquear, esperar 15 min. |
| 3 | Reposo real | Sin cargar, quieto y bloqueado más de 1 h antes. |
| 4 | Toda la noche | Sin cargar. Tomas a las 2:00, 5:00 y 7:00. **El más importante.** |
| 5 | Ahorro de batería | Activarlo y repetir el 2. |
| 6 | Dos tomas seguidas | 8:00 y 8:05, en reposo. |
| 7 | Segundo aviso | No responder: el de 10 min después también se mide. |
| 8 | Reinicio | Reiniciar, desbloquear una vez y no abrir BUDDY. |
| 9 | Tres días sin abrir BUDDY | Para ver si el teléfono la pone a dormir. |

Reposo forzado, para una primera pasada. No reemplaza los casos 3 y 4:

```powershell
adb shell dumpsys battery unplug
adb shell dumpsys deviceidle force-idle
# esperar el aviso y anotar; después, dejarlo como estaba:
adb shell dumpsys deviceidle unforce
adb shell dumpsys battery reset
```

**Si falla, por marca.** Cambiar un ajuste a la vez, repetir y anotar cuál lo arregló:

- **Samsung:** Batería > Límites de uso en segundo plano > quitar BUDDY de "suspendidas" y agregarla a "nunca suspender".
- **Xiaomi:** Inicio automático para BUDDY; Ahorro de batería > Sin restricciones.

Los nombres cambian según la versión: anotar los que aparezcan.

## Cómo medir

**Retraso = hora real − hora esperada**, en minutos y segundos. La esperada es la de la toma, al segundo 00.

1. **Con video (recomendado):** otro celular graba la pantalla bloqueada junto a un reloj con segundos. Es la única que prueba que **sonó**.
2. **Con registro**, para la noche. Conectar el cable después de la última toma:

```powershell
adb logcat -d -b events -v time | Select-String "notification_enqueue" | Select-String "co.buddy.app"
```

   Da la hora en que llegó al sistema, no si sonó. Algunas marcas lo borran pronto: comprobar primero con un aviso de prueba.
3. **A mano:** la hora que muestra el aviso en el panel. Precisión de un minuto.

| Fecha | Teléfono y versión | Variante | Caso | Esperada | Real | Retraso | ¿Sonó? | Batería y ajustes |
|---|---|---|---|---|---|---|---|---|
| | | A | 4 | 02:00:00 | | | | |

Anotar "nunca llegó" como tal, no como un retraso grande. Un aviso repetido o adelantado también es un fallo.

## Cómo decidir

La meta se mide en los casos 2 a 8. Importa el peor aviso, no el promedio: el servidor avisa al adulto mayor a los 10 min y al cuidador a los 30, así que un aviso local tarde hace llegar una
alerta por una toma que nadie recordó.

| Resultado | Qué hacer |
|---|---|
| A cumple | No pedir ningún permiso. Es lo más simple y sin riesgo en Play |
| A no cumple, B sí | `SCHEDULE_EXACT_ALARM`: pedirlo en contexto y decir en la app cuando falte |
| B no cumple, C sí | Lo mismo, con `alarmClock` en los medicamentos |
| E3 pierde avisos, o E4 muestra que las familias no logran activarlo | Preguntar en Play Console si BUDDY puede usar `USE_EXACT_ALARM`. **No declararlo antes de tener respuesta** |
| Ninguna cumple | Los avisos del teléfono no bastan: el respaldo es el aviso del servidor |
| Solo cumple tras cambiar ajustes de la marca | Hace falta una guía en la app para esa marca, con cualquier permiso |
