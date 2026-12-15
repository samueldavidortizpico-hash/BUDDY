/**
 * Lo que amazon-cognito-identity-js da por hecho y Hermes puede no traer. Solo se añade si falta. Importar ANTES que ella.
 * - `crypto.getRandomValues` (SRP): el de expo-crypto, que ya está en la app y funciona en Expo Go.
 * - `atob` (leer el token): sin él, la librería daría por mala cualquier sesión.
 */
import { getRandomValues } from 'expo-crypto';

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Acepta texto sin el relleno `=`, como llega en un JWT. */
export function decodeBase64(text: string): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const char of text.replace(/=+$/, '')) {
    const value = BASE64.indexOf(char);
    if (value < 0) throw new Error('Base64 no válido');
    buffer = ((buffer << 6) | value) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
}

const scope = globalThis as { crypto?: Partial<Crypto>; atob?: (text: string) => string };
if (!scope.crypto?.getRandomValues) {
  Object.defineProperty(scope, 'crypto', { value: Object.assign(scope.crypto ?? {}, { getRandomValues }), configurable: true, writable: true });
}
scope.atob ??= decodeBase64;
