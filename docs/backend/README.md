# Contrato del backend (copia)

`openapi.yaml`, `api-dev.md`, `contrato-para-app.md` y `CHANGELOG-contrato.md` son una **copia sin cambios** de `buddy-backend/docs/`,
commit `de649ce` (2026-12-23, **contrato 1.1.0 publicado como documento y sin desplegar**: el servidor responde 1.0.0). No se editan aquí: se cambian en el backend y se vuelven a copiar. Los
enlaces a otros documentos apuntan al repo del backend.

Desde 1.0.0 el contrato **solo añade** (CHANGELOG): la app ignora campos, `kind` y códigos que no conozca.

`src/api/__tests__/contract.test.ts` falla si la app usa una ruta que no está en `openapi.yaml`, si el contrato tiene una ruta
que la app no conoce (`src/api/routes.ts`), si `api-dev.md` marca alguna como **NO DESPLEGADA** o si cambian los códigos de error.

## Ambientes

Los valores públicos salen de `buddy-backend/config/app/dev.env` y `prod.env`, con los mismos nombres: `.env.development` (dev, en
el repo) y `.env.production.example` (prod: vacío hasta que exista `buddy-prod`; los valores reales van a las variables de EAS,
ver `docs/PUBLICACION.md`).

## Diferencias que hay que pedir al backend

- El asistente con IA del servidor (`contrato-para-app.md`, H) existe y la app **no lo usa a propósito**: el plan aprobado es el chat local, sin IA, y la
  pantalla lo dice. La prueba del contrato nombra esas dos rutas para que no se olvide.
- La descripción del medicamento no está en el contrato: se queda en el celular del cuidador.
- `GET /app-config` no trae el enlace a la tienda: la app arma el de Google Play con su paquete y en iPhone dice "búscala en la tienda".
- `consents.LOCATION.sha256` y `consents.AI.sha256`: el texto exacto es `CONSENT_TEXT` en `src/features/elder/server-consents.tsx`.
  Al 2026-12-23, sin aprobar por el abogado:
  `CARE_DATA` `e3e7dea29a2b3afa7cd49b484376aaba8b94875ab3e4f959d924bbc7a6c027a5` (cambió ese día),
  `LOCATION` `d4b9ed246e6ec68b1ce396f323d82b6104ac9f095274dc5629e28207b4cdaeec`,
  `AI` `3a353379294813234688bcb071038e47db8fc79e639d0a1db7079b9379b4f4d0`.
- `consents.CARE_DATA.sha256` y `consents.TRUSTED_CONTACT.sha256` deben ser el sha256 del texto exacto que muestra la app
  (`CARE_DATA_TEXT` en `src/features/sync/server-notices.tsx`, `TRUSTED_CONTACT_TEXT` en `src/features/care/server-circle.tsx`);
  si no coincide, aceptar da `409 CONFLICT`. El backend los calcula con `textHash` de `src/api/app-config.ts` (sha256 en hexadecimal).
