/**
 * Entrada pública de la sesión con el servidor. Las pantallas usan esto; los tokens no salen de aquí.
 * Es independiente de las cuentas locales de `@/state/session`, que siguen igual hasta que las pantallas se conecten.
 */
import { useSyncExternalStore } from 'react';

import { unregisterDevice } from '@/api';

import { authService } from './instance';
import type { SessionState } from './service';

export const login = authService.login;
export const completeNewPassword = authService.completeNewPassword;
export const refreshSession = authService.refreshSession;

export interface LogoutResult {
  /**
   * `false`: no se pudo avisar al servidor (sin red) y este celular puede seguir recibiendo avisos de la cuenta que salió.
   * La sesión sí se cerró. La pantalla debe decirlo.
   */
  deviceUnregistered: boolean;
}

/** Desregistra este celular y borra los tokens, en ese orden: después ya no hay con qué autorizar la petición. */
export async function logout(): Promise<LogoutResult> {
  await authService.ready();
  let deviceUnregistered = true;
  if (authService.getState().status === 'signedIn') {
    deviceUnregistered = await unregisterDevice().then(
      () => true,
      () => false,
    );
  }
  await authService.signOut();
  return { deviceUnregistered };
}

function subscribe(onChange: () => void): () => void {
  void authService.ready();
  return authService.subscribe(onChange);
}

/** Estado de la sesión. La primera pantalla que lo usa carga la sesión guardada; no hace falta un proveedor. */
export const useSession = (): SessionState => useSyncExternalStore(subscribe, authService.getState, authService.getState);

export { AuthFlowError, isAuthFlowError, type AuthFlowErrorCode } from './errors';
export { normalizeLoginId } from './login-id';
export type { AuthRole, LoginInput, LoginResult, SessionEndReason, SessionState } from './service';
