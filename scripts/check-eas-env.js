/**
 * Un build de producción de EAS no puede llevar los interruptores de desarrollo: base sin cifrar y pantalla de pruebas (2026-12-13).
 *
 * - En EAS corre solo, antes de instalar (`eas-build-pre-install`), y hace fallar el build. Revisa lo que de verdad llega:
 *   las variables guardadas en el servidor de Expo, las del perfil y los archivos .env que se hayan subido.
 * - En local y en CI (`npm run check:eas`) revisa todos los perfiles de eas.json. Las variables del servidor no se ven ahí.
 *
 * Es estricto por defecto: solo `development` con distribución interna puede abrir sin cifrar, llevar herramientas de prueba o
 * apuntar a dev. `preview` va contra producción como la tienda; solo cambia que es un APK interno.
 * CommonJS y sin dependencias: en EAS corre antes de `npm install`.
 */
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

/** Perfil con lo heredado por `extends`; `env`, `android` e `ios` se combinan. */
function resolveProfile(build, name, seen = []) {
  const own = build[name];
  if (!own) throw new Error(`El perfil "${name}" no existe en eas.json`);
  if (seen.includes(name)) throw new Error(`"extends" circular en eas.json: ${[...seen, name].join(' → ')}`);
  const base = own.extends ? resolveProfile(build, own.extends, [...seen, name]) : {};
  const merged = { ...base, ...own };
  for (const k of ['env', 'android', 'ios']) merged[k] = { ...base[k], ...own[k] };
  return merged;
}

/** Interruptores que solo existen en desarrollo: base sin cifrar, pantalla de pruebas, galería y botón de ayuda. */
const DEV_ONLY = ['EXPO_PUBLIC_PLAIN_DEV_DB', 'EXPO_PUBLIC_DEV_SANDBOX', 'EXPO_PUBLIC_DEV_TOOLS', 'EXPO_PUBLIC_FEATURE_HELP'];
/** Identificadores del servidor: en preview y producción no pueden ser los de `.env.development`. */
const SERVER_IDS = ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_API_BASE_URL', 'EXPO_PUBLIC_COGNITO_USER_POOL_ID', 'EXPO_PUBLIC_COGNITO_CAREGIVER_CLIENT_ID', 'EXPO_PUBLIC_COGNITO_ELDER_CLIENT_ID'];

/**
 * Problemas de un perfil con las variables que recibiría. Lista vacía: puede compilarse.
 * - `development` (interno): libre; es el único contra dev.
 * - `preview` (interno, APK): contra PROD, sin herramientas de desarrollo; solo cambia `EXPO_PUBLIC_BUILD_PROFILE`.
 * - Cualquier otro, también uno nuevo o un preview para la tienda: producción.
 */
function problems(name, profile, env, onEas = false, devEnv = {}) {
  const out = [];
  if (name === 'development' && profile.distribution === 'internal') return out;
  const preview = name === 'preview' && profile.distribution === 'internal';
  // `pruebas` (interno, APK de release): la primera prueba en celular, contra DEV. De lo de desarrollo solo lleva el botón de ayuda
  // (en dev el envío es simulado); nunca la base sin cifrar, la pantalla de pruebas ni la galería.
  const pruebas = name === 'pruebas' && profile.distribution === 'internal';
  for (const v of DEV_ONLY) if (env[v] !== undefined && !(pruebas && v === 'EXPO_PUBLIC_FEATURE_HELP')) out.push(`${v} está definida: es solo para desarrollo`);
  const expected = pruebas ? 'pruebas' : preview ? 'preview' : 'production';
  if (env.EXPO_PUBLIC_BUILD_PROFILE !== expected) out.push(`EXPO_PUBLIC_BUILD_PROFILE debe ser "${expected}" y es "${env.EXPO_PUBLIC_BUILD_PROFILE ?? ''}"`);
  if (pruebas) {
    // Un build de release no lee .env.development: los valores de dev van en eas.json y tienen que ser exactamente esos.
    if (profile.environment !== 'development') out.push(`usa las variables de "${profile.environment ?? 'production'}": pruebas usa las de "development"`);
    if (env.EXPO_PUBLIC_BACKEND !== 'aws') out.push(`EXPO_PUBLIC_BACKEND debe ser "aws" y es "${env.EXPO_PUBLIC_BACKEND ?? ''}"`);
    if (env.EXPO_PUBLIC_STAGE !== 'dev') out.push(`EXPO_PUBLIC_STAGE debe ser "dev" y es "${env.EXPO_PUBLIC_STAGE ?? ''}": pruebas va contra dev`);
    for (const v of SERVER_IDS) if (devEnv[v] && env[v]?.trim() !== devEnv[v].trim()) out.push(`${v} no es la del servidor de dev (.env.development): pruebas va contra dev`);
  } else {
    if ((profile.environment ?? 'production') !== 'production') out.push(`usa las variables de "${profile.environment}", no las de producción`);
    if (env.EXPO_PUBLIC_STAGE === 'dev') out.push('EXPO_PUBLIC_STAGE es "dev": preview y producción van contra prod');
    const devValues = new Set(SERVER_IDS.map((v) => devEnv[v]?.trim()).filter(Boolean));
    for (const v of SERVER_IDS) if (devValues.has(env[v]?.trim())) out.push(`${v} es la del servidor de dev: preview y producción van contra prod`);
    // En EAS se ven las variables reales: sin servidor de prod, la app guardaría todo solo en el teléfono o hablaría con dev.
    if (onEas && env.EXPO_PUBLIC_BACKEND !== 'aws') out.push(`EXPO_PUBLIC_BACKEND debe ser "aws" y es "${env.EXPO_PUBLIC_BACKEND ?? ''}"`);
    if (onEas && env.EXPO_PUBLIC_STAGE !== 'prod') out.push(`EXPO_PUBLIC_STAGE debe ser "prod" y es "${env.EXPO_PUBLIC_STAGE ?? ''}" (faltan las variables de producción en EAS)`);
  }
  // Sin el archivo de Firebase, Android no obtiene token de avisos: ninguna alerta llegaría a ese celular.
  if (onEas && env.EAS_BUILD_PLATFORM === 'android' && !env.GOOGLE_SERVICES_JSON) out.push('falta GOOGLE_SERVICES_JSON (archivo de Firebase en las variables de EAS): sin él no llegan los avisos en Android');
  for (const p of [profile, profile.android, profile.ios]) {
    if (p?.developmentClient) out.push('developmentClient genera un build de desarrollo (__DEV__ activo)');
    if (/debug/i.test(`${p?.gradleCommand ?? ''} ${p?.buildConfiguration ?? ''}`)) out.push('compila en modo Debug (__DEV__ activo)');
    if (p?.env && p.env !== profile.env) out.push(...problems(name, { ...profile, android: {}, ios: {} }, { ...env, ...p.env }, onEas, devEnv));
  }
  return [...new Set(out)];
}

/** Variables EXPO_PUBLIC_* de los archivos .env que Expo leería al empaquetar en producción, de menor a mayor prioridad. */
function readEnvFiles(root, files = ['.env', '.env.production', '.env.local', '.env.production.local']) {
  const env = {};
  for (const file of files) {
    const path = join(root, file);
    if (!existsSync(path)) continue;
    for (const m of readFileSync(path, 'utf8').matchAll(/^\s*(?:export\s+)?(EXPO_PUBLIC_\w+)\s*=\s*["']?(.*?)["']?\s*$/gm)) env[m[1]] = m[2];
  }
  return env;
}

/** `{ perfil: problemas }`. En EAS, solo el perfil que se compila y con las variables reales; fuera, todos los de eas.json. */
function check(root, processEnv) {
  const { build } = JSON.parse(readFileSync(join(root, 'eas.json'), 'utf8'));
  const onEas = processEnv.EAS_BUILD === 'true';
  const names = onEas ? [processEnv.EAS_BUILD_PROFILE] : Object.keys(build);
  const devEnv = readEnvFiles(root, ['.env.development']);
  return Object.fromEntries(names.map((name) => {
    const profile = resolveProfile(build, name);
    return [name, problems(name, profile, onEas ? { ...readEnvFiles(root), ...profile.env, ...processEnv } : profile.env, onEas, devEnv)];
  }));
}

module.exports = { check };

if (require.main === module) {
  const result = check(join(__dirname, '..'), process.env);
  for (const [name, list] of Object.entries(result)) console.log(list.length ? `FALLA ${name}:\n  - ${list.join('\n  - ')}` : `OK    ${name}`);
  process.exit(Object.values(result).some((l) => l.length) ? 1 : 0);
}
