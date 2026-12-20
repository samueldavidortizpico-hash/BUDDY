# Latido en segundo plano: opciones (propuesta, nada instalado)

2026-12-19. El contrato pide el latido (`PUT /me/heartbeat`) "al abrir la app, al volver a primer plano y cada 6 horas en segundo
plano". Hoy la app lo envía al abrir, al volver y cada 15 minutos con la app abierta (`src/reminders`). **Con la app cerrada no
hay latido**: si el adulto mayor no abre BUDDY en un día, el servidor no puede distinguir "está bien pero no abrió la app" de
"el celular está apagado". El servidor también cuenta como señal marcar una toma, responder el chequeo o pedir ayuda.

## Opciones

| | Cómo | Fiabilidad | Costo | Riesgos |
|---|---|---|---|---|
| **A. `expo-background-task`** (módulo de Expo) | Tarea periódica del sistema: WorkManager en Android, BGTaskScheduler en iOS. Mínimo 15 min; se pide 6 h. | Android: buena salvo Xiaomi/Huawei con ahorro agresivo. iOS: **el sistema decide** cuándo; si la persona no abre la app en días, puede no correr nunca. | Una dependencia nativa (requiere build nuevo), ~40 líneas. | Ninguno de privacidad. iOS no garantiza nada. |
| **B. Push silencioso del servidor** | El servidor manda cada 6 h un push solo de datos; la app despierta y responde con el latido. | Android con prioridad alta: buena. iOS: los push silenciosos se limitan y se descartan con poca batería o modo bajo consumo. | Requiere push real (el mismo que falta para el botón de ayuda) y un programador en el servidor (EventBridge). | El servidor ve cuándo despierta el celular (ya lo ve con el latido). |
| **C. Solo en primer plano (hoy)** | Latido al abrir y al volver. | Depende de que la persona abra la app. | Cero. | Huecos de un día o más sin señal. |
| **D. Inferencia en el servidor** | Sin latido, mirar las tomas: si marcó alguna hoy, el celular funciona. | Buena para quien confirma; nula para quien no. | Solo servidor. | Ninguno. |

## Recomendación

1. **Ahora: C + D.** Es lo que ya hay. Ser honestos en el resumen del cuidador: "Sin señal desde ayer a las 8:10" en lugar de
   suponer que está bien (principio "nunca falla en silencio").
2. **Con el push real (fase F): B**, porque sirve también al botón de ayuda y a las alertas, y en Android es lo más fiable.
3. **A como complemento en Android**, si las pruebas en Samsung y Xiaomi muestran huecos con B. En iOS no aporta lo bastante
   para justificar la dependencia.

Instalar `expo-background-task` o configurar push silencioso necesita tu OK: es una dependencia nativa y un build nuevo.
