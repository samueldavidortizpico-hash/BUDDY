# Parcial 04 — Chatbot, recordatorios, preparación para el servidor y calidad de código (áreas 8, 9, 10 y 12)

## 8. Chatbot de BUDDY

**Qué hace hoy (reglas locales, sin IA):** el intérprete está en `src/domain/assistant/engine.ts:1-4`.
- Acciones que ejecuta (siempre como borrador que el cuidador confirma, `features/chat/use-chat.ts:3-5`, `:181-191`): agregar medicamento, meta de agua, contacto de emergencia, actividad, comidas, citas y automatizaciones (`domain/assistant/types.ts:9-48`).
- Consultas sobre lo registrado: sueño, ánimo, medicamentos, agua, comidas, actividad, día, existencias, ubicación y próxima toma (`types.ts:7`, `engine.ts:134-142`).
- "¿Para qué sirve X?": responde con el INVIMA o MedlinePlus citando la fuente, nunca de memoria (`engine.ts:194-195`, `infrastructure/knowledge.ts:112-113`).
- Emergencias: una lista de palabras (dolor de pecho, caída, suicidio…) dispara la acción `emergency` antes que cualquier otra (`engine.ts:35`, `:182`). Bien.
- Cuando no entiende: "No entendí del todo. Puedes decirme, por ejemplo…" (`engine.ts:400`). Honesto.

**Fallas y riesgos:**
- **Horarios por defecto sin que nadie los dicte:** "dos veces al día" se convierte en 08:00 y 20:00, y "tres" en 08:00, 14:00 y 20:00 (`domain/assistant/parse.ts:150-152`, que usa `engine.ts:361` y `:420`, y `draft.ts:295`). El borrador se confirma, pero la regla de `buddy-medical-safety` dice "nunca rellenar valores clínicos por defecto (dosis, frecuencia) sin acción del usuario". **Mostrar las horas vacías y preguntarlas**, o marcarlas visiblemente como "propuestas, cámbialas".
- La detección de emergencias es una lista cerrada: "le falta el aire", "no puede hablar", "tiene la cara torcida" o "se golpeó la cabeza" no la disparan. NO VERIFICADO con un corpus; ampliar la lista con un profesional de salud.
- "¿Puede tomar ibuprofeno con losartán?" cae en el tema `medication` (`engine.ts:142`) y responde con lo registrado. No inventa, pero tampoco deriva explícitamente: debería decir "Eso lo debe responder su médico o farmacéutico".
- Coincidencia de nombres por la primera palabra de 4 letras o más (`engine.ts:57`): con dos personas que comparten nombre, la acción puede ir a la equivocada. NO VERIFICADO.
- Se vende como función de pago "Chat con BUDDY" (`config/plans.ts:86`).

**Valor sin IA (proponer):** botones de comando ("¿Qué le toca ahora?", "¿Cómo va hoy?", "Agregar medicamento", "Llamar") en lugar de texto libre; respuestas guiadas paso a paso para dar de alta un medicamento; un atajo "¿Por qué está en amarillo?" que explique el estado de Inicio; y "Resumen para el médico" en texto. **Dejar para la fase con IA:** texto libre abierto, extracción desde fotos y resúmenes redactados.

## 9. Recordatorios y notificaciones

- **Dónde se programan:** solo en el teléfono donde está montada la pantalla del adulto mayor (`features/elder/screen.tsx:117-142`), con `planNotifications` (`domain/notifications.ts:74`) y `applyPlan` (`infrastructure/notifications.ts:67`).
- **Límite de 64 en iOS:** se respeta. Hay un máximo de 60, de los cuales 44 son de medicamentos, con un horizonte de 8 días y un aviso final "Abre BUDDY" para no fallar en silencio (`domain/notifications.ts:51-55`, `:123-126`). Bien pensado.
- **Aviso escalonado:** T y T+N por toma; las tomas respondidas salen del plan (`domain/notifications.ts:75-112`).
- **Privacidad en la pantalla de bloqueo:** sin el nombre del medicamento por defecto (`domain/notifications.ts:109`). Bien.
- **Canal Android:** uno solo, "recordatorios", con importancia HIGH (`infrastructure/notifications.ts:12`, `:37`). Medicamentos, agua y comidas comparten canal: el adulto mayor no puede silenciar el agua sin silenciar los medicamentos. Crear canales separados.
- **Alarmas exactas:** los avisos con fecha usan el disparador `DATE` (`infrastructure/notifications.ts:59`) sin declarar `SCHEDULE_EXACT_ALARM` ni `USE_EXACT_ALARM` (`app.json:25-28`). En Android 12+ con Doze o ahorro de batería (Xiaomi, Samsung) pueden llegar con minutos de retraso. NO VERIFICADO.
- **Sin acciones en la notificación:** no hay categorías con "Ya la tomé" o "Recordar en 10 min"; el adulto mayor siempre tiene que abrir la app (grep sin `setNotificationCategoryAsync`). Es la mejora de menor fricción.
- **App cerrada:** los avisos ya programados suenan; el plan **no se renueva** hasta que alguien abra la pantalla del adulto mayor (horizonte de 8 días, `domain/notifications.ts:53`). Tras reiniciar el teléfono: NO VERIFICADO.
- **Sin permiso:** no programa y lo registra (`infrastructure/notifications.ts:73-74`; `screen.tsx:136-141`). Bien.
- **"Sin confirmar":** el estado distingue entre entregado y tomado (`screen.tsx:134-135`) y la documentación prohíbe llamarlo emergencia (`docs/NOTIFICACIONES_REMOTAS.md`). Honesto.
- **P0: el hijo no recibe NADA en su celular.** No hay push remoto (`docs/NOTIFICACIONES_REMOTAS.md`: "solo diseño"; no hay `getExpoPushTokenAsync` en `src/`). "Sin confirmar", "Pidió ayuda" y "Silencio" solo se ven si el hijo abre la app **en el mismo teléfono**.

## 10. Preparación para el servidor

- **Hay capa de repositorios y contratos:** `AuthService` con implementación local y Supabase (`infrastructure/index.ts:17-20`), `InviteRepository` (`domain/invites.ts:6-7`), un `SyncEngine` con reglas de conflicto (`infrastructure/sync/engine.ts:6-12`) y `SyncMeta` en cada registro (`db.ts:3`). Es la parte más madura de la arquitectura.
- **Acoplamiento:** la UI usa `db.*` y los hooks de `src/state` (`db.ts:8`), no AsyncStorage directo. Cambiar de fuente es viable, pero `db` es síncrono y está en memoria: con datos remotos hará falta manejar los estados de carga y error en las pantallas.
- **Qué falta:** (1) un proyecto Supabase con migraciones y RLS en el repo (no existe `supabase/`); (2) activar y probar `syncAccount` (`supabase/sync.ts:3`, "NO PROBADA"); (3) cuentas reales del adulto mayor en su propio teléfono (hoy la cuenta "administrada" vive en el SecureStore del teléfono del hijo, `local/auth.ts:11-12`); (4) una Edge Function o cron para "sin confirmar", el silencio y las ayudas, más Expo Push (diseño en `docs/NOTIFICACIONES_REMOTAS.md`); (5) una cola sin conexión: el ChangeLog con `pending` ya existe (`db.ts:100-111`); (6) mover la sesión de Supabase a SecureStore (parcial 03).

## 12. Calidad de código (comandos ejecutados el 2026-12-04)

| Comando | Resultado |
|---|---|
| `npx tsc --noEmit` | exit 0, sin errores |
| `npx expo lint` | exit 0, sin errores |
| `npx jest --coverage` | 54 suites, **972 pruebas aprobadas**, 0 fallidas. Cobertura: sentencias 71,26 %, ramas 64,64 %, funciones 62,6 %, líneas 74,98 %. Aviso: "A worker process has failed to exit gracefully" (algún timer sin limpiar en las pruebas) |
| `npm audit --omit=dev` | 23 vulnerabilidades (1 crítica, 1 alta, 21 moderadas), todas en herramientas de compilación |
| `npx expo-doctor` | 20/20 comprobaciones aprobadas |

- **TypeScript estricto:** `"strict": true` (`tsconfig.json`).
- **Versiones de prueba desalineadas con la skill:** `jest ~30.5.2`, `@types/jest ^30`, `@testing-library/react-native ^14.1.0` (`package.json`), mientras `buddy-testing` documenta Jest 29 y RNTL 13 con SDK 57. La skill está desactualizada; actualizarla.
- **Cobertura por debajo del umbral de la skill** (≥ 90 % en lógica crítica, ≥ 70 % en el resto): el global de ramas (64 %) y de funciones (63 %) queda por debajo del 70 %. No medí la cobertura por módulo crítico: NO VERIFICADO.
- **Sin E2E:** no existe la carpeta `.maestro/`.
- **Sin pruebas de RLS:** no hay SQL.
- **Pruebas organizadas por versión del producto** (`__tests__/v22`, `v24`, `v30`, `v31`, `v4`, `v5`): son difíciles de mantener; reorganizarlas por función.
- **Código muerto y basura del repo:** dependencias sin uso (parcial 01); carpetas `dist/`, `dist-android/`, `dist-antes/`, `dist-before/`, `dist-despues/`, `dist-ios/`, `dist-web-sdk58/`, `.audit-2026-11-03/`, `.audit-2026-11-10/` en la raíz (las `dist-*` están en `.gitignore`); 18 auditorías anteriores en `docs/`, que fragmentan la fuente de verdad.
- **Archivos muy grandes:** `features/onboarding/hero.tsx` (1 045), `i18n/es-CO.ts` (1 332), `theme/index.ts` (645), `features/elder/screen.tsx` (592), `settings/[section].tsx` (545).
- **Manejo de errores:** hay un ErrorBoundary global (`src/app/_layout.tsx`). Hay muchos `.catch(() => undefined)` que silencian fallos (por ejemplo `state/session.ts` en `clearScheduled` y `syncIfRemote`, y `screen.tsx:142`): contradice el principio "nunca falla en silencio" si un fallo de sincronización o de programación no deja rastro visible.
