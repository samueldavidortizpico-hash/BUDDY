# Parcial 01 — Mapa, propuesta de valor, funcionalidad y recorte (áreas 1–4)

Auditoría de solo lectura, 2026-12-04, rama `develop` (commit `b439940`). Skills usadas: `buddy-medical-safety`, `buddy-testing`.

## 1. Mapa del proyecto

- Expo SDK 58 (`package.json`: `expo ~58.0.26`, RN 0.88.1, React 19.3.0), Expo Router con rutas tipadas y React Compiler (`app.json` `experiments`).
- 215 archivos en `src/`, unos 30 800 líneas. Capas: `app/` (rutas), `features/`, `components/`, `domain/` (lógica pura), `state/` (zustand + casos de uso), `infrastructure/` (local, Supabase, notificaciones), `i18n/es-CO.ts` (1 332 líneas con todos los textos).
- Datos: un único store zustand persistido en AsyncStorage (`src/infrastructure/local/db.ts:2`, `:153`), 18 colecciones (`db.ts:65-84`) y un ChangeLog para sincronizar en el futuro. Las cuentas son locales, con scrypt en SecureStore (`src/infrastructure/local/auth.ts:1-13`).
- Proveedor por variable de entorno: `EXPO_PUBLIC_AUTH_PROVIDER` y `EXPO_PUBLIC_DATA_SOURCE`, con `local` por defecto (`src/infrastructure/index.ts:12-13`).

### Árbol de pantallas

```
_layout (portada de arranque + Stack)
├── (auth)
│   ├── index            entrada / redirección por sesión
│   ├── onboarding       hero animado (features/onboarding/hero.tsx, 1045 líneas)
│   ├── sign-in · sign-up · forgot-password
├── (caregiver)          administrador (hijo/a)
│   ├── (tabs): summary (Inicio) · routine · health · location
│   ├── setup/           asistente de alta del adulto mayor
│   ├── medication/ new · [id] · scan (cámara)
│   ├── routine/ [section] · automations
│   ├── health/ [metric] · watch   ← watch es Futuro (flag apagado, ruta accesible)
│   ├── buddy (chat) · alerts · family · handoff · preview · account-switch
│   ├── plus (planes y pagos) · food   ← food es Futuro (flag apagado, ruta accesible)
│   └── settings/ index · [section] · invite · recovery · access/[elderId]
├── elder/               adulto mayor: index · unlock (PIN) · options · permissions
├── nurse/               enfermera (plan Salud): index
├── legal/[doc]          términos · privacidad · fuentes (modal)
└── dev/gallery          solo con devTools (Redirect si no)
```

Dependencias nativas sin ningún import en `src/`: `@expo/ui`, `expo-symbols`, `expo-device`, `expo-linking`, `react-native-url-polyfill`, `@expo/ngrok` (dev). Verificado con grep. Cada una pesa en el build.

## 2. Propuesta de valor

- **Lo que la comunica bien:** el onboarding con "Si algo falla, te enteras a tiempo" (`src/i18n/es-CO.ts:59`), el estado de Inicio en `src/domain/status.ts` (el estado de ayuda dice "Llámale ahora", `status.ts:84`) y los estados vacíos ("Aún no hay registros hoy.", `es-CO.ts:1296`).
- **Lo que la diluye:**
  - La promesa del onboarding "Te avisamos a ti y a quien tú elijas" (`es-CO.ts:59`) **no se cumple hoy**: no hay avisos remotos (ver parcial 04). Es la frase central del producto y es falsa en esta versión.
  - La pantalla de planes vende funciones que no existen: reloj (`src/config/plans.ts:89`), reporte en PDF (`plans.ts:90`, sin ningún código de PDF en `src/`), enfermera que recibe avisos en su celular (`plans.ts:103`) y hermanos que ven lo mismo (`plans.ts:119`). Todo eso requiere servidor o no está construido.
  - Agua, comidas, caminatas, automatizaciones de ánimo y sueño (`src/domain/notifications.ts:137-153`), robot animado y "Liquid Glass" compiten con el ciclo de medicamentos y aviso.
  - `app.json:6` y `:39` dicen "Versión de demostración con datos de ejemplo": se contradice con un lanzamiento real.
- **Veredicto:** en 5 minutos un hijo entiende "recordatorios y registro" pero **no puede experimentar "te enteras a tiempo"**, porque el aviso nunca sale del teléfono del adulto mayor.

## 3. Funcionalidad por flujo (según el código; nada se probó en un celular)

| Flujo | Estado | Evidencia |
|---|---|---|
| Crear cuenta / iniciar sesión | **Funciona, solo en local** (cuenta guardada en este teléfono). Supabase está implementado pero sin probar. | `local/auth.ts:1-4`, `infrastructure/index.ts:12` |
| Registrar adulto mayor | Funciona en local (asistente `setup/`) | `src/app/(caregiver)/setup/index.tsx` |
| Medicamentos (alta, edición, foto) | Funciona en local; la foto es solo un adjunto, sin IA | `medication/new.tsx`, `app.json` (permiso de cámara) |
| Confirmar toma | Funciona en el teléfono donde está abierta la pantalla del adulto mayor | `features/elder/screen.tsx:105-106` |
| Existencias | Funciona en local; el aviso le dice al adulto mayor "Cuéntale a tu familiar" (honesto) | `domain/notifications.ts:156-162` |
| Chequeo diario | Funciona en local (aviso diario + 3 preguntas) | `domain/notifications.ts:138` |
| Botón de ayuda | **Incompleto**: crea una alerta local y ofrece llamar; el hijo en otro teléfono **no se entera** | `state/care.ts:404`, `features/elder/screen.tsx:298-305` |
| Aviso escalonado al hijo | **Simulado / mismo teléfono**: el estado se calcula al abrir Inicio | `docs/NOTIFICACIONES_REMOTAS.md` ("solo diseño") |
| Detección de silencio | Calculada con señales locales (`beat`); sin servidor no detecta nada si los teléfonos son distintos | `features/elder/screen.tsx:109-112` |
| Ajustes / eliminar cuenta | Funciona en local (borra los datos y los avisos) | `state/session.ts` `deleteAccount` |
| Cambio de rol (entregar el teléfono con PIN) | Funciona en el mismo teléfono | `state/session.ts` `switchToElder` / `returnToAdmin` |
| Invitación familiar | **Incompleto**: crea y comparte el código, pero aceptarlo devuelve `needs_backend`; el enlace `buddy://` no abre nada si el otro no tiene la app | `domain/invites.ts:6-7`, `:45` |
| Sincronización entre dos teléfonos | **No existe en producción** | `infrastructure/sync/engine.ts:18` (`SYNC_ENABLED = false`); `supabase/sync.ts:3` ("NO PROBADA"); no existe la carpeta `supabase/migrations` |
| Pagos | **Incompleto**: sin llaves de RevenueCat muestra "no configurado"; con devTools activa el plan sin pagar | `src/app/(caregiver)/plus.tsx:70-76` |
| Exportar datos | **No existe**, aunque la política de privacidad lo promete | `es-CO.ts:1317`; no hay código de exportación (grep) |

## 4. Utilidad y recorte

**CONSERVAR:** medicamentos y horarios, aviso escalonado, confirmar toma, existencias, chequeo diario de 3 preguntas, pedir ayuda + llamar, Inicio con estado honesto, PIN y entrega del teléfono, eliminar cuenta, legal, ficha del INVIMA sin conexión (`src/data/cum-index.json`, carga perezosa en `infrastructure/knowledge.ts:32`).

**POSPONER (apagar y sacar de la navegación y de la pantalla de planes):** pagos y planes (`plus.tsx`, `react-native-purchases`), rol de enfermera (`app/nurse`), invitación familiar hasta que exista el servidor, ubicación y mapa (`react-native-maps`, requiere llave de Google en Android), agua, comidas, caminatas y automatizaciones de ánimo, gráficas de salud, chat (solo reglas, se vende como Plus).

**ELIMINAR:** dependencias sin uso (`@expo/ui`, `expo-symbols`, `expo-device`, `expo-linking`, `react-native-url-polyfill`); rutas Futuro accesibles por enlace (`/food`, `/health/watch`) en el build de tienda; carpetas `dist-*` y `.audit-*` del repo de trabajo; promesas sin código en `config/plans.ts`.
