# Contrato del backend (copia)

`openapi.yaml` y `api-dev.md` son una **copia sin cambios** de `buddy-backend/docs/`, commit `69edae1` (2026-12-13, contrato
0.5.0). No se editan aquí: se cambian en el backend y se vuelven a copiar. Los enlaces a otros documentos apuntan al repo
del backend.

`src/api/__tests__/contract.test.ts` falla si la app usa una ruta que no está en `openapi.yaml`, o una que `api-dev.md`
marca como **NO DESPLEGADA**, o si cambian los códigos de error.
