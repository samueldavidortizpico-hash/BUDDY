/** Fase 2: adultos mayores, consentimientos, invitaciones y vínculos. Datos ficticios [PRUEBA]. */
import { circleApi } from '../circle';
import { createApiClient } from '../client';
import { consentsApi } from '../consents';
import { eldersApi } from '../elders';

const http = jest.mocked(fetch);
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
const reply = (status: number, body?: unknown) => http.mockImplementationOnce(async () => json(status, body));
const refuse = (status: number, code: string) => reply(status, { code, message: 'texto', requestId: 'r' });
const sent = (i = -1) => {
  const [url, init] = http.mock.calls.at(i)!;
  return { route: `${init?.method} ${String(url).replace('https://api.prueba.invalid', '')}`, body: init?.body ? (JSON.parse(String(init.body)) as unknown) : null, headers: new Headers(init?.headers) };
};

const client = createApiClient({ baseUrl: 'https://api.prueba.invalid', tokens: { getAccessToken: async () => 'token' } });
let ids = 0;
const elders = () => eldersApi(client, () => `clave-prueba-${++ids}`);
const consents = consentsApi(client);
const circle = circleApi(client);

const input = { displayName: '[PRUEBA] Rosa', locale: 'es', timeZone: 'America/Bogota' } as const;
const elder = { elderId: 'e-1', displayName: '[PRUEBA] Rosa', locale: 'es', timeZone: 'America/Bogota', gender: null, birthYear: 1944, notes: null, phone: '+573000000000' };

beforeEach(() => http.mockReset());

describe('alta del adulto mayor', () => {
  const created = { elderId: 'e-1', loginId: 'abc0123xyz', temporaryPassword: 'Temporal-1' };

  it('devuelve el código y la contraseña temporal, que solo llega esta vez', async () => {
    reply(201, created);
    await expect(elders().createElder(input)).resolves.toEqual(created);
    expect(sent()).toMatchObject({ route: 'POST /elders', body: input });
    expect(sent().headers.get('idempotency-key')).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  });

  it('si se pierde la respuesta, reintentar usa la misma clave y no crea a otra persona', async () => {
    const api = elders();
    http.mockImplementationOnce(() => Promise.reject(new TypeError('Network request failed')));
    await expect(api.createElder(input)).rejects.toMatchObject({ code: 'NETWORK' });
    reply(200, { elderId: 'e-1', loginId: 'abc0123xyz' });
    await expect(api.createElder({ ...input })).resolves.toEqual({ ...created, temporaryPassword: null });
    expect(sent(0).headers.get('idempotency-key')).toBe(sent(1).headers.get('idempotency-key'));
  });

  it('tocar dos veces manda una sola petición; otra alta posterior usa otra clave', async () => {
    const api = elders();
    reply(201, created);
    await Promise.all([api.createElder(input), api.createElder(input)]);
    expect(http).toHaveBeenCalledTimes(1);
    reply(201, created);
    await api.createElder(input);
    expect(sent(0).headers.get('idempotency-key')).not.toBe(sent(1).headers.get('idempotency-key'));
  });

  it.each([[403, 'PLAN_REQUIRED'], [403, 'ROLE_NOT_ALLOWED'], [403, 'PROFILE_NOT_FOUND'], [409, 'CONFLICT'], [429, 'THROTTLED'], [400, 'INVALID_BODY']])('%s %s', async (status, code) => {
    refuse(status, code);
    await expect(elders().createElder(input)).rejects.toMatchObject({ code, status });
  });
});

describe('perfil y contraseña temporal', () => {
  it('lee y edita; loginId solo lo ve el cuidador principal', async () => {
    reply(200, elder);
    await expect(elders().getElder('e-1')).resolves.toEqual({ ...elder, loginId: null });
    reply(200, { ...elder, notes: 'x', loginId: 'abc0123xyz' });
    await expect(elders().updateElder('e-1', { notes: 'x' })).resolves.toMatchObject({ notes: 'x', loginId: 'abc0123xyz' });
    expect(sent()).toMatchObject({ route: 'PUT /elders/e-1/profile', body: { notes: 'x' } });
  });

  it('sin consentimiento da CONSENT_PENDING; sin vínculo, 404 sin más detalle', async () => {
    refuse(403, 'CONSENT_PENDING');
    await expect(elders().getElder('e-1')).rejects.toMatchObject({ code: 'CONSENT_PENDING' });
    refuse(404, 'NOT_FOUND');
    await expect(elders().getElder('otro')).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });

  it('genera otra contraseña temporal', async () => {
    reply(200, { temporaryPassword: 'Temporal-2' });
    await expect(elders().createTemporaryPassword('e-1')).resolves.toBe('Temporal-2');
    expect(sent()).toMatchObject({ route: 'POST /elders/e-1/temporary-password', body: null });
  });

  it('un id raro no puede cambiar la ruta', async () => {
    reply(200, elder);
    await elders().getElder('../me?x=1');
    expect(sent().route).toBe('GET /elders/..%2Fme%3Fx%3D1');
  });
});

describe('consentimiento', () => {
  const granted = { type: 'CARE_DATA', status: 'GRANTED', textVersion: 'v1', grantedAt: '2026-12-13T00:00:00Z', revokedAt: null };

  it('consultar, dar con la versión del texto y retirar', async () => {
    reply(200, { ...granted, status: 'NONE', textVersion: null, grantedAt: null });
    await expect(consents.getConsent('CARE_DATA')).resolves.toMatchObject({ status: 'NONE' });
    reply(200, granted);
    await expect(consents.grantConsent('CARE_DATA', { textVersion: 'v1' })).resolves.toEqual(granted);
    expect(sent()).toMatchObject({ route: 'PUT /me/consents/CARE_DATA', body: { textVersion: 'v1' } });
    reply(204);
    await expect(consents.revokeConsent('CARE_DATA')).resolves.toBeUndefined();
    expect(sent().route).toBe('DELETE /me/consents/CARE_DATA');
  });

  it('un cuidador no puede darlo por el adulto mayor', async () => {
    refuse(403, 'ROLE_NOT_ALLOWED');
    await expect(consents.grantConsent('CARE_DATA', { textVersion: 'v1' })).rejects.toMatchObject({ code: 'ROLE_NOT_ALLOWED' });
  });

  it('un estado que no se entiende es un error, nunca un "sí"', async () => {
    reply(200, { ...granted, status: 'OTRO' });
    await expect(consents.getConsent('CARE_DATA')).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });
});

describe('invitaciones', () => {
  it('crear, listar y anular', async () => {
    const invite = { inviteId: 'i-1', kind: 'FAMILY', expiresAt: '2026-12-13T00:30:00Z' };
    reply(201, { ...invite, code: 'ABCD2345' });
    await expect(circle.createInvite('e-1', 'FAMILY')).resolves.toMatchObject({ code: 'ABCD2345' });
    expect(sent()).toMatchObject({ route: 'POST /elders/e-1/invites', body: { kind: 'FAMILY' } });
    reply(200, { invites: [{ ...invite, createdAt: '2026-12-13T00:00:00Z' }] });
    await expect(circle.getInvites('e-1')).resolves.toHaveLength(1);
    reply(204);
    await circle.revokeInvite('e-1', 'i-1');
    expect(sent().route).toBe('DELETE /elders/e-1/invites/i-1');
  });

  it('canjear, con nombre si todavía no hay perfil', async () => {
    reply(200, { elderId: 'e-1', linkRole: 'NURSE' });
    await expect(circle.redeemInvite({ code: 'abcd-2345', displayName: '[PRUEBA] Luz' })).resolves.toEqual({ elderId: 'e-1', linkRole: 'NURSE' });
    expect(sent()).toMatchObject({ route: 'POST /invites/redeem', body: { code: 'abcd-2345', displayName: '[PRUEBA] Luz' } });
  });

  it.each([[404, 'INVITE_INVALID'], [409, 'CONFLICT'], [403, 'PLAN_REQUIRED'], [429, 'THROTTLED']])('canje rechazado: %s %s, sin repetirlo solo (cuenta intentos)', async (status, code) => {
    refuse(status, code);
    await expect(circle.redeemInvite({ code: 'ABCD2345' })).rejects.toMatchObject({ code, status });
    expect(http).toHaveBeenCalledTimes(1);
  });

  it('límite de invitaciones', async () => {
    refuse(409, 'INVITE_LIMIT_REACHED');
    await expect(circle.createInvite('e-1', 'NURSE')).rejects.toMatchObject({ code: 'INVITE_LIMIT_REACHED' });
  });
});

describe('vínculos', () => {
  it('listar, quitar y entregar el papel principal', async () => {
    const link = { caregiverId: 'c-1', displayName: null, linkRole: 'ADMIN', isPrimary: true, status: 'ACTIVE', escalationOrder: 1 };
    reply(200, { links: [link, { ...link, caregiverId: 'c-2', linkRole: null, isPrimary: false }] });
    await expect(circle.getElderLinks('e-1')).resolves.toMatchObject([{ linkRole: 'ADMIN' }, { linkRole: null }]);
    reply(204);
    await circle.revokeLink('e-1', 'c-2');
    expect(sent().route).toBe('DELETE /elders/e-1/links/c-2');
    reply(204);
    await circle.transferPrimary('e-1', 'c-2');
    expect(sent()).toMatchObject({ route: 'PUT /elders/e-1/primary', body: { caregiverId: 'c-2' } });
  });

  it('el principal no puede quitarse; un destino no válido da 404', async () => {
    refuse(409, 'CONFLICT');
    await expect(circle.revokeLink('e-1', 'c-1')).rejects.toMatchObject({ code: 'CONFLICT' });
    refuse(404, 'NOT_FOUND');
    await expect(circle.transferPrimary('e-1', 'c-9')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
