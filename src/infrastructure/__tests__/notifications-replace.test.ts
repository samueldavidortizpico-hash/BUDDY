/** Auditoría 2026-12-11 (R2, R3): reprogramar no cancela lo que sigue en el plan, y las tomas van por su propio canal. */
import * as Notifications from 'expo-notifications';

import type { PlannedNotification } from '@/domain/notifications';

import { applyPlan, clearScheduled } from '../notifications';

const scheduled = (Notifications as unknown as { __scheduled: { identifier?: string; trigger: { channelId?: string } }[] }).__scheduled;
const at = (key: string, title = 'Hora de tu medicamento'): PlannedNotification => ({ key, title, body: '[PRUEBA]', trigger: { type: 'date', date: '2030-01-01T13:00:00.000Z' } });

beforeEach(async () => {
  await clearScheduled();
  jest.clearAllMocks();
});

it('cancels only the keys that leave the plan and replaces the ones that stay', async () => {
  await applyPlan([at('med-a-2030-01-01-08:00'), at('water-1')]);
  jest.clearAllMocks();
  await applyPlan([at('med-a-2030-01-01-08:00', 'Cambió el texto'), at('meal-1')]);
  const cancelled = (Notifications.cancelScheduledNotificationAsync as jest.Mock).mock.calls.map((c) => c[0]);
  expect(cancelled).toContain('water-1');
  expect(Notifications.cancelAllScheduledNotificationsAsync).not.toHaveBeenCalled();
  expect(scheduled.map((n) => n.identifier).sort()).toEqual(['meal-1', 'med-a-2030-01-01-08:00']);
});

it('routes medication reminders to the medication channel and the rest to the routine channel', async () => {
  await applyPlan([at('med-a-2030-01-01-08:00'), at('water-1')]);
  const channel = (id: string) => scheduled.find((n) => n.identifier === id)?.trigger.channelId;
  expect(channel('med-a-2030-01-01-08:00')).toBe('medicamentos');
  expect(channel('water-1')).toBe('recordatorios');
});
