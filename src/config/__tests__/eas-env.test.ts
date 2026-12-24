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
const onEas = (profile: string, env: Record<string, string> = {}) =>
  check(dir, { EAS_BUILD: 'true', EAS_BUILD_PROFILE: profile, EXPO_PUBLIC_BACKEND: 'aws', EXPO_PUBLIC_STAGE: 'prod', ...env })[profile];
const PREVIEW = { distribution: 'internal', env: { EXPO_PUBLIC_BUILD_PROFILE: 'preview' } };

it('producción en EAS: sin servidor o con la galería de desarrollo, falla', () => {
  eas({ production: { env: PROD } });
  expect(onEas('production', { EXPO_PUBLIC_BACKEND: 'local' })).toEqual(['EXPO_PUBLIC_BACKEND debe ser "aws" y es "local"']);
  expect(onEas('production', { EXPO_PUBLIC_DEV_TOOLS: '1' })).toEqual(['EXPO_PUBLIC_DEV_TOOLS está definida: es solo para desarrollo']);
});

it('el eas.json del proyecto está limpio y tiene perfil de producción', () => {
  expect(check(ROOT, {})).toEqual({ development: [], pruebas: [], preview: [], production: [] });
});

it('pruebas: APK interno contra DEV, con ayuda y sin herramientas de desarrollo; si apunta a prod o lleva algo más, falla', () => {
  writeFileSync(join(dir, '.env.development'), 'EXPO_PUBLIC_API_URL=https://dev.prueba.invalid\nEXPO_PUBLIC_COGNITO_USER_POOL_ID=us-east-2_Dev123\n');
  const env = { EXPO_PUBLIC_BUILD_PROFILE: 'pruebas', EXPO_PUBLIC_FEATURE_HELP: '1', EXPO_PUBLIC_BACKEND: 'aws', EXPO_PUBLIC_STAGE: 'dev', EXPO_PUBLIC_API_URL: 'https://dev.prueba.invalid', EXPO_PUBLIC_COGNITO_USER_POOL_ID: 'us-east-2_Dev123' };
  const ok = { environment: 'development', distribution: 'internal', env, android: { buildType: 'apk' } };
  const run = (profile: object, server: Record<string, string> = {}) => {
    eas({ pruebas: profile });
    return check(dir, { EAS_BUILD: 'true', EAS_BUILD_PROFILE: 'pruebas', ...server }).pruebas;
  };
  expect(run(ok, { EAS_BUILD_PLATFORM: 'android', GOOGLE_SERVICES_JSON: '/tmp/gs.json' })).toEqual([]);
  // Sin Firebase, Android no obtiene token, no se registra el celular y fallan latido y celular desplazado.
  expect(run(ok, { EAS_BUILD_PLATFORM: 'android' })).toEqual([expect.stringContaining('GOOGLE_SERVICES_JSON')]);
  expect(run(ok, { EXPO_PUBLIC_STAGE: 'prod' })).toEqual([expect.stringContaining('pruebas va contra dev')]);
  expect(run(ok, { EXPO_PUBLIC_API_URL: 'https://prod.prueba.invalid' })).toEqual([expect.stringContaining('EXPO_PUBLIC_API_URL no es la del servidor de dev')]);
  expect(run({ ...ok, environment: 'production' })).toEqual([expect.stringContaining('usa las variables de "production"')]);
  for (const tool of ['EXPO_PUBLIC_DEV_TOOLS', 'EXPO_PUBLIC_DEV_SANDBOX', 'EXPO_PUBLIC_PLAIN_DEV_DB']) expect(run(ok, { [tool]: '1' })).toEqual([`${tool} está definida: es solo para desarrollo`]);
  expect(run({ ...ok, developmentClient: true })).toEqual([expect.stringContaining('developmentClient')]);
  // Si no es interno, cuenta como producción: la ayuda y dev hacen fallar.
  expect(run({ ...ok, distribution: 'store' }).length).toBeGreaterThan(1);
});

it('EAS ejecuta el control antes de instalar: sin este enganche, nada de lo de abajo protege un build', () => {
  expect(scripts['eas-build-pre-install']).toBe('node scripts/check-eas-env.js');
});

const SWITCHES = ['EXPO_PUBLIC_PLAIN_DEV_DB', 'EXPO_PUBLIC_DEV_SANDBOX', 'EXPO_PUBLIC_FEATURE_HELP'];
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
  eas({ preview: PREVIEW, production: { env: PROD } });
  for (const profile of ['preview', 'production']) {
    expect(onEas(profile)).toEqual([]);
    expect(onEas(profile, { EXPO_PUBLIC_DEV_SANDBOX: '1' })).toEqual(['EXPO_PUBLIC_DEV_SANDBOX está definida: es solo para desarrollo']);
    expect(onEas(profile, { EXPO_PUBLIC_DEV_TOOLS: '1' })).toEqual(['EXPO_PUBLIC_DEV_TOOLS está definida: es solo para desarrollo']);
    expect(onEas(profile, { EXPO_PUBLIC_FEATURE_HELP: '1' })).toEqual(['EXPO_PUBLIC_FEATURE_HELP está definida: es solo para desarrollo']);
  }
});

it('preview y producción fallan si apuntan a dev o les faltan las variables de prod; development es libre', () => {
  writeFileSync(join(dir, '.env.development'), 'EXPO_PUBLIC_API_URL=https://dev.prueba.invalid\nEXPO_PUBLIC_COGNITO_USER_POOL_ID=us-east-2_Dev123\n');
  eas({ development: { distribution: 'internal', developmentClient: true, env: { EXPO_PUBLIC_FEATURE_HELP: '1' } }, preview: PREVIEW, production: { env: PROD } });
  for (const profile of ['preview', 'production']) {
    expect(onEas(profile, { EXPO_PUBLIC_API_URL: 'https://dev.prueba.invalid' })).toEqual(['EXPO_PUBLIC_API_URL es la del servidor de dev: preview y producción van contra prod']);
    // El nombre viejo de la variable tampoco se salva.
    expect(onEas(profile, { EXPO_PUBLIC_API_BASE_URL: 'https://dev.prueba.invalid' })).toHaveLength(1);
    expect(onEas(profile, { EXPO_PUBLIC_COGNITO_USER_POOL_ID: 'us-east-2_Dev123' })).toHaveLength(1);
    expect(onEas(profile, { EXPO_PUBLIC_STAGE: 'dev' })).toEqual(expect.arrayContaining(['EXPO_PUBLIC_STAGE es "dev": preview y producción van contra prod']));
    expect(onEas(profile, { EXPO_PUBLIC_STAGE: '' })).toEqual([expect.stringContaining('faltan las variables de producción')]);
    expect(onEas(profile, { EAS_BUILD_PLATFORM: 'android' })).toEqual([expect.stringContaining('GOOGLE_SERVICES_JSON')]);
    expect(onEas(profile, { EAS_BUILD_PLATFORM: 'android', GOOGLE_SERVICES_JSON: '/tmp/gs.json' })).toEqual([]);
  }
  expect(onEas('development', { EXPO_PUBLIC_STAGE: 'dev', EXPO_PUBLIC_API_URL: 'https://dev.prueba.invalid' })).toEqual([]);
});

it('el eas.json del proyecto: preview es APK interno contra prod; producción es AAB con número de versión automático', () => {
  const { build } = jest.requireActual<{ build: Record<string, Record<string, unknown>> }>('../../../eas.json');
  expect(build.preview).toMatchObject({ environment: 'production', distribution: 'internal', android: { buildType: 'apk' }, env: { EXPO_PUBLIC_BUILD_PROFILE: 'preview' } });
  expect(build.production).toMatchObject({ environment: 'production', autoIncrement: true, android: { buildType: 'app-bundle' } });
  expect(build.development).toMatchObject({ developmentClient: true, env: { EXPO_PUBLIC_FEATURE_HELP: '1' } });
  expect(build.pruebas).toMatchObject({ environment: 'development', distribution: 'internal', android: { buildType: 'apk' }, env: { EXPO_PUBLIC_BUILD_PROFILE: 'pruebas', EXPO_PUBLIC_STAGE: 'dev', EXPO_PUBLIC_FEATURE_HELP: '1' } });
  expect(build.pruebas).not.toHaveProperty('developmentClient');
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
