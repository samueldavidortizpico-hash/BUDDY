/**
 * Comprueba que un paquete de PRODUCCIÓN no puede abrir la base sin cifrar ni trae la pantalla temporal de pruebas, aunque
 * alguien deje puestos los interruptores de desarrollo. Empaqueta Android e iOS con EXPO_PUBLIC_PLAIN_DEV_DB=1 y
 * EXPO_PUBLIC_DEV_SANDBOX=1, y busca en el resultado el nombre de esa base y la ruta y un texto de esa pantalla.
 * Con `--dev` empaqueta en desarrollo y exige lo contrario: demuestra que la búsqueda sí los encuentra cuando están.
 * Uso: npm run check:encryption
 */
import { execSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dev = process.argv.includes('--dev');
const out = mkdtempSync(join(tmpdir(), 'buddy-cifrado-'));
let failed = false;
try {
  execSync(`npx expo export --platform android --platform ios --no-bytecode ${dev ? '--dev ' : ''}--output-dir "${out}"`, {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, EXPO_PUBLIC_PLAIN_DEV_DB: '1', EXPO_PUBLIC_DEV_SANDBOX: '1', CI: '1' },
  });
  for (const platform of ['android', 'ios']) {
    const dir = join(out, '_expo', 'static', 'js', platform);
    const code = readdirSync(dir, { recursive: true }).filter((f) => /\.(js|hbc)$/.test(f)).map((f) => readFileSync(join(dir, f), 'latin1')).join('\n');
    const cipher = code.includes('buddy.db.key'); // control: si falta, se está mirando el archivo equivocado
    const plain = code.includes('buddy.db.dev');
    const route = /dev[\\/]+sandbox/.test(code);
    const screen = code.includes('Pruebas del servidor');
    const ok = cipher && plain === dev && route === dev && screen === dev;
    failed ||= !ok;
    console.log(`${ok ? 'OK   ' : 'FALLA'} ${platform} (${dev ? 'desarrollo' : 'producción'}): cifrado ${cipher ? 'presente' : 'AUSENTE'}, base sin cifrar ${plain ? 'presente' : 'ausente'}, pantalla de pruebas ${route || screen ? 'presente' : 'ausente'}`);
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
