/**
 * Errores de sesión. Se decide por `code`, nunca por el texto. Ni el mensaje ni el objeto llevan el usuario, la contraseña
 * o un token: se pueden mostrar y registrar sin filtrar nada.
 */
import { CognitoAuthError } from 'amazon-cognito-identity-js';

export type AuthFlowErrorCode =
  /** Usuario o contraseña incorrectos, o contraseña temporal vencida (24 h): Cognito no los distingue. */
  | 'invalid_credentials'
  /** El identificador del adulto mayor no tiene 10 caracteres válidos. No se llamó al servidor. */
  | 'invalid_login_id'
  /** La contraseña nueva no cumple la política del servidor. Se puede intentar otra. */
  | 'invalid_new_password'
  /** Pasaron los 3 minutos para crear la contraseña, o no hay ninguna pendiente. Hay que entrar de nuevo. */
  | 'challenge_expired'
  /** Ya hay una sesión abierta: primero `logout()`. */
  | 'already_signed_in'
  /** No hay sesión, o el servidor la terminó. `useSession()` dice por qué. */
  | 'no_session'
  | 'rate_limited'
  /** Sin respuesta del servidor. Los tokens siguen guardados. */
  | 'network'
  /** El almacenamiento seguro del teléfono no respondió. Los tokens siguen guardados. */
  | 'storage'
  | 'user_not_confirmed'
  | 'password_reset_required'
  /** La cuenta pide un paso que la app todavía no tiene (por ejemplo, un código de verificación). */
  | 'unsupported_step'
  | 'not_configured'
  /** Registro y recuperación: el código del correo no coincide o venció. */
  | 'invalid_code'
  /** Ya existe una cuenta con ese correo. */
  | 'email_taken'
  /** El servidor no admite registros con ese correo (en dev, solo cuentas de prueba). */
  | 'signup_not_allowed'
  | 'unknown';

const MESSAGE: Record<AuthFlowErrorCode, string> = {
  invalid_credentials: 'El usuario o la contraseña no son correctos.',
  invalid_login_id: 'El código de acceso debe tener 10 letras o números.',
  invalid_new_password: 'Esa contraseña no cumple los requisitos.',
  challenge_expired: 'Pasó mucho tiempo. Hay que entrar de nuevo.',
  already_signed_in: 'Ya hay una sesión abierta en este teléfono.',
  no_session: 'La sesión terminó. Hay que entrar de nuevo.',
  rate_limited: 'Demasiados intentos. Espera unos minutos.',
  network: 'No hay conexión con BUDDY.',
  storage: 'El teléfono no dejó leer o guardar la sesión.',
  user_not_confirmed: 'La cuenta todavía no está confirmada.',
  password_reset_required: 'Hay que restablecer la contraseña.',
  unsupported_step: 'Esta cuenta pide un paso que BUDDY todavía no tiene.',
  not_configured: 'El servidor de BUDDY no está configurado.',
  invalid_code: 'El código no es correcto o ya venció. Revisa el correo o pide otro.',
  email_taken: 'Ya hay una cuenta con ese correo. Inicia sesión o recupera la contraseña.',
  signup_not_allowed: 'Por ahora no se pueden crear cuentas con ese correo.',
  unknown: 'No se pudo completar. Inténtalo de nuevo.',
};

export class AuthFlowError extends Error {
  constructor(
    public readonly code: AuthFlowErrorCode,
    /** Solo el NOMBRE del error original (por ejemplo `NotAuthorizedException`), para soporte. Nunca su texto. */
    public readonly cause: string | null = null,
  ) {
    super(MESSAGE[code]);
    this.name = 'AuthFlowError';
  }
}

export const isAuthFlowError = (e: unknown, code?: AuthFlowErrorCode): e is AuthFlowError =>
  e instanceof AuthFlowError && (code === undefined || e.code === code);

const BY_NAME: Record<string, AuthFlowErrorCode> = {
  NotAuthorizedException: 'invalid_credentials',
  UserNotFoundException: 'invalid_credentials',
  InvalidPasswordException: 'invalid_new_password',
  PasswordHistoryPolicyViolationException: 'invalid_new_password',
  UserNotConfirmedException: 'user_not_confirmed',
  PasswordResetRequiredException: 'password_reset_required',
  TooManyRequestsException: 'rate_limited',
  LimitExceededException: 'rate_limited',
  TooManyFailedAttemptsException: 'rate_limited',
  CodeMismatchException: 'invalid_code',
  ExpiredCodeException: 'invalid_code',
  UsernameExistsException: 'email_taken',
  UserLambdaValidationException: 'signup_not_allowed',
  NetworkError: 'network',
  RequestTimeoutError: 'network',
};

/** Traduce por el NOMBRE de la excepción (docs/backend/api-dev.md). El error original se descarta: su texto no se controla. */
export function toAuthFlowError(e: unknown): AuthFlowError {
  if (e instanceof AuthFlowError) return e;
  const name = e instanceof Error ? e.name : null;
  return new AuthFlowError((e instanceof CognitoAuthError && BY_NAME[e.name]) || 'unknown', name);
}

/** El servidor rechazó el refresh: la sesión terminó. Un error de red o del teléfono nunca entra aquí. */
export const endsSession = (e: unknown): boolean =>
  e instanceof CognitoAuthError &&
  ['NotAuthorizedException', 'RefreshTokenReuseException', 'TokenRevokedException', 'UserNotFoundException', 'UserNotConfirmedException', 'PasswordResetRequiredException'].includes(e.name);
