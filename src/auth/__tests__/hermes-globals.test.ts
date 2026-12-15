import { randomBytes } from 'crypto';

import { decodeBase64 } from '../hermes-globals';

it('decodifica igual que atob, con y sin relleno', () => {
  for (let size = 0; size < 70; size++) {
    const text = randomBytes(size).toString('base64');
    expect(decodeBase64(text)).toBe(Buffer.from(text, 'base64').toString('latin1'));
    expect(decodeBase64(text.replace(/=/g, ''))).toBe(Buffer.from(text, 'base64').toString('latin1'));
  }
  expect(() => decodeBase64('a*b')).toThrow();
});

it('si el motor no trae crypto ni atob, los pone', () => {
  const scope = globalThis as { crypto?: unknown; atob?: unknown };
  const saved = { crypto: Object.getOwnPropertyDescriptor(scope, 'crypto'), atob: Object.getOwnPropertyDescriptor(scope, 'atob') };
  Object.defineProperty(scope, 'crypto', { value: undefined, configurable: true, writable: true });
  Object.defineProperty(scope, 'atob', { value: undefined, configurable: true, writable: true });
  jest.isolateModules(() => void jest.requireActual('../hermes-globals'));
  expect(scope.crypto).toHaveProperty('getRandomValues');
  expect((scope.atob as typeof atob)('UHJ1ZWJh')).toBe('Prueba');
  for (const name of ['crypto', 'atob'] as const) if (saved[name]) Object.defineProperty(scope, name, saved[name]);
});
