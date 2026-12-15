/** El cifrado de la base no se puede apagar fuera de desarrollo (2026-12-12). El paquete real: npm run check:encryption. */
import { encryptsStorage } from '../features';

const VALUES = [undefined, '', '0', '1', 'true', 'on'];

it('fuera de desarrollo cifra siempre, con cualquier variable de entorno', () => {
  for (const test of [true, false]) for (const plainDevDb of VALUES) expect(encryptsStorage({ dev: false, test, plainDevDb })).toBe(true);
});

it('en desarrollo también cifra por defecto: solo lo apaga el valor exacto "1"', () => {
  expect(VALUES.filter((plainDevDb) => !encryptsStorage({ dev: true, test: false, plainDevDb }))).toEqual(['1']);
});
