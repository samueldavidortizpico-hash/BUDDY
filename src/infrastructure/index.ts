/**
 * Elige la implementación de las cuentas: las del servidor (Cognito) en modo servidor, o las locales (este teléfono).
 * Las pantallas usan el mismo contrato (`@/domain/auth`) en los dos casos.
 */
import { BACKEND_CONFIG } from '@/config/env';
import { FEATURES } from '@/config/features';
import type { AuthService } from '@/domain/auth';

import { createCognitoAuthProvider } from './cognito-auth';
import { createLocalAuthProvider } from './local/auth';

let auth: AuthService | null = null;

export function getAuthService(): AuthService {
  auth ??= FEATURES.serverData && BACKEND_CONFIG.aws ? createCognitoAuthProvider() : createLocalAuthProvider();
  return auth;
}
