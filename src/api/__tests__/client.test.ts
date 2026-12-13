import { AuthFlowError } from '@/auth/errors';

import { createApiClient } from '../client';
import { isApiError, SERVER_ERROR_CODES } from '../errors';
import { nothing, object, str } from '../parse';

const BASE = 'https://api.prueba.invalid';
const parse = object<{ ok: string }>({ ok: str });
const json = (status: number, body: unknown, headers?: Record<string, string>) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
const offline = () => Promise.reject(new TypeError('Network request failed'));
const http = jest.mocked(fetch);

function setup() {
  const tokens = { getAccessToken: jest.fn(async (rejected?: string) => (rejected ? 'token-nuevo' : 'token-viejo')) };
  return { tokens, api: createApiClient({ baseUrl: BASE, tokens }) };
}
const get = { method: 'GET', path: '/me', parse } as const;

beforeEach(() => http.mockReset());

it('manda el token y devuelve el cuerpo ya validado', async () => {
  http.mockResolvedValueOnce(json(200, { ok: 'sí', deMás: 1 }));
  await expect(setup().api.request(get)).resolves.toEqual({ status: 200, data: { ok: 'sí' } });
  expect(http.mock.calls[0][0]).toBe(`${BASE}/me`);
  expect(http.mock.calls[0][1]).toMatchObject({ method: 'GET', headers: { Authorization: 'Bearer token-viejo' } });
});

describe('reintentos', () => {
  it('GET se repite una vez si falla la red', async () => {
    http.mockImplementationOnce(offline).mockResolvedValueOnce(json(200, { ok: 'sí' }));
    await expect(setup().api.request(get)).resolves.toMatchObject({ status: 200 });
    http.mockReset().mockImplementation(offline);
    await expect(setup().api.request(get)).rejects.toMatchObject({ code: 'NETWORK', status: null });
    expect(http).toHaveBeenCalledTimes(2);
  });

  it.each(['PUT', 'POST', 'DELETE'] as const)('%s no se repite nunca por la red', async (method) => {
    http.mockImplementation(offline);
    await expect(setup().api.request({ ...get, method, body: {} })).rejects.toMatchObject({ code: 'NETWORK' });
    expect(http).toHaveBeenCalledTimes(1);
  });

  it('un 5xx o un 429 no se repiten: hubo respuesta', async () => {
    http.mockImplementation(async () => json(500, { code: 'INTERNAL', requestId: 'r-1' }));
    await expect(setup().api.request(get)).rejects.toMatchObject({ code: 'INTERNAL', requestId: 'r-1' });
    expect(http).toHaveBeenCalledTimes(1);
  });

  it('corta la petición al pasar el tiempo límite', async () => {
    http.mockImplementation((_url, init) => new Promise((_ok, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('AbortError')))));
    await expect(setup().api.request({ ...get, method: 'POST', timeoutMs: 20 })).rejects.toMatchObject({ code: 'TIMEOUT' });
  });
});

describe('401', () => {
  it('renueva una vez y repite la petición, también al escribir', async () => {
    http.mockResolvedValueOnce(json(401, { message: 'Unauthorized' })).mockResolvedValueOnce(json(204, undefined));
    const { api, tokens } = setup();
    await api.request({ method: 'PUT', path: '/me', body: { a: 1 }, parse: nothing });
    expect(tokens.getAccessToken.mock.calls).toEqual([[], ['token-viejo']]);
    expect(http.mock.calls[1][1]).toMatchObject({ body: '{"a":1}', headers: { Authorization: 'Bearer token-nuevo' } });
  });

  it('un segundo 401 se entrega como error, sin bucle', async () => {
    http.mockImplementation(async () => json(401, { message: 'Unauthorized' }));
    await expect(setup().api.request(get)).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });
    expect(http).toHaveBeenCalledTimes(2);
  });

  it('distingue sesión terminada, sin red al renovar y teléfono bloqueado', async () => {
    const { api, tokens } = setup();
    for (const [from, to] of [['no_session', 'UNAUTHORIZED'], ['network', 'NETWORK'], ['storage', 'STORAGE']] as const) {
      tokens.getAccessToken.mockRejectedValueOnce(new AuthFlowError(from));
      await expect(api.request(get)).rejects.toMatchObject({ code: to });
    }
    expect(http).not.toHaveBeenCalled();
  });
});

describe('errores tipados', () => {
  it.each(SERVER_ERROR_CODES)('%s llega por su código', async (code) => {
    http.mockResolvedValueOnce(json(403, { code, message: 'texto que puede cambiar', requestId: 'r-2' }));
    const e = await setup().api.request({ ...get, method: 'POST' }).catch((x: unknown) => x);
    expect(isApiError(e, code)).toBe(true);
    expect(e).toMatchObject({ status: 403, requestId: 'r-2' });
    expect(String(e)).not.toContain('texto que puede cambiar');
  });

  it('lo que API Gateway responde sin código se deduce del estado', async () => {
    http.mockResolvedValueOnce(json(429, { message: 'Too Many Requests' }, { 'retry-after': '7' }));
    await expect(setup().api.request(get)).rejects.toMatchObject({ code: 'THROTTLED', retryAfterMs: 7000 });
    http.mockResolvedValueOnce(json(404, { message: 'Not Found' }));
    await expect(setup().api.request(get)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    http.mockResolvedValueOnce(new Response('<html>502</html>', { status: 502 }));
    await expect(setup().api.request(get)).rejects.toMatchObject({ code: 'INTERNAL', status: 502 });
  });

  it('una respuesta que no cumple el contrato no llega a la pantalla', async () => {
    http.mockResolvedValueOnce(json(200, { ok: 5 }));
    await expect(setup().api.request(get)).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
    http.mockResolvedValueOnce(new Response('no es json', { status: 200 }));
    await expect(setup().api.request(get)).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });

  it('sin servidor configurado no hace ninguna petición', async () => {
    const api = createApiClient({ baseUrl: null, tokens: { getAccessToken: async () => 'x' } });
    await expect(api.request(get)).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
    expect(http).not.toHaveBeenCalled();
  });
});
