/**
 * Única puerta de los tokens al disco: expo-secure-store (Keychain / Keystore). `THIS_DEVICE_ONLY`: no pasan a otro iPhone
 * con una copia; dos teléfonos con el mismo refresh se anularían la sesión el uno al otro (rotación).
 * En web, que es solo para desarrollo, viven en memoria: nunca en AsyncStorage ni en localStorage.
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { AuthFlowError } from './errors';

export interface SecureKeys {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const WRITE_ATTEMPTS = 3;

async function guarded<T>(work: () => Promise<T>, attempts = 1): Promise<T> {
  for (let left = attempts; ; left--) {
    try {
      return await work();
    } catch {
      if (left <= 1) throw new AuthFlowError('storage');
    }
  }
}

function memoryKeys(): SecureKeys {
  const data = new Map<string, string>();
  return {
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => void data.set(k, v),
    removeItem: async (k) => void data.delete(k),
  };
}

export const secureKeys: SecureKeys =
  Platform.OS === 'web'
    ? memoryKeys()
    : {
        getItem: (k) => guarded(() => SecureStore.getItemAsync(k, OPTIONS)),
        // Perder el refresh recién rotado cierra la sesión: se insiste antes de rendirse.
        setItem: (k, v) => guarded(() => SecureStore.setItemAsync(k, v, OPTIONS), WRITE_ATTEMPTS),
        removeItem: (k) => guarded(() => SecureStore.deleteItemAsync(k, OPTIONS), WRITE_ATTEMPTS),
      };

export const scoped = (keys: SecureKeys, prefix: string): SecureKeys => ({
  getItem: (k) => keys.getItem(prefix + k),
  setItem: (k, v) => keys.setItem(prefix + k, v),
  removeItem: (k) => keys.removeItem(prefix + k),
});
