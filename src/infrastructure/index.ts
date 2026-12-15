/**
 * Elige la implementación de autenticación. Hoy solo existe la local (cuentas en este teléfono). El proveedor de
 * Las cuentas del servidor (Cognito) están en `@/auth` y `@/api`, todavía sin conectar a las pantallas.
 */
import type { AuthService } from '@/domain/auth';

import { createLocalAuthProvider } from './local/auth';

let auth: AuthService | null = null;

export function getAuthService(): AuthService {
  auth ??= createLocalAuthProvider();
  return auth;
}
