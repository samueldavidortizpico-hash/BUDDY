import * as SecureStore from 'expo-secure-store';

import { secureKeys } from '../secure-store';

afterEach(() => jest.restoreAllMocks());

it('guarda solo en este dispositivo e insiste si el llavero falla: perder el refresh nuevo cerraría la sesión', async () => {
  const set = jest.spyOn(SecureStore, 'setItemAsync').mockRejectedValueOnce(new Error('ocupado')).mockRejectedValueOnce(new Error('ocupado'));
  await secureKeys.setItem('buddy.auth.prueba', 'valor');
  expect(set).toHaveBeenCalledTimes(3);
  expect(set).toHaveBeenLastCalledWith('buddy.auth.prueba', 'valor', { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  await expect(secureKeys.getItem('buddy.auth.prueba')).resolves.toBe('valor');
});

it('si no hay manera, da un error propio sin el valor', async () => {
  jest.spyOn(SecureStore, 'setItemAsync').mockRejectedValue(new Error('no se pudo guardar secreto-prueba'));
  const e = await secureKeys.setItem('k', 'secreto-prueba').catch((x: unknown) => x);
  expect(e).toMatchObject({ code: 'storage' });
  expect(String(e)).not.toContain('secreto-prueba');
  jest.spyOn(SecureStore, 'getItemAsync').mockRejectedValue(new Error('bloqueado'));
  await expect(secureKeys.getItem('k')).rejects.toMatchObject({ code: 'storage' });
});
