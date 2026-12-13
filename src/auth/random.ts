/**
 * SRP necesita números aleatorios seguros y Hermes no siempre trae `crypto.getRandomValues`. Se usa el de expo-crypto, que
 * ya está en la app y funciona en Expo Go, en lugar de añadir react-native-get-random-values.
 * Importar ANTES que amazon-cognito-identity-js.
 */
import { getRandomValues } from 'expo-crypto';

const current = (globalThis as { crypto?: Crypto }).crypto;
if (!current?.getRandomValues) {
  Object.defineProperty(globalThis, 'crypto', { value: Object.assign(current ?? {}, { getRandomValues }), configurable: true, writable: true });
}
