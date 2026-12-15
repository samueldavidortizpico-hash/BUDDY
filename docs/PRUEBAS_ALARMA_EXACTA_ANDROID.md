# Hora exacta de los avisos en Android: plan de pruebas

2026-12-15. **Nada de esto se ha probado en un teléfono.** Decide si BUDDY pide `USE_EXACT_ALARM`. Hoy `app.json` no pide ningún permiso
de alarma exacta y este documento no lo cambia. Completa los casos 2 y 11 de `PRUEBAS_AVISOS_TOMAS.md`. Solo con datos [PRUEBA].

## Qué se sabe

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
  dos permisos. Es la variante C.

Fuentes: developer.android.com `develop/background-work/services/alarms` y `training/monitoring-device-state/doze-standby`;
docs.expo.dev `versions/v58.0.0/sdk/notifications`; support.google.com `answer/16558241`; y `ExpoSchedulingDelegate.kt` instalado.

## Teléfonos y builds

**Teléfonos:** un Samsung de gama media y un Xiaomi o Redmi. Si se puede, un Pixel o Motorola de control. Android 13 o más para comparar.
Si solo hay uno, empezar por el Xiaomi, que suele ser el más estricto con las apps cerradas.

| Variante | Cambio | Dónde |
|---|---|---|
| A | Ninguno | `develop` |
| B | `"android.permission.USE_EXACT_ALARM"` en `android.permissions` de `app.json` | Rama de prueba, sin unir |
| C | B, más `delivery: 'alarmClock'` en los avisos de medicamentos | Rama de prueba, solo si B no alcanza |

- Build propia, **nunca Expo Go**: ahí el permiso y la batería son de Expo Go. `npx eas-cli@latest build --profile preview --platform android`.
- Con `preview` se prueban los avisos del plan local, creando medicamentos [PRUEBA] en la app. La pantalla de desarrollo no entra en esa build;
  para las tomas del servidor hace falta una con `--profile development`.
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

## Casos de hora

Cada caso en A y en B, con **3 avisos o más**. No tocar el teléfono mientras se espera: encender la pantalla lo saca del reposo.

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

Meta propuesta, por confirmar con Samuel: **ningún aviso perdido y ninguno con más de 5 min de retraso**, en los casos 2 a 8. Importa el peor,
no el promedio: el servidor avisa al adulto mayor a los 10 min y al cuidador a los 30, así que un aviso local tarde hace llegar una
alerta por una toma que nadie recordó.

| Resultado | Qué hacer |
|---|---|
| A cumple | No pedir ningún permiso. Es lo más simple y sin riesgo en Play |
| A no cumple y B sí | Consultar a Google Play antes de publicar con `USE_EXACT_ALARM` |
| B tampoco cumple | Probar C |
| Play lo rechaza | `SCHEDULE_EXACT_ALARM`, explicado y pedido en contexto, y decir en la app cuando falte |
| Solo cumple tras cambiar ajustes de la marca | Hace falta una guía en la app para esa marca, con cualquier permiso |
