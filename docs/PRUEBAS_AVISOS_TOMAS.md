# Avisos de las tomas: pruebas en teléfono real

2026-12-14. Nada de esto está probado todavía en un teléfono. Solo con cuentas y datos [PRUEBA].

## Qué hace la app

- En la sesión del adulto mayor programa las **64 tomas más cercanas** por su hora exacta (`dueAt`). El último aviso pide abrir la app.
- Revisa al abrir, al volver a la app, después de cada cambio hecho en ese celular y cada 15 min con la app abierta.
- Un cambio hecho desde el celular del cuidador **no llega hasta que el adulto mayor abre BUDDY** (hace falta el push del servidor).
- Sin red conserva lo programado. Al cerrar sesión lo quita. Si la sesión vence o la anulan, lo conserva (7 días como mucho).
- El aviso no dice el nombre del medicamento.

## Preparar

```powershell
cd C:\PROYECTS\BUDDY
$env:EXPO_PUBLIC_DEV_SANDBOX = '1'
npx expo start --go --clear
```

Abrir `exp://IP-DEL-PC:8081/--/dev/sandbox`. Como cuidador: crear al adulto mayor y **"Agregar uno para dentro de 10 min"**. Como adulto
mayor (mejor en otro celular): **"Registrar este celular"** para dar el permiso, aceptar el consentimiento y **"Programar avisos ahora"**. La
tarjeta "Avisos en este celular" dice cuántos quedaron y hasta cuándo.

Expo Go sirve para el iPhone y para una primera pasada en Android. **Reinicio, ahorro de batería y "Forzar detención" en Android se
prueban en una build propia:** en Expo Go el permiso y la batería son de Expo Go, no de BUDDY. Con la app abierta desde la terminal, para
el modo avión primero hay que dejar programados los avisos y después cortar la red.

## Casos

Anotar modelo, versión, **hora esperada y hora real**.

| # | Pasos | Resultado esperado | Android modesto | iPhone |
|---|---|---|---|---|
| 1 | Aviso a 10 min; cerrar la app y bloquear el celular. | Suena a la hora, una sola vez, sin nombre del medicamento. | ☐ | ☐ |
| 2 | Igual, con el celular quieto y sin cargar más de 1 h antes de la toma. | Suena. **Anotar el retraso** (ver abajo). | ☐ | ☐ |
| 3 | Marcar "Tomada" antes de la hora. | Baja el número de programados y el aviso no suena. | ☐ | ☐ |
| 4 | El cuidador agrega otro medicamento. El adulto mayor vuelve a la app. | Sube el número sin tocar nada. | ☐ | ☐ |
| 5 | **Modo avión** después de programar; cerrar la app. | Suena igual. | ☐ | ☐ |
| 6 | Modo avión con la app abierta: "Programar avisos ahora". | Mismo número y "Pueden no estar al día: NETWORK". | ☐ | ☐ |
| 7 | **Reiniciar** con un aviso pendiente, desbloquear una vez y no abrir BUDDY. | Suena a la hora. | ☐ | ☐ |
| 8 | Reiniciar en modo avión y no abrir BUDDY. | Suena a la hora. | ☐ | ☐ |
| 9 | Apagar, dejar pasar la hora y encender. | En Android ese aviso **no** aparece (la librería lo descarta). La toma sale "Sin respuesta". En iPhone, anotar qué pasa. | ☐ | ☐ |
| 10 | Android: Ajustes > BUDDY > Forzar detención. Abrir la app y cerrarla. | Tras forzar no suena nada; al abrir se vuelve a armar y suena. | ☐ | — |
| 11 | Xiaomi, Samsung o similar: quitar la app de recientes, con el ahorro de batería activo. | Anotar si suena, tarde o nunca, y qué ajuste lo arregla. | ☐ | — |
| 12 | Quitar el permiso de avisos y volver a la app. | Estado `no_permission`. | ☐ | ☐ |
| 13 | Cerrar sesión con avisos pendientes. | No suena ninguno. | ☐ | ☐ |
| 14 | Cambiar la zona horaria del celular y volver a la app. | Suena en el mismo instante que antes, con la hora nueva del reloj. | ☐ | ☐ |

### Dos celulares con la misma cuenta del adulto mayor

En Expo Go para Android no se puede registrar un celular: hacen falta dos iPhone, o una build propia con FCM configurado.

| # | Pasos | Resultado esperado | Hecho |
|---|---|---|---|
| 15 | A registrado y con avisos. Entrar en B. | B muestra "Los recordatorios suenan en otro celular" y no programa nada. A sigue igual. | ☐ |
| 16 | En B, "Usar este celular". Volver a la app en A. | B programa los avisos. A muestra la pantalla y cancela los suyos. La toma suena solo en B. | ☐ |
| 17 | En A, "Seguir sin recordatorios". Cerrar y abrir A, también en modo avión. | Estado `muted`, sin volver a preguntar. A puede ver y marcar tomas. | ☐ |
| 18 | En modo avión, abrir el celular activo. | Conserva los avisos. | ☐ |

**Límite conocido:** A se entera al abrir la app o volver a ella. Hasta entonces sus avisos siguen y suenan los dos celulares.

## Decisión pendiente: la hora exacta en Android

Desde Android 12, sin permiso de alarma exacta el sistema entrega el aviso a una hora **aproximada**, y BUDDY no lo pide. El caso 2 mide
cuánto se retrasa; el plan completo está en `PRUEBAS_ALARMA_EXACTA_ANDROID.md`. Si es demasiado, hay dos caminos, los dos con cambio en `app.json` y build nueva:

- `SCHEDULE_EXACT_ALARM`: desde Android 14 viene negado y la persona lo activa en Ajustes.
- `USE_EXACT_ALARM`: no pregunta, pero Google Play lo reserva para apps de alarma, temporizador o calendario. Hay que confirmar si BUDDY
  cabe.
