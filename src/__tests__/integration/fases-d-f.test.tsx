/**
 * Fases D a F con servidor (2026-12-20): textos de alertas sin alarmismo, resumen que nunca dice "Todo bien", avisos push que
 * abren la pantalla correcta y no se repiten, y errores del círculo que nunca dicen "no tienes permiso". API falsa, datos [PRUEBA].
 */
import { render, screen, waitFor } from '@testing-library/react-native';

import { getSummary, type ServerAlert } from '@/api';
import { FEATURES } from '@/config/features';
import { pushTarget } from '@/features/boot/push-router';
import { ALERT_KINDS } from '@/api/alerts';
import { alertText, ServerDaySummary } from '@/features/care/server-alerts';
import { circleError } from '@/features/care/server-circle';
import { firstNotice } from '@/infrastructure/notifications';
import { RenderProviders, seedRenderData } from '@/testing/render-fixtures';

jest.mock('@/api', () => ({ ...jest.requireActual<object>('@/api/errors'), getSummary: jest.fn() }));
jest.mock('@/sync', () => {
  const { create } = jest.requireActual<typeof import('zustand')>('zustand');
  return { useSyncStatus: create(() => ({ lastSyncAt: null })), syncNow: jest.fn() };
});
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default);

const alert = (over: Partial<ServerAlert>): ServerAlert => ({ alertId: 'a', kind: null, openedAt: '2026-12-20T13:00:00Z', state: 'OPEN', seenBy: [], ackedBy: null, ...over });

beforeEach(async () => {
  jest.clearAllMocks();
  FEATURES.serverData = true;
  await seedRenderData();
});
afterEach(() => {
  FEATURES.serverData = false;
});

describe('alertas del servidor', () => {
  it('ningún tipo dice "emergencia", "no la tomó" ni "le pasó algo"; uno desconocido es genérico', () => {
    for (const kind of [...ALERT_KINDS, null]) {
      const { title, detail } = alertText(alert({ kind, pendingDoses: 2, dueAt: '2026-12-20T13:00:00Z', lastSeenAt: '2026-12-19T13:00:00Z', presses: 3 }));
      expect(`${title} ${detail}`).not.toMatch(/emergencia|no la tomó|no se la tomó|le pasó algo/i);
    }
    expect(alertText(alert({ kind: 'UNCONFIRMED' })).detail).toMatch(/Puede que la haya tomado/);
    expect(alertText(alert({ kind: 'SILENCE' })).title).toBe('No podemos verificar');
    expect(alertText(alert({ kind: null })).title).toBe('Novedad de BUDDY');
  });
});

describe('resumen del día', () => {
  const day = { timeZone: 'America/Bogota', today: '2026-12-20', date: '2026-12-20', lastSeenAt: null };
  const ui = () => render(<ServerDaySummary elderId="e-1" name="Rosa" />, { wrapper: RenderProviders });

  it('sin tomas ni chequeo lo dice; nunca "Todo bien" sin datos', async () => {
    jest.mocked(getSummary).mockResolvedValue({ ...day, doses: { total: 0, taken: 0, skipped: 0, unconfirmed: 0, upcoming: 0 }, checkin: null });
    await ui();
    expect(await screen.findByText('Aún no hay tomas registradas para hoy.')).toBeTruthy();
    expect(screen.getByText('Aún no responde la pregunta del día.')).toBeTruthy();
    expect(screen.getByText('Su celular aún no se ha comunicado con BUDDY.')).toBeTruthy();
    expect(screen.queryByText(/todo bien/i)).toBeNull();
  });

  it('"sin confirmar" no es "no la tomó"', async () => {
    jest.mocked(getSummary).mockResolvedValue({ ...day, doses: { total: 3, taken: 1, skipped: 0, unconfirmed: 1, upcoming: 1 }, checkin: { date: day.date, answers: { q1: 'FAIR', q2: 'YES', q3: 'YES' }, questionsVersion: 1, receivedAt: 'x' } });
    await ui();
    expect(await screen.findByText('Confirmadas: 1 de 3')).toBeTruthy();
    expect(screen.getByText(/Sin confirmar: 1\. Puede que las haya tomado/)).toBeTruthy();
    expect(screen.getByText(/se siente regular · ya comió · pidió que lo llamen/)).toBeTruthy();
  });

  it('si no es el cuidador principal o su plan no lo incluye, no dibuja nada', async () => {
    const { ApiError } = jest.requireActual<typeof import('@/api/errors')>('@/api/errors');
    for (const code of ['NOT_FOUND', 'PLAN_REQUIRED'] as const) {
      jest.mocked(getSummary).mockRejectedValueOnce(new ApiError(code));
      const r = await ui();
      // Solo queda el contenedor de la prueba: ni el resumen, ni el esqueleto de carga, ni un error.
      await waitFor(() => expect((r.toJSON() as { children: unknown[] | null } | null)?.children ?? []).toHaveLength(0));
      r.unmount();
    }
  });
});

describe('avisos push', () => {
  it('tocar un aviso abre la pantalla de quien lo recibe; datos raros no llevan a ningún lado', () => {
    expect(pushTarget({ type: 'ALERT', elderId: 'e-1', alertId: 'a' }, 'caregiver')).toEqual({ href: '/alerts', elderId: 'e-1' });
    expect(pushTarget({ type: 'HELP', elderId: 'e-1' }, 'caregiver')).toMatchObject({ href: '/alerts' });
    expect(pushTarget({ type: 'REMINDER' }, 'elder')).toEqual({ href: '/elder', elderId: null });
    expect(pushTarget({ type: 'ALERT' }, 'elder')).toBeNull();
    expect(pushTarget({ type: 'REMINDER' }, 'caregiver')).toBeNull();
    for (const bad of [null, 'texto', 3, { type: 'OTRO' }]) expect(pushTarget(bad, 'caregiver')).toBeNull();
  });

  it('un noticeId repetido no se muestra dos veces; un aviso local siempre se muestra', () => {
    expect(firstNotice({ noticeId: 'prueba-1' })).toBe(true);
    expect(firstNotice({ noticeId: 'prueba-1' })).toBe(false);
    expect(firstNotice({})).toBe(true);
    expect(firstNotice(undefined)).toBe(true);
  });
});

it('los errores del círculo nunca dicen "no tienes permiso"', () => {
  const codes = ['PLAN_REQUIRED', 'PLAN_LIMIT_REACHED', 'INVITE_LIMIT_REACHED', 'NOT_FOUND', 'INVITE_INVALID', 'CONFLICT', 'VERSION_CONFLICT', 'THROTTLED', 'INVALID_BODY', 'NETWORK'] as const;
  for (const c of codes) expect(circleError(c)).not.toMatch(/permiso/i);
  expect(circleError(null)).toBeNull();
});
