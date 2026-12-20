/** Avisos locales de las tomas del servidor. Datos ficticios [PRUEBA]. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { AppState } from 'react-native';

import { ApiError, deviceId, getMe, getOccurrences, heartbeat, registerDevice, type Occurrence } from '@/api';
import type { SessionState } from '@/auth/service';
import { FEATURES } from '@/config/features';
import { applyPlan, clearScheduled } from '@/infrastructure/notifications';
import { RenderProviders } from '@/testing/render-fixtures';

import { MAX_REMINDERS, nextDoses, startReminders, syncReminders, useReminders } from '../index';
import ReminderGate from '../reminder-gate';

const mockWrite = new Set<() => void>();
jest.mock('@/api', () => {
  const errors = jest.requireActual<object>('@/api/errors');
  return { ...errors, deviceId: jest.fn(), getMe: jest.fn(), getOccurrences: jest.fn(), heartbeat: jest.fn(async () => undefined), registerDevice: jest.fn(async () => 'registered'), onWrite: (l: () => void) => (mockWrite.add(l), () => mockWrite.delete(l)) };
});
const mockAuth = { state: { status: 'loading' } as SessionState, listeners: new Set<() => void>() };
jest.mock('@/auth/instance', () => ({
  authService: { ready: async () => undefined, getState: () => mockAuth.state, subscribe: (l: () => void) => (mockAuth.listeners.add(l), () => mockAuth.listeners.delete(l)) },
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default);

type Scheduled = { identifier: string; content: { title: string; body: string }; trigger: { type: string; date: Date; channelId: string } };
const system = (Notifications as unknown as { __scheduled: Scheduled[] }).__scheduled;
const doses = () => system.filter((n) => n.identifier.startsWith('toma|'));
const occIds = () => doses().map((n) => n.identifier.split('|')[3]);
const read = jest.mocked(getOccurrences);

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-14T12:00:00.000Z');
const occ = (occId: string, hours: number, over: Partial<Occurrence> = {}): Occurrence => ({
  occId, medId: 'm', schedId: 's', localDate: '2026-12-14', localTime: '00:00', dueAt: new Date(NOW + hours * HOUR).toISOString(), timeZone: 'America/Bogota',
  name: '[PRUEBA] Pastilla', form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', status: 'PENDING', version: 1, updatedAt: 'x', ...over,
});
const serve = (...occurrences: Occurrence[]) => read.mockResolvedValue({ timeZone: 'America/Bogota', today: '2026-12-14', occurrences });
const session = (userId = 'mayor-1', role: 'elder' | 'caregiver' = 'elder'): SessionState => ({ status: 'signedIn', role, userId, startedAt: 1, expiresAt: 2 });

const THIS = '3F2C9A1E-0000-4000-8000-000000000001'; // el servidor lo devuelve en minúsculas
const OTHER = '3f2c9a1e-0000-4000-8000-000000000002';
/** Lo que responde `GET /me`. `undefined`: no trae el campo. */
const active = (id: string | null | undefined) =>
  void jest.mocked(getMe).mockResolvedValue({
    status: 'ready',
    me: { userId: 'mayor-1', role: 'ELDER', displayName: '[PRUEBA] Persona', locale: 'es', timeZone: 'America/Bogota', links: [], activeDevice: id ? { deviceId: id } : (id as null | undefined) },
  });

/** Deja terminar la revisión en curso sin pedir otra. */
const syncIdle = () => new Promise((done) => setTimeout(done, 50));

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick'], now: NOW });
  jest.clearAllMocks();
  system.length = 0;
  mockAuth.state = session();
  jest.mocked(deviceId).mockResolvedValue(THIS);
  active(THIS);
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true, canAskAgain: true } as never);
});
afterEach(() => {
  FEATURES.displacedDevice = true;
  jest.useRealTimers();
});

it('elige las 64 más cercanas por dueAt; ni respondidas ni pasadas', () => {
  const many = Array.from({ length: 80 }, (_, i) => occ(`o-${i}`, i + 1)).reverse();
  const next = nextDoses([occ('pasada', -1), occ('tomada', 1, { status: 'TAKEN' }), ...many], NOW);
  expect(next).toHaveLength(MAX_REMINDERS);
  expect(next[0].occId).toBe('o-0');
  expect(next.at(-1)!.occId).toBe('o-63');
});

it('programa por instante exacto, sin el nombre del medicamento, y el último pide abrir la app', async () => {
  serve(occ('b', 9), occ('a', 1, { localTime: '23:00' }));
  await syncReminders();
  expect(read).toHaveBeenCalledWith('mayor-1', '2026-12-13', '2026-12-21');
  expect(doses().map((n) => n.trigger)).toEqual([
    // Como alarma en Android: el ahorro de batería no la retrasa (sin el permiso, la librería cae sola a la normal).
    { type: 'date', date: new Date(NOW + HOUR), channelId: 'medicamentos', delivery: 'alarmClock' },
    { type: 'date', date: new Date(NOW + 9 * HOUR), channelId: 'medicamentos', delivery: 'alarmClock' },
  ]);
  expect(JSON.stringify(doses())).not.toContain('Pastilla');
  expect(doses()[0].content.body).not.toContain('siga');
  expect(doses()[1].content.body).toContain('para que siga recordándote');
  expect(useReminders.getState()).toEqual({ status: 'scheduled', count: 2, until: new Date(NOW + 9 * HOUR).toISOString(), error: null });
});

it('al cambiar un horario quita lo que sobra y no duplica lo que sigue', async () => {
  serve(occ('a', 1), occ('b', 2));
  await syncReminders();
  serve(occ('b', 2), occ('c', 3));
  await syncReminders();
  expect(occIds()).toEqual(['b', 'c']);
  // La misma toma movida a otra hora: queda solo la nueva.
  serve(occ('b', 5));
  await syncReminders();
  expect(doses().map((n) => n.trigger.date.getTime())).toEqual([NOW + 5 * HOUR]);
});

it('sin tomas o sin consentimiento, no queda ningún aviso', async () => {
  serve(occ('a', 1));
  await syncReminders();
  serve();
  await syncReminders();
  expect(doses()).toEqual([]);
  serve(occ('a', 1));
  await syncReminders();
  read.mockRejectedValue(new ApiError('CONSENT_PENDING', 403));
  await syncReminders();
  expect(doses()).toEqual([]);
  expect(useReminders.getState().error).toBeNull();
});

it('sin red conserva los avisos, los vuelve a armar y lo dice', async () => {
  serve(occ('a', 1), occ('b', 2));
  await syncReminders();
  jest.mocked(Notifications.scheduleNotificationAsync).mockClear();
  read.mockRejectedValue(new ApiError('NETWORK'));
  jest.setSystemTime(NOW + 1.5 * HOUR); // la primera ya sonó
  await syncReminders();
  expect(jest.mocked(Notifications.scheduleNotificationAsync).mock.calls.map(([n]) => n.identifier?.split('|')[3])).toEqual(['b']);
  expect(useReminders.getState()).toMatchObject({ status: 'scheduled', count: 1, error: 'NETWORK' });
});

it('si el celular rechaza un aviso, programa los demás y no finge que están todos', async () => {
  serve(occ('a', 1), occ('b', 2));
  jest.mocked(Notifications.scheduleNotificationAsync).mockRejectedValueOnce(new Error('límite'));
  await syncReminders();
  expect(useReminders.getState()).toMatchObject({ count: 1, error: 'SYSTEM' });
});

it('sin permiso no finge que programó, y no lo pide', async () => {
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: true } as never);
  serve(occ('a', 1));
  await syncReminders();
  expect(useReminders.getState()).toMatchObject({ status: 'no_permission', count: 0 });
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
});

describe('la sesión', () => {
  beforeEach(async () => {
    serve(occ('a', 1));
    await syncReminders();
  });

  it.each([['logout', 0], ['wrong_role', 0], ['expired', 1], ['revoked', 1]] as const)('%s deja %i avisos', async (reason, left) => {
    mockAuth.state = { status: 'signedOut', role: 'elder', reason };
    await syncReminders();
    expect(doses()).toHaveLength(left);
    expect(useReminders.getState().status).toBe('idle');
  });

  it('en la cuenta del cuidador no hay avisos de tomas', async () => {
    mockAuth.state = session('cuidador-1', 'caregiver');
    await syncReminders();
    expect(doses()).toEqual([]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('si entra otro adulto mayor sin red, no hereda los avisos del anterior', async () => {
    mockAuth.state = session('mayor-2');
    read.mockRejectedValue(new ApiError('NETWORK'));
    await syncReminders();
    expect(doses()).toEqual([]);
  });

  it('si cierra sesión mientras se leen las tomas, no las programa después', async () => {
    let answer: () => void = () => undefined;
    read.mockImplementation(() => new Promise((r) => (answer = () => r({ timeZone: 'x', today: 'x', occurrences: [occ('b', 2)] }))));
    const first = syncReminders();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    mockAuth.state = { status: 'signedOut', role: 'elder', reason: 'logout' };
    const second = syncReminders();
    answer();
    await Promise.all([first, second]);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1); // solo la de antes; 'b' nunca se armó
    expect(doses()).toEqual([]);
  });
});

it('el plan local y el del servidor no se borran entre sí', async () => {
  const local = { key: 'water-1', title: '[PRUEBA]', body: '', trigger: { type: 'daily' as const, hour: 8, minute: 0 } };
  await applyPlan([local]);
  serve(occ('a', 1));
  await syncReminders();
  await applyPlan([{ ...local, key: 'water-2' }]);
  expect(system.map((n) => n.identifier.split('|')[0]).sort()).toEqual(['toma', 'water-2']);
  await clearScheduled();
  expect(occIds()).toEqual(['a']);
});

it('se revisa al abrir, al volver a la app, tras una escritura, al cambiar la sesión y cada 15 minutos', async () => {
  const add = jest.mocked(AppState.addEventListener); // ya es un mock en el entorno de React Native
  const every = jest.spyOn(globalThis, 'setInterval');
  serve(occ('a', 1));
  const stop = startReminders();
  const tick = every.mock.calls.find(([, ms]) => ms === 15 * 60_000)![0] as () => void;
  let n = 0;
  const checked = async () => {
    n++;
    await syncIdle();
    expect(read).toHaveBeenCalledTimes(n);
  };
  await checked();
  add.mock.calls.at(-1)![1]('background');
  add.mock.calls.at(-1)![1]('active');
  await checked();
  mockWrite.forEach((l) => l());
  await checked();
  mockAuth.listeners.forEach((l) => l());
  await checked();
  tick();
  await checked();
  stop();
  expect([mockWrite.size, mockAuth.listeners.size]).toEqual([0, 0]);
  every.mockRestore();
});

describe('celular desplazado', () => {
  const TITLE = 'Los recordatorios suenan en otro celular';
  const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
  beforeEach(async () => {
    serve(occ('a', 1));
    await syncReminders();
    active(OTHER);
  });

  it('con la bandera apagada ni se pregunta', async () => {
    FEATURES.displacedDevice = false;
    jest.mocked(getMe).mockClear();
    await syncReminders();
    expect(getMe).not.toHaveBeenCalled();
    expect(doses()).toHaveLength(1);
  });

  it('si el activo es este, aunque el id venga en minúsculas, los avisos siguen y no se registra otra vez', async () => {
    active(THIS.toLowerCase());
    await syncReminders();
    expect(useReminders.getState()).toMatchObject({ status: 'scheduled', count: 1 });
    expect(registerDevice).not.toHaveBeenCalled();
  });

  it('cancela los avisos, no se registra solo y pregunta; "Usar este celular" los recupera', async () => {
    await render(<ReminderGate />, { wrapper: RenderProviders });
    await screen.findByText(TITLE);
    expect(doses()).toEqual([]);
    expect(registerDevice).not.toHaveBeenCalled();

    jest.mocked(registerDevice).mockRejectedValueOnce(new ApiError('NETWORK'));
    await press('Usar este celular');
    await screen.findByText(/^No se pudo cambiar/);
    expect(doses()).toEqual([]);

    jest.mocked(registerDevice).mockImplementationOnce(async () => {
      active(THIS);
      return 'registered';
    });
    await press('Usar este celular');
    await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull());
    expect(registerDevice).toHaveBeenLastCalledWith({ takeOver: true });
    expect(doses()).toHaveLength(1);
  });

  it('"Seguir sin recordatorios" no vuelve a preguntar, ni sin red, hasta que este celular sea otra vez el activo', async () => {
    await render(<ReminderGate />, { wrapper: RenderProviders });
    await screen.findByText(TITLE);
    await press('Seguir sin recordatorios');
    await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull());
    for (const answer of [() => active(OTHER), () => jest.mocked(getMe).mockRejectedValue(new ApiError('NETWORK'))]) {
      answer();
      await act(syncReminders);
      expect(useReminders.getState().status).toBe('muted');
      expect(doses()).toEqual([]);
    }
    active(THIS);
    await act(syncReminders);
    expect(doses()).toHaveLength(1);
    active(OTHER);
    await act(syncReminders);
    expect(useReminders.getState().status).toBe('displaced');
  });

  it.each([
    ['sin red', () => jest.mocked(getMe).mockRejectedValue(new ApiError('NETWORK'))],
    ['sin perfil', () => jest.mocked(getMe).mockResolvedValue({ status: 'no_profile' })],
    ['si el servidor no lo dice', () => active(undefined)],
    ['si no se puede leer el id de este celular', () => jest.mocked(deviceId).mockRejectedValueOnce(new Error('disco'))],
  ])('%s, los avisos siguen', async (_, answer) => {
    answer();
    await syncReminders();
    expect(useReminders.getState()).toMatchObject({ status: 'scheduled', count: 1 });
    expect(registerDevice).not.toHaveBeenCalled();
  });

  it('si ningún celular recibe los avisos, programa los suyos y se registra; si registrar falla, siguen', async () => {
    active(null);
    jest.mocked(registerDevice).mockRejectedValueOnce(new ApiError('PUSH_TOKEN_UNAVAILABLE'));
    await syncReminders();
    expect(registerDevice).toHaveBeenCalledWith({ takeOver: true });
    expect(useReminders.getState()).toMatchObject({ status: 'scheduled', count: 1 });
  });

  it('el celular activo envía el latido con el estado real del permiso de avisos, también sin permiso', async () => {
    active(THIS);
    jest.mocked(heartbeat).mockClear();
    await syncReminders();
    await waitFor(() => expect(heartbeat).toHaveBeenLastCalledWith(THIS, true));
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: true } as never);
    await syncReminders();
    await waitFor(() => expect(heartbeat).toHaveBeenLastCalledWith(THIS, false));
  });

  it('sin permiso no se registra aunque no haya ninguno', async () => {
    active(null);
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: true } as never);
    await syncReminders();
    expect(useReminders.getState().status).toBe('no_permission');
    expect(registerDevice).not.toHaveBeenCalled();
  });
});
