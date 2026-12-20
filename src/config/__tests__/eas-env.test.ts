/** Un build de producción de EAS no puede llevar los interruptores de desarrollo (scripts/check-eas-env.js). */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { scripts } from '../../../package.json';
import { check } from '../../../scripts/check-eas-env';

const ROOT = join(__dirname, '../../..');
const PROD = { EXPO_PUBLIC_BUILD_PROFILE: 'production' };
let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'buddy-eas-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const eas = (build: object) => writeFileSync(join(dir, 'eas.json'), JSON.stringify({ build }));
/** El build que correría en EAS con las variables del servidor `env`. */
const onEas = (profile: string, env: Record<string, string> = {}) => check(dir, { EAS_BUILD: 'true', EAS_BUILD_PROFILE: profile, EXPO_PUBLIC_BACKEND: 'aws', ...env })[profile];

it('producción en EAS: sin servidor o con la galería de desarrollo, falla', () => {
  eas({ production: { env: PROD } });
  expect(onEas('production', { EXPO_PUBLIC_BACKEND: 'local' })).toEqual(['EXPO_PUBLIC_BACKEND debe ser "aws" y es "local"']);
  expect(onEas('production', { EXPO_PUBLIC_DEV_TOOLS: '1' })).toEqual(['EXPO_PUBLIC_DEV_TOOLS está definida: es solo para capturas de desarrollo']);
});

it('el eas.json del proyecto está limpio y tiene perfil de producción', () => {
  expect(check(ROOT, {})).toEqual({ development: [], preview: [], production: [] });
});

it('EAS ejecuta el control antes de instalar: sin este enganche, nada de lo de abajo protege un build', () => {
  expect(scripts['eas-build-pre-install']).toBe('node scripts/check-eas-env.js');
});

const SWITCHES = ['EXPO_PUBLIC_PLAIN_DEV_DB', 'EXPO_PUBLIC_DEV_SANDBOX'];
it.each(SWITCHES)('%s: falla si llega a producción por eas.json, heredado, por plataforma, del servidor o en un .env subido', (name) => {
  eas({ production: { env: { ...PROD, [name]: '1' } } });
  expect(check(dir, {}).production).toHaveLength(1);
  eas({ base: { env: { ...PROD, [name]: '0' } }, production: { extends: 'base' } });
  expect(check(dir, {}).production).toHaveLength(1);
  eas({ production: { env: PROD, android: { env: { [name]: '1' } } } });
  expect(check(dir, {}).production).toHaveLength(1);
  eas({ production: { env: PROD } });
  expect(onEas('production')).toEqual([]);
  expect(onEas('production', { [name]: '1' })).toHaveLength(1);
  for (const file of ['.env', '.env.local', '.env.production']) {
    writeFileSync(join(dir, file), `A=1\nexport ${name}="1"\n`);
    expect(onEas('production')).toHaveLength(1);
    rmSync(join(dir, file));
  }
});

it('la pantalla de pruebas tampoco puede llegar a preview ni a producción', () => {
  eas({ preview: { distribution: 'internal' }, production: { env: PROD } });
  for (const profile of ['preview', 'production']) {
    expect(onEas(profile)).toEqual([]);
    expect(onEas(profile, { EXPO_PUBLIC_DEV_SANDBOX: '1' })).toEqual(['EXPO_PUBLIC_DEV_SANDBOX está definida: es solo para desarrollo']);
  }
});

it('falla si producción se hace pasar por preview, no dice qué es o se compila en modo desarrollo', () => {
  const bad = (profile: object) => { eas({ production: profile }); return check(dir, {}).production.length; };
  expect(bad({ env: PROD })).toBe(0);
  expect(bad({})).toBeGreaterThan(0);
  expect(bad({ env: { EXPO_PUBLIC_BUILD_PROFILE: 'preview' } })).toBeGreaterThan(0);
  expect(bad({ env: PROD, environment: 'preview' })).toBeGreaterThan(0);
  expect(bad({ env: PROD, developmentClient: true })).toBeGreaterThan(0);
  expect(bad({ env: PROD, android: { gradleCommand: ':app:assembleDebug' } })).toBeGreaterThan(0);
  expect(bad({ env: PROD, ios: { buildConfiguration: 'Debug' } })).toBeGreaterThan(0);
  eas({ production: { env: PROD } });
  expect(onEas('production', { EXPO_PUBLIC_BUILD_PROFILE: 'preview' })).toHaveLength(1);
});

it('es estricto por defecto: un perfil nuevo o un "preview" para la tienda cuentan como producción', () => {
  eas({ tienda: {}, preview: { distribution: 'store', env: { EXPO_PUBLIC_BUILD_PROFILE: 'preview' } } });
  expect(check(dir, {})).toEqual({ tienda: [expect.any(String)], preview: [expect.any(String)] });
});
