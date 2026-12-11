/**
 * Elige la implementación de autenticación. Hoy solo existe la local (cuentas en este teléfono). El proveedor de
 * Cognito llegará detrás de `BACKEND_CONFIG` (src/config/env.ts); Supabase se eliminó el 2026-12-11 (auditoría S5).
 */
import type { AuthService } from '@/domain/auth';

import { createLocalAuthProvider } from './local/auth';

let auth: AuthService | null = null;

export function getAuthService(): AuthService {
  auth ??= createLocalAuthProvider();
  return auth;
}
