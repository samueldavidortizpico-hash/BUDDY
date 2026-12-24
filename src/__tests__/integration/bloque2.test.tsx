/** Bloque 2 (23-dic-2026): "Omitir" no pierde la tarjeta ni inventa respuestas; el interruptor largo dice No y Sí. Datos [PRUEBA]. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { YesNoSwitch } from '@/components/forms';
import { elderNow, skipKey, type ElderInput } from '@/domain/now';
import type { WaterPlan } from '@/domain/types';
import { ElderScreen } from '@/features/elder/screen';
import { db } from '@/infrastructure/local/db';
import { strings } from '@/i18n';
import { RenderProviders, seedRenderData, testUser } from '@/testing/render-fixtures';
import { toISODate } from '@/utils/dates';

jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ ...jest.requireActual<object>('expo-router'), useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false }) }));

const base = (now: Date): ElderInput => ({ now, doses: [], stockAlerts: [], seenAlerts: [], checkinTime: null, checkin: null, meals: [], mealLogs: [], activities: [], activityLogs: [], water: { glasses: 3, times: ['08:00', '10:00', '12:00'] } as unknown as WaterPlan, glassesToday: 0, reminders: [], seenReminders: [] });

it('omitir un vaso calla solo ese: el siguiente vuelve a preguntarse, y mañana también', () => {
  const at = (h: number, day = 23) => new Date(2026, 11, day, h, 5);
  expect(elderNow(base(at(8))).now).toMatchObject({ kind: 'water', time: '08:00' });
  const seenReminders = [skipKey('water', '08:00', '2026-12-23')];
  expect(elderNow({ ...base(at(8)), seenReminders }).now.kind).toBe('done');
  expect(elderNow({ ...base(at(10)), seenReminders }).now).toMatchObject({ kind: 'water', time: '10:00' });
  expect(elderNow({ ...base(at(8, 24)), seenReminders }).now).toMatchObject({ kind: 'water', time: '08:00' });
});

it('una comida omitida sigue en pantalla, se puede retomar y no queda registrada como respuesta', async () => {
  const elder = await seedRenderData();
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  for (const c of ['meals', 'waterPlans', 'activities', 'reminders'] as const) db.list(c, testUser.id, elder.id).forEach((r) => db.remove(c, r.id));
  db.insert('meals', { kind: 'lunch', time }, { userId: testUser.id, elderId: elder.id });
  await render(<ElderScreen elderId={elder.id} />, { wrapper: RenderProviders });
  await fireEvent.press(screen.getByRole('button', { name: strings.elder.skip }));
  expect(screen.getByText(strings.elder.skippedTitle)).toBeTruthy();
  expect(screen.getByText(new RegExp(strings.elder.skipped))).toBeTruthy();
  expect(db.list('mealLogs', testUser.id, elder.id)).toHaveLength(0);
  expect((db.draft<string[]>(testUser.id, 'elder.seen') ?? []).some((k) => k.endsWith(toISODate(now)))).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: /^Volver a verlo/ }));
  expect(screen.getByRole('button', { name: strings.elder.skip })).toBeTruthy();
});

it('el interruptor largo muestra No y Sí y dice cuál está puesto', async () => {
  const onChange = jest.fn();
  await render(<YesNoSwitch label="Resumen diario" value={false} onChange={onChange} />, { wrapper: RenderProviders });
  expect(screen.getByText('No')).toBeTruthy();
  expect(screen.getByText('Sí')).toBeTruthy();
  const sw = screen.getByRole('switch', { name: 'Resumen diario' });
  expect(sw.props.accessibilityState).toMatchObject({ checked: false });
  await fireEvent.press(sw);
  expect(onChange).toHaveBeenCalledWith(true);
});
