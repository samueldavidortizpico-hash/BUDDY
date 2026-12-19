# Contrato del backend (copia)

`openapi.yaml` y `api-dev.md` son una **copia sin cambios** de `buddy-backend/docs/`, commit `d64d0c0` (2026-12-17, contrato
0.22.0, 47 rutas). No se editan aquí: se cambian en el backend y se vuelven a copiar. Los enlaces a otros documentos apuntan al
repo del backend.

`src/api/__tests__/contract.test.ts` falla si la app usa una ruta que no está en `openapi.yaml`, si el contrato tiene una ruta
que la app no conoce (`src/api/routes.ts`), si `api-dev.md` marca alguna como **NO DESPLEGADA** o si cambian los códigos de error.

## Diferencias que hay que pedir al backend

- `api-dev.md` (copiado del commit) todavía dice "Contrato 0.19.0 … 44 rutas"; `openapi.yaml` ya es 0.22.0 con 47. El cambio del
  texto está sin confirmar en el backend (incluye el tope de 120 peticiones por minuto con `429 THROTTLED` y `Retry-After`).
- `DELETE /me` responde `409 PRIMARY_OF_ELDER`, pero ese código no está en el enum de `Error.code`. La app lo reconoce aparte
  (`EXTRA_ERROR_CODES` en `src/api/errors.ts`).
- No hay `GET /app-config` (versión mínima de la app) ni un catálogo de planes con lo que incluye cada uno: la app solo conoce el
  plan propio (`GET /me/entitlements`).
