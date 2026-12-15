/** Medicamentos, horarios y tomas (contrato 0.7.0). Datos ficticios [PRUEBA]. */
import { createApiClient } from '../client';
import { medicationsApi, type MedicationInput } from '../medications';

const http = jest.mocked(fetch);
const reply = (status: number, body?: unknown) => http.mockImplementationOnce(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));
const refuse = (status: number, code: string) => reply(status, { code, message: 'texto', requestId: 'r' });
const sent = () => {
  const [url, init] = http.mock.calls.at(-1)!;
  return { route: `${init?.method} ${String(url).replace('https://api.prueba.invalid', '')}`, body: init?.body ? (JSON.parse(String(init.body)) as unknown) : null };
};

const client = createApiClient({ baseUrl: 'https://api.prueba.invalid', tokens: { getAccessToken: async () => 'token' } });
const api = medicationsApi(client, async () => 'celular-1');

const input: MedicationInput = { name: '[PRUEBA] Pastilla', strength: '50 mg', form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', instructions: 'Con agua', status: 'ACTIVE' };
const med = { ...input, medId: 'm-1', version: 1, updatedAt: '2026-12-13T12:00:00.000Z' };
const times = { times: ['08:00', '20:00'], daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startDate: '2026-12-13' };
const sched = { ...times, medId: 'm-1', schedId: 's-1', version: 1, updatedAt: '2026-12-13T12:00:00.000Z' };
// Forma del ejemplo de docs/backend/api-dev.md.
const occ = {
  occId: '20261213-0800-m-1-s-1', medId: 'm-1', schedId: 's-1', localDate: '2026-12-13', localTime: '08:00', dueAt: '2026-12-13T13:00:00.000Z',
  timeZone: 'America/Bogota', name: '[PRUEBA] Pastilla', strength: '50 mg', form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', instructions: 'Con agua',
  status: 'PENDING', version: 1, updatedAt: '2026-12-13T12:00:00.000Z',
};

beforeEach(() => http.mockReset());

describe('medicamentos y horarios', () => {
  it('lista con sus horarios; lo que el servidor omite queda sin valor', async () => {
    const { strength: _s, instructions: _i, ...bare } = med;
    const body = { configVersion: 3, timeZone: 'America/Bogota', medications: [{ ...med, schedules: [{ ...sched, endDate: '2026-12-31' }] }, { ...bare, medId: 'm-2', schedules: [] }] };
    reply(200, body);
    const data = await api.getMedications('e-1');
    expect(data).toEqual(body);
    expect(data.medications[1].strength).toBeUndefined();
    expect(sent().route).toBe('GET /elders/e-1/medications');
  });

  it('crear no manda versión; editar manda la leída; el mismo id en cada reintento', async () => {
    reply(200, med);
    await expect(api.saveMedication('e-1', 'm-1', input)).resolves.toEqual(med);
    expect(sent()).toEqual({ route: 'PUT /elders/e-1/medications/m-1', body: input });
    reply(200, { ...med, status: 'PAUSED', version: 2 });
    await expect(api.saveMedication('e-1', 'm-1', { ...input, status: 'PAUSED', version: 1 })).resolves.toMatchObject({ status: 'PAUSED', version: 2 });
    expect(sent().body).toEqual({ ...input, status: 'PAUSED', version: 1 });
  });

  it('el horario guardado dice desde qué día rige', async () => {
    reply(200, { ...sched, appliesFrom: '2026-12-14' });
    await expect(api.saveSchedule('e-1', 'm-1', 's-1', times)).resolves.toEqual({ ...sched, appliesFrom: '2026-12-14' });
    expect(sent()).toEqual({ route: 'PUT /elders/e-1/medications/m-1/schedules/s-1', body: times });
  });

  it('borrar medicamento y horario', async () => {
    reply(204);
    await api.deleteMedication('e-1', 'm-1');
    expect(sent().route).toBe('DELETE /elders/e-1/medications/m-1');
    reply(204);
    await api.deleteSchedule('e-1', 'm-1', 's-1');
    expect(sent().route).toBe('DELETE /elders/e-1/medications/m-1/schedules/s-1');
  });

  it.each([[409, 'VERSION_CONFLICT'], [409, 'CARE_LIMIT_REACHED'], [409, 'CONFLICT'], [404, 'NOT_FOUND'], [400, 'INVALID_BODY']])('%s %s llega tipado y la escritura no se repite sola', async (status, code) => {
    refuse(status, code);
    await expect(api.saveMedication('e-1', 'm-1', { ...input, version: 1 })).rejects.toMatchObject({ code, status });
    refuse(status, code);
    await expect(api.saveSchedule('e-1', 'm-1', 's-1', times)).rejects.toMatchObject({ code, status });
    expect(http).toHaveBeenCalledTimes(2);
  });

  it('una presentación o unidad que la app no conoce es un error, nunca una dosis mal mostrada', async () => {
    reply(200, { ...med, doseUnit: 'OTRA' });
    await expect(api.saveMedication('e-1', 'm-1', input)).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });
});

describe('tomas', () => {
  it('pide el rango de fechas', async () => {
    const body = { timeZone: 'America/Bogota', today: '2026-12-13', occurrences: [occ, { ...occ, status: 'TAKEN', answeredAt: '2026-12-13T13:04:00.000Z', answeredRole: 'SELF', answeredClient: 'ELDER_APP' }] };
    reply(200, body);
    await expect(api.getOccurrences('e-1', '2026-12-13', '2026-12-19')).resolves.toEqual(body);
    expect(sent().route).toBe('GET /elders/e-1/occurrences?from=2026-12-13&to=2026-12-19');
    refuse(403, 'CONSENT_PENDING');
    await expect(api.getOccurrences('e-1', '2026-12-13', '2026-12-19')).rejects.toMatchObject({ code: 'CONSENT_PENDING' });
  });

  it('marcar manda la versión, la hora de la respuesta y este celular', async () => {
    reply(200, { ...occ, status: 'TAKEN', version: 2, answeredAt: '2026-12-13T13:04:00.000Z', answeredRole: 'SELF', answeredClient: 'ELDER_APP' });
    const answer = { status: 'TAKEN', version: 1, answeredAt: '2026-12-13T13:04:00.000Z' } as const;
    await expect(api.answerOccurrence('e-1', occ.occId, answer)).resolves.toMatchObject({ status: 'TAKEN', version: 2 });
    expect(sent()).toEqual({ route: `PUT /elders/e-1/occurrences/${occ.occId}`, body: { ...answer, deviceId: 'celular-1' } });
  });

  it('si el teléfono no deja leer su id, la toma se marca igual', async () => {
    reply(200, { ...occ, status: 'SKIPPED', version: 2 });
    await medicationsApi(client, async () => undefined).answerOccurrence('e-1', occ.occId, { status: 'SKIPPED', version: 1 });
    expect(sent().body).toEqual({ status: 'SKIPPED', version: 1 });
  });

  it('otra persona ya respondió, o la toma es de mañana en adelante: error propio y un solo envío', async () => {
    refuse(409, 'VERSION_CONFLICT');
    await expect(api.answerOccurrence('e-1', occ.occId, { status: 'TAKEN', version: 1 })).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    refuse(400, 'OCCURRENCE_FUTURE_DAY');
    await expect(api.answerOccurrence('e-1', occ.occId, { status: 'TAKEN', version: 1 })).rejects.toMatchObject({ code: 'OCCURRENCE_FUTURE_DAY', status: 400 });
    expect(http).toHaveBeenCalledTimes(2);
  });

  it('un estado que no se entiende es un error, nunca una toma dada por hecha', async () => {
    reply(200, { timeZone: 'America/Bogota', today: '2026-12-13', occurrences: [{ ...occ, status: 'OTRO' }] });
    await expect(api.getOccurrences('e-1', '2026-12-13', '2026-12-13')).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });
});
