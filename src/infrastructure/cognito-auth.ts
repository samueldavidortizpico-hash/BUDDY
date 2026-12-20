/**
 * Cuentas del servidor (Cognito, `@/auth`) detrás del mismo contrato que las cuentas locales: las pantallas no cambian.
 *
 * - Cuidador: correo y contraseña. Registro con código por correo; al entrar sin perfil en BUDDY se crea (`PUT /me`).
 * - Adulto mayor: código de acceso de 10 caracteres (en el campo del correo) y contraseña; la primera vez, la temporal que
 *   dio su cuidador y después una suya (`new_password`). Sus datos son los suyos: `ownerId` y `elderId` son él mismo.
 * - Cada cuenta entra solo por el cliente de su rol; con el otro, el servidor responde ROLE_NOT_ALLOWED y se dice.
 * - Las cuentas del adulto mayor las crea el servidor al dar de alta a la persona (`POST /elders`), nunca la app.
 *
 * Nada de aquí escribe contraseñas, códigos ni tokens en la consola.
 */
import { createTemporaryPassword, getElder, getMe, isApiError, putMe } from '@/api';
import { AuthFlowError, isAuthFlowError, login, logout, type SessionState } from '@/auth';
import { authService } from '@/auth/instance';
import { secureKeys } from '@/auth/secure-store';
import { AuthError, type AuthErrorCode, type AuthService, type AuthUser } from '@/domain/auth';
import type { Role } from '@/domain/types';

const PROFILE_KEY = 'buddy.auth.profile';
const NOT_HERE = 'Con BUDDY en línea esto se hace desde la ficha de la persona.';

const FROM_FLOW: Partial<Record<AuthFlowError['code'], AuthErrorCode>> = {
  invalid_credentials: 'invalid_credentials',
  invalid_login_id: 'invalid_credentials',
  invalid_new_password: 'weak_password',
  rate_limited: 'locked',
  network: 'network',
  not_configured: 'not_configured',
  user_not_confirmed: 'confirm_email',
  invalid_code: 'invalid_code',
  email_taken: 'email_taken',
  signup_not_allowed: 'forbidden',
  challenge_expired: 'invalid_credentials',
};

/** Error del servidor o de la red, con un mensaje que se puede mostrar tal cual. */
function toAuthError(e: unknown): AuthError {
  if (e instanceof AuthError) return e;
  if (e instanceof AuthFlowError) return new AuthError(FROM_FLOW[e.code] ?? 'unknown', e.message);
  if (isApiError(e, 'NETWORK', 'TIMEOUT')) return new AuthError('network', 'No hay conexión con BUDDY. Revisa internet e inténtalo de nuevo.');
  return new AuthError('unknown', 'No se pudo completar. Inténtalo de nuevo.');
}

interface Profile {
  userId: string;
  email: string;
  name: string;
}
async function readProfile(): Promise<Profile | null> {
  try {
    const raw = await secureKeys.getItem(PROFILE_KEY);
    return raw ? (JSON.parse(raw) as Profile) : null;
  } catch {
    return null;
  }
}
const writeProfile = (p: Profile) => secureKeys.setItem(PROFILE_KEY, JSON.stringify(p)).catch(() => undefined);

function userOf(s: SessionState, profile: Profile | null): AuthUser | null {
  if (s.status !== 'signedIn') return null;
  const known = profile?.userId === s.userId ? profile : null;
  const base = { id: s.userId, email: known?.email ?? '', name: known?.name ?? '', createdAt: new Date(s.startedAt).toISOString() };
  return s.role === 'elder' ? { ...base, role: 'elder', ownerId: s.userId, elderId: s.userId } : { ...base, role: 'caregiver' };
}

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Bogota';
  } catch {
    return 'America/Bogota';
  }
}

/** Perfil en BUDDY: lo crea si falta (cuidador) y devuelve el nombre que tiene. */
async function ensureProfile(role: Role, fallbackName: string): Promise<string> {
  const me = await getMe();
  if (me.status === 'ready') return me.me.displayName;
  if (role === 'elder') return fallbackName;
  return (await putMe({ displayName: fallbackName.slice(0, 80) || 'Cuidador', locale: 'es', timeZone: deviceTimeZone() })).displayName;
}

/** Termina de entrar: perfil en BUDDY y datos para mostrar. Si el servidor no responde, la sesión sigue abierta igual. */
async function finish(role: Role, email: string, name: string): Promise<AuthUser> {
  const s = authService.getState();
  if (s.status !== 'signedIn') throw new AuthError('unknown', 'No se pudo completar. Inténtalo de nuevo.');
  let displayName = name;
  try {
    displayName = await ensureProfile(role, name || email.split('@')[0]);
  } catch (e) {
    if (isApiError(e, 'ROLE_NOT_ALLOWED')) throw new AuthError('wrong_role', 'Esta cuenta es de otro tipo. Vuelve atrás y elige el tipo de cuenta correcto.');
    // Sin red: se completa en la próxima sincronización (`noProfile`).
  }
  const profile = { userId: s.userId, email, name: displayName };
  await writeProfile(profile);
  return userOf(s, profile)!;
}

export function createCognitoAuthProvider(): AuthService {
  let pendingElder = '';

  return {
    kind: 'cognito',

    async signUp({ email, password }) {
      try {
        await authService.signUp(email, password);
      } catch (e) {
        throw toAuthError(e);
      }
      // Todavía no hay sesión: la pantalla pide el código del correo (`confirmSignUp`).
      throw new AuthError('confirm_email', `Te enviamos un código a ${email.trim().toLowerCase()}. Escríbelo para terminar.`);
    },

    async confirmSignUp({ name, email, password, code }) {
      try {
        await authService.confirmSignUp(email, code);
        await login({ role: 'caregiver', email, password });
        return await finish('caregiver', email.trim().toLowerCase(), name.trim());
      } catch (e) {
        throw toAuthError(e);
      }
    },

    async resendSignUpCode(email) {
      try {
        await authService.resendSignUpCode(email);
      } catch (e) {
        throw toAuthError(e);
      }
    },

    async signIn({ email, password, role }) {
      const asElder = role === 'elder';
      const id = asElder ? email.trim().toUpperCase() : email.trim().toLowerCase();
      try {
        const result = asElder ? await login({ role: 'elder', loginId: id, password }) : await login({ role: 'caregiver', email: id, password });
        if (result === 'newPasswordRequired') {
          pendingElder = id;
          throw new AuthError('new_password', 'Es la primera vez: crea una contraseña nueva, que solo conozcan tú y tu familia.');
        }
        return await finish(asElder ? 'elder' : 'caregiver', id, '');
      } catch (e) {
        if (isAuthFlowError(e, 'already_signed_in')) await logout().catch(() => undefined);
        throw toAuthError(e);
      }
    },

    async completeNewPassword(password) {
      try {
        await authService.completeNewPassword(password);
        return await finish('elder', pendingElder, '');
      } catch (e) {
        throw toAuthError(e);
      }
    },

    async signOut() {
      // `logout` quita primero este celular de los avisos y después borra los tokens.
      await logout().catch(() => undefined);
      await secureKeys.removeItem(PROFILE_KEY).catch(() => undefined);
    },

    async getSession() {
      await authService.ready();
      return userOf(authService.getState(), await readProfile());
    },

    onAuthStateChange(listener) {
      let last: string | null = null;
      return authService.subscribe(() => {
        void readProfile().then((p) => {
          const user = userOf(authService.getState(), p);
          const key = user ? `${user.id}:${user.role}` : null;
          if (key !== last) {
            last = key;
            listener(user);
          }
        });
      });
    },

    async resetPassword(email) {
      try {
        await authService.forgotPassword(email);
        return { sent: true, message: 'Si el correo tiene una cuenta, te llegará un código para crear una contraseña nueva.' };
      } catch (e) {
        throw toAuthError(e);
      }
    },

    async recoverWithCode({ email, code, next }) {
      try {
        // Cambia la contraseña y cierra la sesión en TODOS los celulares, también en este.
        await authService.confirmForgotPassword(email, code, next);
      } catch (e) {
        throw toAuthError(e);
      }
    },

    async updatePassword({ current, next }) {
      try {
        await authService.changePassword(current, next);
      } catch (e) {
        throw toAuthError(e);
      }
    },

    // Borrar la cuenta tiene 7 días de gracia y su propia pantalla (`DELETE /me`, Ajustes).
    async deleteAccount() {
      throw new AuthError('not_configured', 'Usa "Eliminar mi cuenta" en Ajustes: queda programado y puedes cancelarlo durante 7 días.');
    },

    // El acceso del adulto mayor lo crea el servidor al registrar a la persona: código y contraseña temporal.
    async createManagedAccount() {
      throw new AuthError('not_configured', NOT_HERE);
    },
    async resetManagedPassword({ elderId, role }) {
      if (role === 'nurse') throw new AuthError('not_configured', NOT_HERE);
      try {
        await createTemporaryPassword(elderId);
      } catch (e) {
        throw toAuthError(e);
      }
    },
    async revokeManagedAccount() {
      throw new AuthError('not_configured', NOT_HERE);
    },
    async changeManagedEmail() {
      throw new AuthError('not_configured', NOT_HERE);
    },
    async managedAccount({ elderId, role }) {
      if (role === 'nurse') return null;
      const elder = await getElder(elderId).catch(() => null);
      return elder?.loginId ? { email: elder.loginId, revoked: false } : null;
    },
  };
}
