# Contrato del backend (copia)

`openapi.yaml`, `api-dev.md`, `contrato-para-app.md` y `CHANGELOG-contrato.md` son una **copia sin cambios** de `buddy-backend/docs/`,
commit `f858ade` (2026-12-20, **contrato 1.0.0**, 48 rutas). No se editan aquí: se cambian en el backend y se vuelven a copiar. Los
enlaces a otros documentos apuntan al repo del backend.

Desde 1.0.0 el contrato **solo añade** (CHANGELOG): la app ignora campos, `kind` y códigos que no conozca.

`src/api/__tests__/contract.test.ts` falla si la app usa una ruta que no está en `openapi.yaml`, si el contrato tiene una ruta
que la app no conoce (`src/api/routes.ts`), si `api-dev.md` marca alguna como **NO DESPLEGADA** o si cambian los códigos de error.

## Ambientes

Los valores públicos salen de `buddy-backend/config/app/dev.env` y `prod.env`, con los mismos nombres: `.env.development` (dev, en
el repo) y `.env.production.example` (prod: vacío hasta que exista `buddy-prod`; los valores reales van a las variables de EAS,
ver `docs/PUBLICACION.md`).

## Diferencias que hay que pedir al backend

- `DELETE /me` responde `409 PRIMARY_OF_ELDER`, pero ese código no está en el enum de `Error.code`. La app lo reconoce aparte
  (`EXTRA_ERROR_CODES` en `src/api/errors.ts`).
- `GET /app-config` no trae el enlace a la tienda: la app arma el de Google Play con su paquete y en iPhone dice "búscala en la tienda".
- `consents.CARE_DATA.sha256` y `consents.TRUSTED_CONTACT.sha256` deben ser el sha256 del texto exacto que muestra la app
  (`CARE_DATA_TEXT` en `src/features/sync/server-notices.tsx`, `TRUSTED_CONTACT_TEXT` en `src/features/care/server-circle.tsx`);
  si no coincide, aceptar da `409 CONFLICT`. El backend los calcula con `textHash` de `src/api/app-config.ts` (sha256 en hexadecimal).
