/**
 * Errores de la API. Se decide por `code`, nunca por `message`. `requestId` sirve para pedir soporte. Ni el mensaje ni el
 * objeto llevan datos de la petición o de la respuesta.
 */

/** Códigos del contrato (docs/backend/openapi.yaml, `Error.code`). `contract.test.ts` avisa si cambian. */
export const SERVER_ERROR_CODES = [
  'UNAUTHORIZED', 'PROFILE_NOT_FOUND', 'NOT_FOUND', 'INVALID_BODY', 'INVALID_PUSH_TOKEN', 'DEVICE_LIMIT_REACHED', 'CONFLICT',
  'ROLE_NOT_ALLOWED', 'CONSENT_PENDING', 'PLAN_REQUIRED', 'THROTTLED', 'INVITE_INVALID', 'INVITE_LIMIT_REACHED',
  'VERSION_CONFLICT', 'CARE_LIMIT_REACHED', 'INTERNAL',
] as const;

/**
 * Anunciados para el contrato 0.8.0, todavía sin publicar (2026-12-13). Ya se reconocen, para que la app no falle el día que el
 * servidor los mande. Al copiar ese contrato, `contract.test.ts` falla hasta pasarlos a la lista de arriba.
 *
 * `OCCURRENCE_FUTURE_DAY` (400): se intentó marcar una toma de mañana en adelante, según el día del adulto mayor. Las de hoy sí
 * se pueden, aunque falte su hora. Nada cambió: avisar, sacar la respuesta de la cola sin red y no reintentar.
 */
export const ANNOUNCED_ERROR_CODES = ['OCCURRENCE_FUTURE_DAY'] as const;

const KNOWN_CODES = [...SERVER_ERROR_CODES, ...ANNOUNCED_ERROR_CODES];
export type ServerErrorCode = (typeof KNOWN_CODES)[number];

export type ApiErrorCode =
  | ServerErrorCode
  /** Sin conexión. */
  | 'NETWORK'
  | 'TIMEOUT'
  /** La respuesta no cumple el contrato. */
  | 'BAD_RESPONSE'
  /** El teléfono no dejó leer la sesión guardada. La sesión sigue abierta. */
  | 'STORAGE'
  /** El teléfono no pudo obtener su token de avisos (sin red, sin build propio o sin FCM). */
  | 'PUSH_TOKEN_UNAVAILABLE'
  | 'NOT_CONFIGURED'
  | 'UNKNOWN';

export class ApiError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    public readonly status: number | null = null,
    public readonly requestId: string | null = null,
    /** Solo si el servidor lo dijo (`Retry-After`). */
    public readonly retryAfterMs: number | null = null,
  ) {
    super(`API ${code}${status ? ` (${status})` : ''}`);
    this.name = 'ApiError';
  }
}

/** `if (isApiError(e, 'CONSENT_PENDING')) …` */
export const isApiError = (e: unknown, ...codes: ApiErrorCode[]): e is ApiError =>
  e instanceof ApiError && (codes.length === 0 || codes.includes(e.code));

/** Lo que responde API Gateway antes de la Lambda llega sin `code`: se deduce del estado. */
const BY_STATUS: Record<number, ServerErrorCode> = { 400: 'INVALID_BODY', 401: 'UNAUTHORIZED', 404: 'NOT_FOUND', 409: 'CONFLICT', 429: 'THROTTLED' };

export function errorFromResponse(status: number, body: unknown, retryAfter: string | null): ApiError {
  const { code, requestId } = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const known = KNOWN_CODES.find((c) => c === code);
  const seconds = Number(retryAfter);
  return new ApiError(
    known ?? BY_STATUS[status] ?? (status >= 500 ? 'INTERNAL' : 'UNKNOWN'),
    status,
    typeof requestId === 'string' ? requestId : null,
    retryAfter && seconds >= 0 ? seconds * 1000 : null,
  );
}
