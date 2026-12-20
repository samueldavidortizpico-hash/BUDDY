/**
 * Sesión con Cognito (docs/backend/api-dev.md, "Autenticación"). SRP: la contraseña no viaja.
 *
 * Todo pasa por UNA cola (`exclusive`). La librería ya comparte una renovación en curso, pero si una lectura empezó antes de
 * que esa renovación guardara el refresh nuevo, la siguiente renueva con el viejo; dentro de la gracia de 60 s Cognito la
 * acepta y anula el refresh bueno. En el teléfono del adulto mayor eso cierra la sesión y él no sabe volver a entrar.
 *
 * Un error de red o del almacenamiento nunca termina la sesión: solo el rechazo del servidor.
 */
import './hermes-globals';
import './fast-srp';

import { CognitoAuth, CognitoAuthError, type SignInOutput } from 'amazon-cognito-identity-js';

import type { AwsConfig } from '@/config/env';

import { AuthFlowError, endsSession, toAuthFlowError } from './errors';
import { elderUsername } from './login-id';
import { scoped, type SecureKeys } from './secure-store';

/** Cuidador (también familiar y enfermera: entran por el mismo cliente) o adulto mayor. */
export type AuthRole = 'caregiver' | 'elder';

/** `expired`: cumplió su duración máxima. `revoked`: contraseña temporal nueva, cierre global o refresh inválido. */
export type SessionEndReason = 'logout' | 'expired' | 'revoked' | 'wrong_role';

export type SessionState =
  | { status: 'loading' }
  /** El almacenamiento seguro no respondió (teléfono bloqueado, por ejemplo). No es "sin sesión": reintentar con `refreshSession()`. */
  | { status: 'unavailable' }
  /** `reason: null` = nunca ha entrado, o dejó a medias el inicio. */
  | { status: 'signedOut'; role: AuthRole | null; reason: SessionEndReason | null }
  /** Primer inicio del adulto mayor. Después de `deadline` (ms) hay que entrar de nuevo. */
  | { status: 'newPasswordRequired'; role: AuthRole; deadline: number }
  /** `expiresAt` (ms): renovar NO lo alarga. Sirve para avisar con tiempo. */
  | { status: 'signedIn'; role: AuthRole; userId: string; startedAt: number; expiresAt: number };

export type SignedIn = Extract<SessionState, { status: 'signedIn' }>;

export type LoginInput = { role: 'caregiver'; email: string; password: string } | { role: 'elder'; loginId: string; password: string };
export type LoginResult = 'signedIn' | 'newPasswordRequired';

export interface AuthService {
  getState(): SessionState;
  subscribe(listener: () => void): () => void;
  /** Lee la sesión guardada, una sola vez. No usa la red: sin conexión, la sesión sigue abierta. */
  ready(): Promise<void>;
  login(input: LoginInput): Promise<LoginResult>;
  completeNewPassword(newPassword: string): Promise<void>;
  refreshSession(): Promise<SessionState>;
  /** Access token vigente; renueva 5 min antes de vencer. Con `rejected` (el que dio 401), renueva solo si sigue siendo el guardado. */
  getAccessToken(rejected?: string): Promise<string>;
  /** Borra los tokens y pide a Cognito que anule el refresh. */
  signOut(reason?: SessionEndReason): Promise<void>;
  /** Cuenta de cuidador (correo). Después llega un código por correo: `confirmSignUp`. */
  signUp(email: string, password: string): Promise<void>;
  confirmSignUp(email: string, code: string): Promise<void>;
  resendSignUpCode(email: string): Promise<void>;
  /** Recuperar: código por correo y después `confirmForgotPassword`. Nunca dice si el correo existe. */
  forgotPassword(email: string): Promise<void>;
  /**
   * Contraseña nueva con el código y CIERRE DE TODAS LAS SESIONES (api-dev.md: sin él, las abiertas antes siguen vivas hasta 30
   * días). Termina sin sesión: hay que entrar con la contraseña nueva.
   */
  confirmForgotPassword(email: string, code: string, newPassword: string): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;
}

const DAY = 24 * 60 * 60_000;
/** Duración del refresh de cada cliente. La rotación no la alarga. */
export const SESSION_LIFETIME_MS: Record<AuthRole, number> = { caregiver: 30 * DAY, elder: 365 * DAY };
/** `AuthSessionValidity` del cliente. */
export const CHALLENGE_MS = 3 * 60_000;
const REFRESH_AHEAD_S = 5 * 60;
const CLOCK_SLACK_MS = 5 * 60_000;

const META = 'buddy.auth.session';
const ROLES: AuthRole[] = ['caregiver', 'elder'];
/** Lo que escribe la librería cuando recibe un almacenamiento propio. */
const TOKEN_KEYS = ['accessToken', 'idToken', 'refreshToken', 'clockDrift', 'clockDriftUnit', 'signInDetails', 'deviceMetadata'];

function parseMeta(raw: string | null): { role: AuthRole; userId: string; startedAt: number } | null {
  if (!raw) return null;
  try {
    const m: unknown = JSON.parse(raw);
    if (typeof m !== 'object' || m === null) return null;
    const { role, userId, startedAt } = m as Record<string, unknown>;
    return (role === 'caregiver' || role === 'elder') && typeof userId === 'string' && typeof startedAt === 'number' ? { role, userId, startedAt } : null;
  } catch {
    return null;
  }
}

export function createAuthService(deps: { config: AwsConfig | null; keys: SecureKeys }): AuthService {
  const { config, keys } = deps;

  let state: SessionState = { status: 'loading' };
  const listeners = new Set<() => void>();
  const set = (next: SessionState) => {
    state = next;
    listeners.forEach((l) => l());
  };

  let queue: Promise<unknown> = Promise.resolve();
  function exclusive<T>(work: () => Promise<T>): Promise<T> {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  }

  const tokens = (role: AuthRole) => scoped(keys, `buddy.auth.${role}.`);
  const clients = new Map<AuthRole, CognitoAuth>();
  function client(role: AuthRole): CognitoAuth {
    if (!config) throw new AuthFlowError('not_configured');
    let c = clients.get(role);
    if (!c) {
      c = new CognitoAuth({ userPoolId: config.userPoolId, clientId: config.clientIds[role], region: config.region, tokenRefreshThreshold: REFRESH_AHEAD_S }, tokens(role), false);
      clients.set(role, c);
    }
    return c;
  }

  const clearTokens = async (role: AuthRole) => {
    for (const k of TOKEN_KEYS) await tokens(role).removeItem(k);
  };

  const signedIn = (m: { role: AuthRole; userId: string; startedAt: number }): SignedIn => ({
    status: 'signedIn',
    ...m,
    expiresAt: m.startedAt + SESSION_LIFETIME_MS[m.role],
  });

  /** El servidor rechazó la sesión. Si el teléfono no deja borrar, la sesión igual termina: esos tokens ya no sirven. */
  async function endSession(s: SignedIn) {
    set({ status: 'signedOut', role: s.role, reason: Date.now() >= s.expiresAt - CLOCK_SLACK_MS ? 'expired' : 'revoked' });
    await keys.removeItem(META).catch(() => undefined);
    await clearTokens(s.role).catch(() => undefined);
  }

  async function restore() {
    try {
      const meta = parseMeta(await keys.getItem(META));
      if (!meta) set({ status: 'signedOut', role: null, reason: null });
      else if (await tokens(meta.role).getItem('refreshToken')) set(signedIn(meta));
      else await endSession(signedIn(meta));
    } catch {
      set({ status: 'unavailable' });
    }
  }
  let restoring: Promise<void> | null = null;
  function ready(): Promise<void> {
    restoring ??= exclusive(restore).then(() => {
      if (state.status === 'unavailable') restoring = null; // la próxima vez se vuelve a intentar
    });
    return restoring;
  }

  /** Último paso del inicio: con tokens guardados, la sesión solo existe cuando también quedó guardado de quién es. */
  async function finish(role: AuthRole, out: SignInOutput): Promise<LoginResult> {
    if (out.isSignedIn) {
      try {
        const { userSub } = await client(role).fetchAuthSession();
        if (!userSub) throw new AuthFlowError('unknown');
        const meta = { role, userId: userSub, startedAt: Date.now() };
        await keys.setItem(META, JSON.stringify(meta));
        set(signedIn(meta));
        return 'signedIn';
      } catch (e) {
        await clearTokens(role).catch(() => undefined);
        set({ status: 'signedOut', role, reason: null });
        throw toAuthFlowError(e);
      }
    }
    switch (out.nextStep.signInStep) {
      case 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED':
        set({ status: 'newPasswordRequired', role, deadline: Date.now() + CHALLENGE_MS });
        return 'newPasswordRequired';
      case 'CONFIRM_SIGN_UP':
        throw new AuthFlowError('user_not_confirmed');
      case 'RESET_PASSWORD':
        throw new AuthFlowError('password_reset_required');
      default:
        throw new AuthFlowError('unsupported_step');
    }
  }

  function tokenFor(decideForce: (s: SignedIn) => Promise<boolean>): Promise<string> {
    return exclusive(async () => {
      const s = state;
      if (s.status === 'unavailable') throw new AuthFlowError('storage');
      if (s.status !== 'signedIn') throw new AuthFlowError('no_session');
      try {
        const { tokens: t } = await client(s.role).fetchAuthSession({ forceRefresh: await decideForce(s) });
        if (t) return t.accessToken.toString();
      } catch (e) {
        if (!endsSession(e)) throw toAuthFlowError(e);
      }
      await endSession(s);
      throw new AuthFlowError('no_session');
    });
  }

  let refreshing: Promise<SessionState> | null = null;

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    ready,

    async login(input) {
      await ready();
      return exclusive(async () => {
        if (state.status === 'signedIn') throw new AuthFlowError('already_signed_in');
        if (state.status === 'unavailable') throw new AuthFlowError('storage');
        const c = client(input.role);
        const username = input.role === 'elder' ? elderUsername(input.loginId) : input.email.trim().toLowerCase();
        if (!username || !input.password) throw new AuthFlowError('invalid_credentials');
        // Restos de un inicio o un cierre interrumpidos: la librería los tomaría por una sesión abierta.
        for (const role of ROLES) await clearTokens(role);
        set({ status: 'signedOut', role: input.role, reason: null });
        try {
          return await finish(input.role, await c.signIn({ username, password: input.password }));
        } catch (e) {
          throw toAuthFlowError(e);
        }
      });
    },

    completeNewPassword: (newPassword) =>
      exclusive(async () => {
        const s = state;
        if (s.status !== 'newPasswordRequired') throw new AuthFlowError('challenge_expired');
        const expire = () => {
          set({ status: 'signedOut', role: s.role, reason: null });
          return new AuthFlowError('challenge_expired');
        };
        if (Date.now() >= s.deadline) throw expire();
        if (!newPassword) throw new AuthFlowError('invalid_new_password');
        try {
          await finish(s.role, await client(s.role).confirmSignIn({ challengeResponse: newPassword }));
        } catch (e) {
          const name = e instanceof Error ? e.name : '';
          if (name === 'NotAuthorizedException' || name === 'SignInException' || name === 'ExpiredCodeException') throw expire();
          // Una contraseña con espacios en los bordes ni siquiera pasa la validación de Cognito.
          if (name === 'InvalidParameterException') throw new AuthFlowError('invalid_new_password');
          throw toAuthFlowError(e);
        }
      }),

    refreshSession() {
      refreshing ??= (async () => {
        await ready();
        if (state.status === 'signedIn') {
          await tokenFor(async () => true).catch((e) => {
            if (!(e instanceof AuthFlowError && e.code === 'no_session')) throw e;
          });
        }
        return state;
      })().finally(() => {
        refreshing = null;
      });
      return refreshing;
    },

    async getAccessToken(rejected) {
      await ready();
      return tokenFor(async (s) => rejected !== undefined && (await tokens(s.role).getItem('accessToken')) === rejected);
    },

    async signUp(email, password) {
      try {
        await client('caregiver').signUp({ username: email.trim().toLowerCase(), password, options: { userAttributes: { email: email.trim().toLowerCase() } } });
      } catch (e) {
        throw e instanceof CognitoAuthError && e.name === 'InvalidPasswordException' ? new AuthFlowError('invalid_new_password') : toAuthFlowError(e);
      }
    },
    async confirmSignUp(email, code) {
      await client('caregiver').confirmSignUp({ username: email.trim().toLowerCase(), confirmationCode: code.trim() }).catch((e: unknown) => {
        throw toAuthFlowError(e);
      });
    },
    async resendSignUpCode(email) {
      await client('caregiver').resendSignUpCode({ username: email.trim().toLowerCase() }).catch((e: unknown) => {
        throw toAuthFlowError(e);
      });
    },
    async forgotPassword(email) {
      try {
        await client('caregiver').resetPassword({ username: email.trim().toLowerCase() });
      } catch (e) {
        // Un correo que no existe responde igual que uno que sí.
        const flow = toAuthFlowError(e);
        if (flow.code !== 'invalid_credentials') throw flow;
      }
    },
    async confirmForgotPassword(email, code, newPassword) {
      const username = email.trim().toLowerCase();
      const c = client('caregiver');
      try {
        await c.confirmResetPassword({ username, confirmationCode: code.trim(), newPassword });
      } catch (e) {
        throw e instanceof CognitoAuthError && e.name === 'InvalidPasswordException' ? new AuthFlowError('invalid_new_password') : toAuthFlowError(e);
      }
      // Entrar con la nueva y cerrar TODAS las sesiones, también esta.
      await ready();
      await exclusive(async () => {
        for (const role of ROLES) await clearTokens(role);
        try {
          const out = await c.signIn({ username, password: newPassword });
          if (out.isSignedIn) await c.signOut({ global: true });
        } catch (e) {
          throw toAuthFlowError(e);
        } finally {
          await clearTokens('caregiver').catch(() => undefined);
          await keys.removeItem(META).catch(() => undefined);
          set({ status: 'signedOut', role: 'caregiver', reason: null });
        }
      });
    },
    async changePassword(current, next) {
      await ready();
      const s = state;
      if (s.status !== 'signedIn') throw new AuthFlowError('no_session');
      try {
        await client(s.role).updatePassword({ oldPassword: current, newPassword: next });
      } catch (e) {
        throw e instanceof CognitoAuthError && e.name === 'InvalidPasswordException' ? new AuthFlowError('invalid_new_password') : toAuthFlowError(e);
      }
    },

    async signOut(reason = 'logout') {
      await ready();
      return exclusive(async () => {
        const s = state;
        if (s.status === 'unavailable') throw new AuthFlowError('storage');
        if (s.status === 'newPasswordRequired') set({ status: 'signedOut', role: s.role, reason: null });
        if (s.status !== 'signedIn') return;
        const c = client(s.role);
        // La librería borra los tokens, avisa y solo después pide anular el refresh: la pantalla no espera a la red.
        const off = c.listen((e) => {
          if (e.event === 'signedOut') set({ status: 'signedOut', role: s.role, reason });
        });
        try {
          await keys.removeItem(META);
          await c.signOut();
        } catch (e) {
          throw toAuthFlowError(e);
        } finally {
          off();
        }
      });
    },
  };
}
