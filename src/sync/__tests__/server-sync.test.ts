/**
 * Modo servidor (fase A): la cola sobrevive sin red, gana el servidor ante VERSION_CONFLICT, la persona creada aquí pasa al
 * id del servidor y la lectura trae medicamentos y tomas sin pisar lo que falta enviar. API falsa; base local real.
 */
import { ApiError, type Medications, type Occurrence } from '@/api';
import { db } from '@/infrastructure/local/db';
import { doseActions, medicationActions } from '@/state/care';
import { seedMedication, seedRenderData, testUser } from '@/testing/render-fixtures';

import { fromOccurrence, toAnswer, toServerMedication, toServerSchedule } from '../mappers';
import { pendingForServer, pull, push, type SyncApi, type SyncContext } from '../server-sync';

const TODAY = '2026-12-19';
const ctx = (over: Partial<SyncContext> = {}): SyncContext => ({ ownerId: testUser.id, role: 'caregiver', today: TODAY, timeZone: 'America/Bogota', newId: () => 'sched-1', ...over });
const LINKS = [{ otherUserId: 'srv-elder', direction: 'CARES_FOR' as const, status: 'ACTIVE' as const, isPrimary: true, linkRole: 'ADMIN' as const }];
const me = (links: typeof LINKS = []) => ({ status: 'ready' as const, me: { userId: testUser.id, role: 'CAREGIVER' as const, displayName: 'Laura', locale: 'es' as const, timeZone: 'America/Bogota', links } });

const occurrence = (over: Partial<Occurrence> = {}): Occurrence => ({
  occId: 'occ-1', medId: 'med-1', schedId: 'sched-1', localDate: TODAY, localTime: '08:00', dueAt: `${TODAY}T13:00:00.000Z`, timeZone: 'America/Bogota',
  name: 'Medicamento de prueba', form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', status: 'PENDING', version: 1, updatedAt: '', ...over,
});
const serverElder = (elderId: string) => ({ elderId, displayName: 'Rosa', locale: 'es' as const, timeZone: 'America/Bogota', gender: 'FEMALE' as const, birthYear: null, notes: null, phone: null, loginId: null });

function fakeApi(over: Partial<SyncApi> = {}): jest.Mocked<SyncApi> {
  const meds: Medications = { configVersion: 1, timeZone: 'America/Bogota', medications: [] };
  const api: SyncApi = {
    getMe: async () => me(),
    createElder: async () => ({ elderId: 'srv-elder', loginId: 'ABCDE12345', temporaryPassword: 'Temporal-1' }),
    getElder: async (elderId) => serverElder(elderId),
    updateElder: async (elderId) => serverElder(elderId),
    getMedications: async () => meds,
    saveMedication: async (_e, medId, input) => ({ ...input, medId, version: (input.version ?? 0) + 1, updatedAt: '' }),
    deleteMedication: async () => undefined,
    saveSchedule: async (_e, medId, schedId, input) => ({ ...input, medId, schedId, version: (input.version ?? 0) + 1, updatedAt: '', appliesFrom: TODAY }),
    deleteSchedule: async () => undefined,
    getOccurrences: async () => ({ timeZone: 'America/Bogota', today: TODAY, occurrences: [] }),
    answerOccurrence: async (_e, occId, a) => occurrence({ occId, status: a.status, version: a.version + 1, answeredAt: a.answeredAt, answeredRole: 'ADMIN' }),
    saveStock: async (_e, _m, input) => (input.quantity === null ? null : { quantity: input.quantity, alertDays: input.alertDays ?? 5, countedAt: '', version: (input.version ?? 0) + 1 }),
    getAppointments: async () => ({ timeZone: 'America/Bogota', today: TODAY, appointments: [] }),
    saveAppointment: async (_e, apptId, input) => ({ ...input, apptId, startsAt: '', version: (input.version ?? 0) + 1, updatedAt: '' }),
    deleteAppointment: async () => undefined,
    saveCheckin: async (date, answers) => ({ date, answers, questionsVersion: 1, receivedAt: '' }),
    ...over,
  };
  for (const k of Object.keys(api) as (keyof SyncApi)[]) (api as unknown as Record<string, unknown>)[k] = jest.fn(api[k] as (...a: unknown[]) => unknown);
  return api as jest.Mocked<SyncApi>;
}

let elderId: string;
beforeEach(async () => {
  elderId = (await seedRenderData()).id;
});

it('traduce el medicamento sin inventar nada y con "todos los días" como los siete', () => {
  const med = seedMedication(elderId);
  expect(toServerMedication(med)).toEqual({ name: 'Medicamento de prueba', form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', status: 'ACTIVE' });
  expect(toServerSchedule(med)).toEqual({ times: ['00:00'], daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startDate: med.startDate });
});

it('posponer es solo de este celular: no se envía y sobrevive a la lectura', () => {
  const snoozed = { ...fromOccurrence(occurrence()), status: 'snoozed' as const, snoozedTo: '08:10' } as never;
  expect(toAnswer({ ...(snoozed as object), remote: { version: 1 } } as never)).toBeNull();
  expect(fromOccurrence(occurrence(), snoozed)).toMatchObject({ status: 'snoozed', snoozedTo: '08:10' });
  expect(fromOccurrence(occurrence({ status: 'TAKEN', answeredRole: 'SELF' }), snoozed)).toMatchObject({ status: 'taken', answeredBy: 'elder', snoozedTo: null });
});

it('sin red la persona y su medicamento esperan en la cola, y al volver se crean con el id del servidor', async () => {
  seedMedication(elderId);
  const offline = fakeApi({ createElder: async () => { throw new ApiError('NETWORK'); } });
  expect((await push(offline, ctx())).stopped?.code).toBe('NETWORK');
  expect(pendingForServer(testUser.id).length).toBeGreaterThan(0);

  const created: unknown[] = [];
  const api = fakeApi();
  expect(await push(api, ctx({ onElderCreated: (c) => created.push(c) }))).toMatchObject({ stopped: null, conflicts: 0, rejected: [] });
  expect(pendingForServer(testUser.id)).toHaveLength(0);
  expect(created).toEqual([expect.objectContaining({ elderId: 'srv-elder', loginId: 'ABCDE12345', localId: elderId })]);
  // Todo quedó bajo el id del servidor, también la persona activa de la cuenta.
  expect(db.get('elders', elderId)).toBeUndefined();
  expect(db.get('elders', 'srv-elder')?.remote).toEqual({ version: 1 });
  expect(db.list('accounts', testUser.id)[0].activeElderId).toBe('srv-elder');
  const [med] = db.list('medications', testUser.id, 'srv-elder');
  expect(api.saveMedication).toHaveBeenCalledWith('srv-elder', med.id, expect.not.objectContaining({ version: expect.anything() }));
  // Fase D: las existencias que tenía aquí (30) empiezan a contarse en el servidor.
  expect(med.remote).toEqual({ version: 1, schedId: 'sched-1', schedVersion: 1, stockVersion: 1, stockQty: 30, stockAlertDays: 3 });
  expect(api.saveStock).toHaveBeenCalledWith('srv-elder', med.id, { quantity: 30, alertDays: 3 });
});

it('VERSION_CONFLICT: no se reenvía a ciegas; gana el servidor al releer', async () => {
  const api = fakeApi();
  seedMedication(elderId);
  await push(api, ctx());
  const [med] = db.list('medications', testUser.id, 'srv-elder');
  medicationActions.update(med.id, { name: 'Nombre que escribí aquí' });
  api.saveMedication.mockRejectedValueOnce(new ApiError('VERSION_CONFLICT', 409));
  expect(await push(api, ctx())).toMatchObject({ conflicts: 1, stopped: null });
  expect(pendingForServer(testUser.id)).toHaveLength(0);

  api.getMe.mockResolvedValue(me(LINKS));
  api.getMedications.mockResolvedValue({ configVersion: 2, timeZone: 'America/Bogota', medications: [{ medId: med.id, name: 'Nombre de la otra persona', form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', status: 'ACTIVE', version: 5, updatedAt: '', schedules: [] }] });
  await pull(api, ctx());
  expect(db.get('medications', med.id)).toMatchObject({ name: 'Nombre de la otra persona', remote: { version: 5 } });
});

it('la lectura deja solo las tomas del servidor y una respuesta sin red se envía después', async () => {
  const api = fakeApi();
  seedMedication(elderId);
  await push(api, ctx());
  const [med] = db.list('medications', testUser.id, 'srv-elder');
  api.getMe.mockResolvedValue(me(LINKS));
  api.getMedications.mockResolvedValue({ configVersion: 1, timeZone: 'America/Bogota', medications: [{ medId: med.id, name: med.name, form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', status: 'ACTIVE', version: 1, updatedAt: '', schedules: [] }] });
  api.getOccurrences.mockResolvedValue({ timeZone: 'America/Bogota', today: TODAY, occurrences: [occurrence({ medId: med.id })] });
  // Una toma generada en este celular antes del modo servidor (no existe allá).
  db.insert('doses', { medicationId: med.id, date: TODAY, time: '08:00', status: 'pending', respondedAt: null, snoozedTo: null, snoozeCount: 0, answeredBy: null }, { userId: testUser.id, elderId: 'srv-elder' });
  await push(api, ctx());

  await pull(api, ctx());
  expect(db.list('doses', testUser.id, 'srv-elder').map((d) => d.id)).toEqual(['occ-1']);

  doseActions.confirm('occ-1');
  api.answerOccurrence.mockRejectedValueOnce(new ApiError('TIMEOUT'));
  expect((await push(api, ctx())).stopped?.code).toBe('TIMEOUT');
  // Releer sin haber enviado no deshace lo marcado aquí.
  await pull(api, ctx());
  expect(db.get('doses', 'occ-1')?.status).toBe('taken');

  await push(api, ctx());
  expect(api.answerOccurrence).toHaveBeenLastCalledWith('srv-elder', 'occ-1', expect.objectContaining({ status: 'TAKEN', version: 1, answeredAt: expect.stringMatching(/Z$/) }));
  expect(db.get('doses', 'occ-1')?.remote).toEqual({ version: 2 });
});

it('un rechazo que no se arregla repitiendo se descarta y se cuenta, sin atascar la cola', async () => {
  const api = fakeApi({ updateElder: async () => { throw new ApiError('INVALID_BODY', 400); } });
  expect((await push(api, ctx())).rejected).toEqual(['INVALID_BODY']);
  expect(pendingForServer(testUser.id)).toHaveLength(0);
});

// ── Fases D a F ───────────────────────────────────────────────

describe('fases D a F con servidor', () => {
  const FEATURES = jest.requireActual<typeof import('@/config/features')>('@/config/features').FEATURES;
  beforeEach(() => {
    FEATURES.serverData = true;
  });
  afterEach(() => {
    FEATURES.serverData = false;
  });

  it('existencias: el servidor descuenta cada toma; aquí no se resta otra vez ni se reenvía lo que no cambió', async () => {
    const api = fakeApi();
    seedMedication(elderId);
    await push(api, ctx());
    const [med] = db.list('medications', testUser.id, 'srv-elder');
    api.saveStock.mockClear();
    api.getMe.mockResolvedValue(me(LINKS));
    // El servidor ya descontó una toma: 29.
    api.getMedications.mockResolvedValue({
      configVersion: 2, timeZone: 'America/Bogota',
      medications: [{ medId: med.id, name: med.name, form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', status: 'ACTIVE', version: 1, updatedAt: '', schedules: [], stock: { quantity: 29, alertDays: 3, countedAt: '', version: 2 } }],
    });
    await pull(api, ctx({ today: '2026-12-01' }));
    expect(db.get('medications', med.id)).toMatchObject({ unitsOnHand: 29, remote: { stockVersion: 2, stockQty: 29 } });
    await push(api, ctx());
    expect(api.saveStock).not.toHaveBeenCalled();

    // Compra: se envía la cantidad nueva con la versión leída.
    medicationActions.setStock(med.id, 59);
    await push(api, ctx());
    expect(api.saveStock).toHaveBeenCalledWith('srv-elder', med.id, { quantity: 59, alertDays: 3, version: 2 });
  });

  it('existencias: si el plan no las incluye, se dice (rechazo contado), no se pierde el medicamento', async () => {
    const api = fakeApi({ saveStock: async () => { throw new ApiError('PLAN_REQUIRED', 403); } });
    seedMedication(elderId);
    const r = await push(api, ctx());
    expect(r.rejected).toEqual(['PLAN_REQUIRED']);
    expect(api.saveMedication).toHaveBeenCalled();
    expect(pendingForServer(testUser.id)).toHaveLength(0);
  });

  it('citas: se crean con el id de este celular, sin recordatorio doble, y lo borrado en el servidor desaparece', async () => {
    const { routineActions } = jest.requireActual<typeof import('@/state/actions')>('@/state/actions');
    const api = fakeApi();
    await push(api, ctx()); // la persona pasa al id del servidor
    const appt = routineActions.addAppointment('[PRUEBA] Control', '2026-12-30', '10:30', 'Calle 10 # 5-20', 'srv-elder', { city: 'Bogotá', doctor: 'Medicina general' });
    await push(api, ctx());
    expect(api.saveAppointment).toHaveBeenCalledWith('srv-elder', appt.id, { title: '[PRUEBA] Control', localDate: '2026-12-30', localTime: '10:30', place: 'Calle 10 # 5-20, Bogotá', reminderMin: null });
    expect(db.get('appointments', appt.id)?.remote).toEqual({ version: 1 });

    api.getMe.mockResolvedValue(me(LINKS));
    api.getAppointments.mockResolvedValueOnce({ timeZone: 'America/Bogota', today: TODAY, appointments: [{ apptId: appt.id, title: '[PRUEBA] Control', localDate: '2026-12-30', localTime: '11:00', place: 'Calle 10 # 5-20, Bogotá', reminderMin: null, startsAt: '', version: 2, updatedAt: '' }] });
    await pull(api, ctx({ today: '2026-12-02' }));
    // La hora cambió en otro celular; lo que solo vive aquí (médico, ciudad) se conserva.
    expect(db.get('appointments', appt.id)).toMatchObject({ time: '11:00', doctor: 'Medicina general', city: 'Bogotá', remote: { version: 2 } });

    await pull(api, ctx({ today: '2026-12-03' }));
    expect(db.get('appointments', appt.id)?.deletedAt).toBeTruthy();
  });

  it('chequeo: el del adulto mayor se envía solo con las tres respuestas; el cuidador nunca lo envía', async () => {
    const { elderAnswers } = jest.requireActual<typeof import('@/state/care')>('@/state/care');
    const api = fakeApi();
    const c = elderAnswers.checkin({ mood: 'regular' }, elderId);
    await push(api, ctx({ role: 'elder' }));
    expect(api.saveCheckin).not.toHaveBeenCalled();
    elderAnswers.checkin({ ate: false }, elderId);
    elderAnswers.checkin({ wantsCall: true }, elderId);
    await push(api, ctx({ role: 'elder' }));
    expect(api.saveCheckin).toHaveBeenCalledWith(c.date, { q1: 'FAIR', q2: 'NOT_YET', q3: 'YES' });
    // En modo servidor la alerta la abre el servidor (CALL); aquí no se inventa otra.
    expect(db.list('alerts', testUser.id).filter((a) => a.kind === 'checkin_unwell')).toHaveLength(0);
  });

  it('historial: una vez al día lee los 30 días anteriores, sin borrar nada por no venir', async () => {
    const api = fakeApi();
    api.getMe.mockResolvedValue(me(LINKS));
    api.getOccurrences.mockImplementation(async (_e, from) => ({ timeZone: 'America/Bogota', today: TODAY, occurrences: from < '2026-12-01' ? [occurrence({ occId: 'old-1', localDate: '2026-11-20', status: 'TAKEN' })] : [] }));
    await pull(api, ctx({ today: '2026-12-10' }));
    await pull(api, ctx({ today: '2026-12-10' }));
    expect(api.getOccurrences).toHaveBeenCalledWith('srv-elder', '2026-11-10', '2026-12-08');
    expect(api.getOccurrences.mock.calls.filter(([, from]) => from === '2026-11-10')).toHaveLength(1);
    expect(db.get('doses', 'old-1')).toMatchObject({ status: 'taken', date: '2026-11-20' });
  });
});

// ── Bloque 0 y 1 (23-dic-2026) ────────────────────────────────

it('sin cupo en el plan la persona y su medicamento esperan (no se pierden) y salen cuando hay cupo', async () => {
  seedMedication(elderId);
  const full = fakeApi({ createElder: async () => { throw new ApiError('PLAN_LIMIT_REACHED', 409); } });
  expect(await push(full, ctx())).toMatchObject({ blocked: [elderId], rejected: [], stopped: null });
  expect(full.saveMedication).not.toHaveBeenCalled();
  expect(db.get('elders', elderId)).toBeTruthy();
  const api = fakeApi();
  expect(await push(api, ctx())).toMatchObject({ blocked: [] });
  expect(api.saveMedication).toHaveBeenCalledWith('srv-elder', expect.any(String), expect.anything());
});

it('una persona que una versión anterior dio por rechazada se vuelve a enviar sola', async () => {
  db.markSynced(pendingForServer(testUser.id).map((c) => c.id));
  const api = fakeApi();
  await push(api, ctx());
  expect(api.createElder).toHaveBeenCalledTimes(1);
});

it('antes del consentimiento: conserva los medicamentos, quita las tomas viejas, lo marca pendiente y sigue con lo demás', async () => {
  const api = fakeApi();
  seedMedication(elderId);
  await push(api, ctx());
  const [med] = db.list('medications', testUser.id, 'srv-elder');
  db.insert('doses', { medicationId: med.id, date: TODAY, time: '08:00', status: 'pending', respondedAt: null, snoozedTo: null, snoozeCount: 0, answeredBy: null }, { userId: testUser.id, elderId: 'srv-elder' });
  db.markSynced(pendingForServer(testUser.id).map((c) => c.id));
  api.getMe.mockResolvedValue(me([...LINKS, { ...LINKS[0], otherUserId: 'srv-2' }]));
  api.getMedications.mockImplementation(async (id) => ({ configVersion: 1, timeZone: 'America/Bogota', medications: id === 'srv-elder' ? [{ medId: med.id, name: med.name, form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', status: 'ACTIVE', version: 1, updatedAt: '', schedules: [] }] : [] }));
  api.getOccurrences.mockImplementation(async (id) => {
    if (id === 'srv-elder') throw new ApiError('CONSENT_PENDING', 403);
    return { timeZone: 'America/Bogota', today: TODAY, occurrences: [] };
  });
  expect(await pull(api, ctx())).toMatchObject({ consentPending: ['srv-elder'], elderIds: ['srv-elder', 'srv-2'] });
  expect(db.list('medications', testUser.id, 'srv-elder')).toHaveLength(1);
  expect(db.list('doses', testUser.id, 'srv-elder')).toHaveLength(0);
  expect(api.getAppointments).toHaveBeenCalledTimes(2);
});

it('la hora del chequeo se lee del servidor y solo se manda si se cambió aquí', async () => {
  const api = fakeApi({ getMe: async () => me(LINKS), getElder: async (id) => ({ ...serverElder(id), checkinTime: '09:30', deletionAt: '2026-12-30T06:00:00.000Z' }) });
  await push(api, ctx());
  expect(api.updateElder.mock.calls[0][1]).not.toHaveProperty('checkinTime'); // aquí nunca se definió: no borra la de allá
  await pull(api, ctx());
  expect(db.get('elders', 'srv-elder')).toMatchObject({ checkinTime: '09:30', remote: { checkinTime: '09:30', deletionAt: '2026-12-30T06:00:00.000Z' } });
  db.update('elders', 'srv-elder', { checkinTime: null });
  await push(api, ctx());
  expect(api.updateElder).toHaveBeenLastCalledWith('srv-elder', expect.objectContaining({ checkinTime: null }));
});

it('varios horarios en el servidor: al guardar queda uno solo con todas las horas y se borran los de más', async () => {
  const api = fakeApi();
  seedMedication(elderId);
  await push(api, ctx());
  const [med] = db.list('medications', testUser.id, 'srv-elder');
  const sched = (schedId: string, time: string) => ({ medId: med.id, schedId, times: [time], daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startDate: TODAY, version: 1, updatedAt: '' });
  api.getMe.mockResolvedValue(me(LINKS));
  api.getMedications.mockResolvedValue({ configVersion: 1, timeZone: 'America/Bogota', medications: [{ medId: med.id, name: med.name, form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', status: 'ACTIVE', version: 1, updatedAt: '', schedules: [sched('a', '08:00'), sched('b', '20:00')] }] });
  await pull(api, ctx());
  medicationActions.update(med.id, { instructions: 'Con agua' });
  await push(api, ctx());
  expect(api.saveSchedule).toHaveBeenLastCalledWith('srv-elder', med.id, 'a', expect.objectContaining({ times: ['08:00', '20:00'] }));
  expect(api.deleteSchedule.mock.calls).toEqual([['srv-elder', med.id, 'b']]);
  expect(db.get('medications', med.id)?.remote?.extraSchedIds).toBeUndefined();
});

it('la foto se envía y se trae solo si el servidor ya las guarda; si falla, el medicamento queda guardado igual', async () => {
  const uploadPhoto = jest.fn(async () => true);
  const downloadPhoto = jest.fn(async (): Promise<string | null> => 'file:///bajada.jpg');
  const api = fakeApi({ uploadPhoto, downloadPhoto });
  seedMedication(elderId);
  await push(api, ctx());
  const [med] = db.list('medications', testUser.id, 'srv-elder');
  const read = (photoAt?: string | null) => {
    api.getMe.mockResolvedValue(me(LINKS));
    api.getMedications.mockResolvedValue({ configVersion: 2, timeZone: 'America/Bogota', medications: [{ medId: med.id, name: med.name, form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', status: 'ACTIVE', version: 5, updatedAt: '', schedules: [], ...(photoAt === undefined ? {} : { photoAt }) }] });
    return pull(api, ctx());
  };
  const now = () => db.get('medications', med.id)!;

  await read();
  medicationActions.update(med.id, { photoUri: 'file:///mia.jpg' });
  await push(api, ctx());
  expect(uploadPhoto).not.toHaveBeenCalled(); // contrato 1.0.0

  await read(null);
  expect(now().photoUri).toBe('file:///mia.jpg'); // que allá no haya no borra la de aquí
  uploadPhoto.mockRejectedValueOnce(new Error('sin red'));
  medicationActions.update(med.id, { name: 'Con foto' });
  expect(await push(api, ctx())).toMatchObject({ stopped: null });
  expect(now()).toMatchObject({ name: 'Con foto', photoUri: 'file:///mia.jpg' });
  expect(now().remote?.photoSent ?? null).toBeNull(); // la ficha dice que falta enviarla

  medicationActions.update(med.id, { name: 'Con foto 2' });
  await push(api, ctx());
  expect(now().remote?.photoSent).toBe('file:///mia.jpg');
  await read('2026-12-23T10:00:00.000Z');
  expect(downloadPhoto).not.toHaveBeenCalled(); // es la que salió de aquí

  downloadPhoto.mockResolvedValueOnce(null); // el depósito aún no la tiene: sin error, y se vuelve a mirar
  await read('2026-12-23T11:00:00.000Z');
  expect(now().photoUri).toBe('file:///mia.jpg');
  await read('2026-12-23T11:00:00.000Z');
  expect(downloadPhoto).toHaveBeenCalledTimes(2);
  expect(now().photoUri).toBe('file:///bajada.jpg');
  await read(null);
  expect(now().photoUri).toBeNull(); // la quitaron desde otro celular
});
