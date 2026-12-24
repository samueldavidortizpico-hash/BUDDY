/** La app frente a la copia del contrato (docs/backend). Lectura por texto: basta y no añade un analizador de YAML. */
import { readFileSync } from 'fs';
import { join } from 'path';

import { SERVER_ERROR_CODES } from '../errors';
import { ROUTES } from '../routes';

const read = (name: string) => readFileSync(join(__dirname, '../../../docs/backend', name), 'utf8').replace(/\r/g, '');
const yaml = read('openapi.yaml');
const guide = read('api-dev.md');

const declared = new Set<string>();
let path = '';
for (const line of yaml.slice(yaml.indexOf('\npaths:')).split('\n')) {
  path = /^ {2}(\/\S*):/.exec(line)?.[1] ?? path;
  const method = /^ {4}(get|put|post|delete|patch):/.exec(line)?.[1];
  if (method) declared.add(`${method.toUpperCase()} ${path}`);
}

it('toda ruta que usa la app está en el contrato', () => {
  expect(declared.size).toBeGreaterThan(15);
  expect(Object.values(ROUTES).filter((r) => !declared.has(r))).toEqual([]);
});

it('la app no usa rutas sin desplegar', () => {
  // En el contrato 0.9.0 no queda ninguna marcada. Si el backend vuelve a marcar una, esto lo detecta.
  const pending = [...guide.matchAll(/\*\*NO DESPLEGADA\*\* `([A-Z]+ \S+)`/g)].map((m) => m[1]);
  expect(pending).toHaveLength(guide.split('NO DESPLEGADA').length - 1);
  expect(Object.values(ROUTES).filter((r) => pending.includes(r))).toEqual([]);
});

it('GET /me dice cuál es el celular activo del adulto mayor', () => {
  const me = /\n {4}Me:\n([\s\S]*?)\n {4}\S/.exec(yaml)?.[1] ?? '';
  expect(me).toMatch(/activeDevice:\n\s+type: object\n\s+nullable: true\n\s+required: \[deviceId, registeredAt\]/);
});

it('la app conoce exactamente los códigos de error del contrato', () => {
  const block = /\n {4}Error:\n[\s\S]*?enum:\s*(?:\[([\s\S]*?)\]|((?:\s*- [A-Z_]+)+))/.exec(yaml);
  const codes = (block?.[1] ?? block?.[2] ?? '').match(/[A-Z_]{3,}/g) ?? [];
  expect([...codes].sort()).toEqual([...SERVER_ERROR_CODES].sort());
});

it('la app conoce todas las rutas del contrato 1.1.0, salvo las del asistente con IA, que no usa a propósito', () => {
  expect(yaml).toMatch(/\n  version: 1\.1\.0\n/);
  expect([...declared].filter((r) => !Object.values(ROUTES).includes(r as never))).toEqual([
    'POST /elders/{elderId}/assistant/messages',
    'PUT /elders/{elderId}/assistant/proposals/{proposalId}',
  ]);
});
