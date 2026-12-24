/** Contrato 1.0.0, fases D a F: existencias, citas, resumen, ayuda, chequeo, alertas, contacto de confianza y /app-config. [PRUEBA] */
import { alertsApi } from '../alerts';
import { parseAppConfig, textHash } from '../app-config';
import { carePlanApi } from '../care-plan';
import { createApiClient } from '../client';

const http = jest.mocked(fetch);
const reply = (status: number, body?: unknown) => http.mockImplementationOnce(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));
const sent = () => {
  const [url, init] = http.mock.calls.at(-1)!;
  return { route: `${init?.method} ${String(url).replace('https://api.prueba.invalid', '')}`, body: init?.body ? (JSON.parse(String(init.body)) as unknown) : null, headers: new Headers(init?.headers) };
};
const client = createApiClient({ baseUrl: 'https://api.prueba.invalid', tokens: { getAccessToken: async () => 'token' } });
const care = carePlanApi(client);
const alerts = alertsApi(client);
beforeEach(() => http.mockReset());

it('existencias: envía la cantidad y la versión; dejar de contar (204) devuelve null', async () => {
  reply(200, { medId: 'm-1', quantity: 29.5, alertDays: 5, countedAt: '2026-12-20T00:00:00Z', version: 3 });
  await expect(care.saveStock('e-1', 'm-1', { quantity: 29.5, version: 2 })).resolves.toMatchObject({ quantity: 29.5, version: 3 });
  expect(sent()).toMatchObject({ route: 'PUT /elders/e-1/medications/m-1/stock', body: { quantity: 29.5, version: 2 } });
  reply(204);
  await expect(care.saveStock('e-1', 'm-1', { quantity: null, version: 3 })).resolves.toBeNull();
});

it('resumen: hoy por defecto u otro día con ?date; solo cuentas', async () => {
  const summary = { timeZone: 'America/Bogota', today: '2026-12-20', date: '2026-12-19', doses: { total: 3, taken: 1, skipped: 0, unconfirmed: 1, upcoming: 1 }, checkin: null, lastSeenAt: null };
  reply(200, summary);
  await expect(care.getSummary('e-1', '2026-12-19')).resolves.toEqual(summary);
  expect(sent().route).toBe('GET /elders/e-1/summary?date=2026-12-19');
});

it('pedir ayuda: una clave por pulsación; un aviso que el servidor no conoce no se lee como enviado', async () => {
  reply(200, { alertId: 'a-1', merged: false, notice: 'ALGO_NUEVO', notifiedPeople: 0, simulated: true });
  await expect(alerts.requestHelp('clave-1')).resolves.toMatchObject({ notice: null, simulated: true });
  expect(sent().route).toBe('POST /me/help');
  expect(sent().headers.get('Idempotency-Key')).toBe('clave-1');
});

it('chequeo: el adulto mayor envía las tres respuestas tal cual', async () => {
  const answers = { q1: 'GOOD', q2: 'YES', q3: 'NO' } as const;
  reply(200, { date: '2026-12-20', answers, questionsVersion: 1, receivedAt: 'x' });
  await alerts.saveCheckin('2026-12-20', answers);
  expect(sent()).toMatchObject({ route: 'PUT /me/checkins/2026-12-20', body: { answers } });
});

it('alertas: un tipo desconocido se lee como genérico, nunca rompe la lista', async () => {
  reply(200, { alerts: [{ alertId: 'a-1', kind: 'OTRO_TIPO', openedAt: 'x', state: 'OPEN', seenBy: [], ackedBy: null }, { alertId: 'a-2', kind: 'CAREGIVER_NO_DEVICE', openedAt: 'x', state: 'OPEN', seenBy: [], ackedBy: null, caregiver: { userId: 'u', displayName: '[PRUEBA] Laura' } }] });
  const list = await alerts.getAlerts('e-1');
  expect(list.map((a) => a.kind)).toEqual([null, 'CAREGIVER_NO_DEVICE']);
  reply(200, { alertId: 'a-1', kind: 'HELP', openedAt: 'x', state: 'ACKED', seenBy: [], ackedBy: { userId: 'u', displayName: null, linkRole: 'ADMIN', at: 'x' } });
  await alerts.markAlert('e-1', 'a-1', 'ACKED');
  expect(sent()).toMatchObject({ route: 'PUT /elders/e-1/alerts/a-1', body: { status: 'ACKED' } });
});

it('contacto de confianza: vacío es null; guardar manda la versión leída', async () => {
  reply(200, { contact: null });
  await expect(alerts.getTrustedContact('e-1')).resolves.toBeNull();
  reply(200, { contact: { contactId: 'c-1', name: '[PRUEBA] Vecina', phone: '+573001112233', version: 2, updatedAt: 'x', consent: 'PENDING' } });
  await alerts.saveTrustedContact('e-1', { name: '[PRUEBA] Vecina', phone: '+573001112233', version: 1 });
  expect(sent()).toMatchObject({ route: 'PUT /elders/e-1/trusted-contact', body: { version: 1 } });
});

it('/app-config: lee la versión mínima y descarta un plan que esta versión no conoce', () => {
  const c = parseAppConfig({
    apiVersion: '1.0.0', minAppVersion: { ios: '0.1.0', android: '0.1.0' },
    plans: [{ plan: 'GRATIS', features: { reminders: true }, limits: { elders: 1, family: 0, nurses: 0 } }, { plan: 'NUEVO', features: {}, limits: {} }],
    consents: { CARE_DATA: { textVersion: 'v1-prueba', sha256: null } }, payments: { enabled: false }, campoNuevo: 1,
  });
  expect(c.plans.map((p) => p.plan)).toEqual(['GRATIS']);
  expect(c.consents.CARE_DATA).toEqual({ textVersion: 'v1-prueba', sha256: null });
});

it('textHash es el sha256 en hexadecimal del texto exacto', () => {
  expect(textHash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
