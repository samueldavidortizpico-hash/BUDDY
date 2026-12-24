# Cambios del contrato de la API (docs/openapi.yaml)

Regla desde 1.0.0: **solo se añade**. Un campo o una ruta nuevos suben el número del medio (1.1.0). Quitar o cambiar el significado de algo
sube el primero (2.0.0) y se avisa antes, con las dos versiones conviviendo. La app no debe fallar con campos, `kind` o códigos que no conozca.

| Versión | Fecha | Qué cambió |
|---|---|---|
| **1.1.0** (en construcción) | 2026-12-23 | Solo añade: precios y fidelidad, `alarmProfile`, foto del medicamento, última posición, consentimientos `LOCATION` y `AI`, revisión de interacciones y asistente. Detalle: sección "1.1.0" de `contrato-para-app.md`. Cambia un tiempo: sin perfil elegido, los avisos de una toma sin confirmar pasan de 10/30/40 a 15/28/38 min |
| **1.0.0** | 2026-12-20 | **Estable.** Mismo contenido que 0.23.0; desde aquí rige la regla de arriba. Guía para la app: `contrato-para-app.md` |
| 1.0.0, corrección | 2026-12-22 | Solo el documento: `PRIMARY_OF_ELDER` (409 de `DELETE /me`) faltaba en la lista de `Error.code`. El servidor ya lo devolvía |
| 0.23.0 | 2026-12-19 | Ayuda repetida a los 2 y 5 min; alerta `CAREGIVER_NO_DEVICE`; `hasDevice` y `paused` en vínculos; `pausedElderIds` en `/me/entitlements`; `GET /app-config` (pública); `textHash`, `currentTextVersion` y `needsRenewal` en consentimientos |
| 0.22.0 | 2026-12-17 | Tope de 120 peticiones por minuto y cuenta (`429 THROTTLED` con `Retry-After`); ayuda, confirmar toma y latido no cuentan |
| 0.21.0 | 2026-12-17 | Contacto de confianza (3 rutas), con consentimiento propio del adulto mayor |
| 0.20.0 | 2026-12-17 | Celular perdido (`DEVICE_LOST`), reintentos con tope en el envío |
| 0.19.0 | 2026-12-16 | Topes por plan al crear e invitar (`PLAN_LIMIT_REACHED`) |
| 0.18.0 | 2026-12-15 | `GET /me/entitlements`; `PLAN_REQUIRED` en las funciones de plan |
| 0.17.0 | 2026-12-15 | Borrar cuenta con 7 días de plazo, cancelar y exportar |
| 0.16.0 | 2026-12-15 | Citas y resumen del día |
| 0.15.0 | 2026-12-15 | Existencias de medicamentos y `LOW_STOCK` |
| 0.11.0 a 0.14.0 | 2026-12-15 | Chequeo diario, latido, silencio a las 24 h, aviso de sesión por vencer |
| 0.10.0 | 2026-12-15 | Ayuda y alertas (envío simulado) |
| 0.5.0 a 0.9.0 | 2026-12-12 a 13 | Medicamentos, horarios, tomas, marcar una toma, celular desplazado |
| < 0.5.0 | 2026-12-04 a 11 | Perfil, celulares, alta del adulto mayor, consentimiento, invitaciones y vínculos |
