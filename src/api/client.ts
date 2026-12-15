/**
 * Cliente HTTP de la API. Nada de aquí escribe en la consola: ni cuerpos, ni cabeceras, ni tokens.
 *
 * - Tiempo límite por intento.
 * - Un reintento, solo en GET y solo si no hubo respuesta (red o tiempo). Una escritura nunca se repite sola.
 * - Ante un 401 renueva el token UNA vez y repite la petición (el servidor no llegó a procesarla). Si varias peticiones
 *   reciben 401 a la vez, la capa de sesión hace una sola renovación.
 */
import { AuthFlowError, type AuthFlowErrorCode } from '@/auth/errors';

import { ApiError, errorFromResponse, type ApiErrorCode } from './errors';
import type { Parse } from './parse';

export interface TokenSource {
  getAccessToken(rejected?: string): Promise<string>;
}

export interface ApiRequest<T> {
  method: 'GET' | 'PUT' | 'POST' | 'DELETE';
  path: string;
  body?: object;
  headers?: Record<string, string>;
  parse: Parse<T>;
  timeoutMs?: number;
}

/** `status` distingue, por ejemplo, 201 (creado) de 200 (reintento ya hecho). */
export interface ApiResponse<T> {
  status: number;
  data: T;
}

export interface ApiClient {
  request<T>(req: ApiRequest<T>): Promise<ApiResponse<T>>;
}

export const TIMEOUT_MS = 15_000;
const RETRY_DELAY_MS = 600;

const FROM_AUTH: Partial<Record<AuthFlowErrorCode, ApiErrorCode>> = {
  no_session: 'UNAUTHORIZED',
  network: 'NETWORK',
  storage: 'STORAGE',
  rate_limited: 'THROTTLED',
  not_configured: 'NOT_CONFIGURED',
};

export function createApiClient(deps: { baseUrl: string | null; tokens: TokenSource }): ApiClient {
  const { baseUrl, tokens } = deps;

  async function accessToken(rejected?: string): Promise<string> {
    try {
      return await tokens.getAccessToken(rejected);
    } catch (e) {
      throw new ApiError((e instanceof AuthFlowError && FROM_AUTH[e.code]) || 'UNKNOWN');
    }
  }

  /** Un intento: estado y cuerpo, o NETWORK / TIMEOUT. El tiempo límite cubre también la lectura del cuerpo. */
  async function attempt(req: ApiRequest<unknown>, token: string) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? TIMEOUT_MS);
    try {
      const res = await fetch(`${baseUrl}${req.path}`, {
        method: req.method,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          ...(req.body ? { 'Content-Type': 'application/json' } : {}),
          ...req.headers,
        },
        body: req.body ? JSON.stringify(req.body) : undefined,
        signal: controller.signal,
      });
      const text = await res.text();
      return { status: res.status, text, retryAfter: res.headers.get('retry-after') };
    } catch {
      throw new ApiError(controller.signal.aborted ? 'TIMEOUT' : 'NETWORK');
    } finally {
      clearTimeout(timer);
    }
  }

  async function send(req: ApiRequest<unknown>, token: string) {
    try {
      return await attempt(req, token);
    } catch (e) {
      if (req.method !== 'GET') throw e;
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      return attempt(req, token);
    }
  }

  return {
    async request(req) {
      if (!baseUrl) throw new ApiError('NOT_CONFIGURED');
      const token = await accessToken();
      let res = await send(req, token);
      if (res.status === 401) res = await send(req, await accessToken(token));

      let body: unknown = null;
      let readable = true;
      if (res.text) {
        try {
          body = JSON.parse(res.text);
        } catch {
          readable = false;
        }
      }
      if (res.status < 200 || res.status >= 300) throw errorFromResponse(res.status, body, res.retryAfter);
      if (!readable) throw new ApiError('BAD_RESPONSE', res.status);
      return { status: res.status, data: req.parse(body) };
    },
  };
}
