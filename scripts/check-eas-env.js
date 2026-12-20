/**
 * Un build de producción de EAS no puede llevar los interruptores de desarrollo: base sin cifrar y pantalla de pruebas (2026-12-13).
 *
 * - En EAS corre solo, antes de instalar (`eas-build-pre-install`), y hace fallar el build. Revisa lo que de verdad llega:
 *   las variables guardadas en el servidor de Expo, las del perfil y los archivos .env que se hayan subido.
 * - En local y en CI (`npm run check:eas`) revisa todos los perfiles de eas.json. Las variables del servidor no se ven ahí.
 *
 * Es estricto por defecto: solo `development` y `preview`, y solo con distribución interna, pueden abrir sin cifrar.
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

const isTestBuild = (name, profile) => ['development', 'preview'].includes(name) && profile.distribution === 'internal';

/** Problemas de un perfil con las variables que recibiría. Lista vacía: puede compilarse. */
function problems(name, profile, env, onEas = false) {
  const out = [];
  for (const v of ['EXPO_PUBLIC_PLAIN_DEV_DB', 'EXPO_PUBLIC_DEV_SANDBOX']) {
    if (env[v] !== undefined && name !== 'development') out.push(`${v} está definida: es solo para desarrollo`);
  }
  if (isTestBuild(name, profile)) return out;
  if (env.EXPO_PUBLIC_BUILD_PROFILE !== 'production') out.push(`EXPO_PUBLIC_BUILD_PROFILE debe ser "production" y es "${env.EXPO_PUBLIC_BUILD_PROFILE ?? ''}"`);
  if ((profile.environment ?? 'production') !== 'production') out.push(`usa las variables de "${profile.environment}", no las de producción`);
  // Galería de componentes y plan de prueba: solo para capturas, nunca en la tienda.
  if (env.EXPO_PUBLIC_DEV_TOOLS !== undefined) out.push('EXPO_PUBLIC_DEV_TOOLS está definida: es solo para capturas de desarrollo');
  // En EAS se ven las variables reales: sin servidor, la app de la tienda guardaría todo solo en el teléfono.
  if (onEas && env.EXPO_PUBLIC_BACKEND !== 'aws') out.push(`EXPO_PUBLIC_BACKEND debe ser "aws" y es "${env.EXPO_PUBLIC_BACKEND ?? ''}"`);
  for (const p of [profile, profile.android, profile.ios]) {
    if (p?.developmentClient) out.push('developmentClient genera un build de desarrollo (__DEV__ activo)');
    if (/debug/i.test(`${p?.gradleCommand ?? ''} ${p?.buildConfiguration ?? ''}`)) out.push('compila en modo Debug (__DEV__ activo)');
    if (p?.env && p.env !== profile.env) out.push(...problems(name, { ...profile, android: {}, ios: {} }, { ...env, ...p.env }, onEas));
  }
  return [...new Set(out)];
}

/** Variables EXPO_PUBLIC_* de los archivos .env que Expo leería al empaquetar en producción, de menor a mayor prioridad. */
function readEnvFiles(root) {
  const env = {};
  for (const file of ['.env', '.env.production', '.env.local', '.env.production.local']) {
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
  return Object.fromEntries(names.map((name) => {
    const profile = resolveProfile(build, name);
    return [name, problems(name, profile, onEas ? { ...readEnvFiles(root), ...profile.env, ...processEnv } : profile.env, onEas)];
  }));
}

module.exports = { check };

if (require.main === module) {
  const result = check(join(__dirname, '..'), process.env);
  for (const [name, list] of Object.entries(result)) console.log(list.length ? `FALLA ${name}:\n  - ${list.join('\n  - ')}` : `OK    ${name}`);
  process.exit(Object.values(result).some((l) => l.length) ? 1 : 0);
}
