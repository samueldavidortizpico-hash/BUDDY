# Publicación en App Store y Google Play: qué falta

2026-12-19, rama `feat/produccion-aws`. Nada de esto se ha subido ni compilado en EAS (sin el OK de Samuel no se ejecuta
`eas build` ni `eas submit`).

## Ya está en la app

| | Dónde |
|---|---|
| Nombre BUDDY, versión 1.0.0, ícono, ícono adaptable y splash | `app.json` |
| Identificadores `co.buddy.app` (iOS y Android) | `app.json` |
| Perfiles `development`, `preview`, `production` (número de build automático) | `eas.json` |
| El build de producción falla si lleva base sin cifrar, pantalla de pruebas, galería de desarrollo o no usa el servidor | `scripts/check-eas-env.js` (corre solo en EAS) |
| Pantalla de pruebas fuera del paquete de producción | `metro.config.js` |
| Permisos mínimos: cámara (fotografiar el envase, opcional), avisos y alarmas exactas. Ubicación, micrófono, ventanas flotantes y almacenamiento externo, bloqueados | `app.json` |
| Textos de permisos en español, sin lenguaje médico | `app.json` |
| Base local cifrada; sin copia de seguridad de Android (`allowBackup: false`) | `src/infrastructure/local` |
| Sin registros con datos de salud | revisado: el único `console.log` es de desarrollo y no lleva datos |
| Error inesperado en una pantalla: mensaje y "Reintentar" | `ErrorBoundary` en `src/app/_layout.tsx` |
| Actualización obligatoria (si el servidor publica `GET /app-config`) | `src/features/boot/update-gate.tsx` |
| Borrar la cuenta con 7 días para cancelar, y descargar los datos, dentro de la app | Ajustes > Legal y permisos |
| Política de privacidad desde Ajustes (URL por variable) | `EXPO_PUBLIC_PRIVACY_URL` |
| Cerrar sesión en todos los celulares al recuperar la contraseña | `src/auth/service.ts` |
| Interruptores de producción: planes a la vista, sin cobro, sin botón de ayuda, sin ubicación | `src/config/features.ts` |

## Falta (bloquea la publicación)

1. **Política de privacidad publicada en una URL https** y puesta en `EXPO_PUBLIC_PRIVACY_URL` (variables de EAS, entorno
   production). Base: `docs/legal/POLITICA_DE_PRIVACIDAD.md`, revisada por un abogado (Ley 1581 de 2012, datos de salud).
2. **Términos y condiciones** publicados (los de la app son borrador).
3. **Variables de producción en EAS** (entorno `production`): las de `.env.production.example` con el servidor de producción.
   Hoy solo existe el servidor dev. `EXPO_PUBLIC_BACKEND=aws` es obligatorio: el build falla sin él.
4. **Servidor de producción** desplegado (`buddy-backend`) con su pool de Cognito y sus dos clientes. Que el correo de Cognito
   salga desde un dominio propio (SES), no desde el de prueba con su límite diario.
5. **Prueba en celulares reales** de las fases A–C (`docs/CONEXION_SERVIDOR.md`) y de las alarmas
   (`docs/PRUEBAS_ALARMA_EXACTA_ANDROID.md`, `docs/PRUEBAS_AVISOS_TOMAS.md`), en Samsung, Xiaomi e iPhone.
6. **Cuentas de tienda**: Apple Developer y Google Play Console a nombre de la empresa (datos de salud: Google exige cuenta de
   organización).
7. **Google Play**
   - Formulario de seguridad de datos: salud (medicamentos, tomas), nombre, correo, teléfono; cifrados en tránsito y en reposo;
     se pueden borrar desde la app.
   - Declaración de **alarmas exactas** (`SCHEDULE_EXACT_ALARM`): recordatorios de medicamentos a la hora.
   - Clasificación de contenido, público objetivo (adultos), declaración de apps de salud.
   - Prueba cerrada de 14 días con 12 personas (si la cuenta de Play es personal y nueva).
8. **App Store**
   - Etiquetas de privacidad (salud, contacto, identificadores), sin rastreo.
   - Cuenta de prueba para el revisor (cuidador y adulto mayor) en el servidor de producción, con datos [PRUEBA].
   - Explicar en las notas que BUDDY no diagnostica ni da dosis.
9. **Capturas y textos de ficha**: iPhone de 6,7" y 6,5", teléfono Android; descripción corta y larga sin promesas médicas.
10. **Correo y página de soporte** (ambas tiendas lo piden).

## Falta (no bloquea, pero antes de crecer)

- Reporte de fallos (Sentry o EAS Observe): hoy un fallo fuera de una pantalla no deja rastro.
- `GET /app-config` en el servidor, para poder exigir una versión mínima.
- Catálogo de planes en el servidor (hoy la app solo muestra el plan propio) y proveedor de pagos (`FEATURES.checkout`).
- Aviso push real (botón de ayuda, `FEATURES.help`) y latido en segundo plano (`docs/LATIDO_SEGUNDO_PLANO.md`).
- Fases D–F de la conexión al servidor (existencias, citas, resumen, alertas).
