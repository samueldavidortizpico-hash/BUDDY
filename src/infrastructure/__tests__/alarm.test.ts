/** Alarma de Android: timbres, cancelación y plan B. Datos ficticios [PRUEBA]. */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import * as Kit from 'react-native-notify-kit';

import { ALARM_RINGS, lastRingMin, ringsFrom, type AlarmProfile } from '@/domain/alarm';

import { cancelServerDoses, scheduleServerDoses, silenceServerDose } from '../notifications';

type Alarm = { id: string; title: string; body: string; android: { channelId: string; loopSound?: boolean; timeoutAfter?: number; fullScreenAction?: { launchActivity: string } }; trigger: { timestamp: number; alarmManager: { type: number } } };
const { __triggers: triggers, __shown: shown } = Kit as unknown as { __triggers: Map<string, Alarm>; __shown: Set<string> };
const plain = (Notifications as unknown as { __scheduled: { identifier: string }[] }).__scheduled;
const NOW = Date.parse('2026-12-24T12:00:00.000Z');
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
const minutes = () => [...triggers.values()].map((a) => (a.trigger.timestamp - NOW) / 60_000).sort((a, b) => a - b);
const os = Platform.OS;

beforeEach(() => {
  Platform.OS = 'android';
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'setImmediate', 'queueMicrotask', 'nextTick'], now: NOW });
  triggers.clear();
  shown.clear();
  plain.length = 0;
});
afterEach(() => {
  Platform.OS = os;
  jest.useRealTimers();
});

it.each(Object.keys(ALARM_RINGS) as AlarmProfile[])('%s: los timbres no se pisan y terminan antes del aviso a la familia (min 30)', (p) => {
  const rings = ALARM_RINGS[p];
  rings.forEach((r, i) => {
    if (r.forMin === null) return expect(i).toBe(rings.length - 1);
    expect(r.at + r.forMin).toBeLessThanOrEqual(rings[i + 1].at);
  });
  expect(rings[0].at).toBe(0);
  expect(lastRingMin(rings)).toBeLessThan(30);
});

it('Normal: suena 10, pausa 5, suena 5, pausa 5, suena 3, y deja un último aviso; a pantalla completa y sin el nombre', async () => {
  const r = await scheduleServerDoses('mayor', [{ occId: 'a', dueAt: at(60) }], ALARM_RINGS.normal);
  expect(r).toEqual({ count: 1, until: at(60), failed: 0 });
  expect(minutes()).toEqual([60, 75, 85, 88]);
  const [first, second, third, last] = [...triggers.values()];
  expect([first, second, third].map((a) => a.android.timeoutAfter)).toEqual([600_000, 300_000, 180_000]);
  for (const a of [first, second, third]) expect(a.android).toMatchObject({ channelId: 'toma-alarma', loopSound: true, fullScreenAction: { launchActivity: 'co.buddy.app.AlarmActivity' } });
  expect(first.trigger.alarmManager.type).toBe(Kit.AlarmType.SET_ALARM_CLOCK);
  expect(last.android).not.toHaveProperty('timeoutAfter');
  expect(last.android).not.toHaveProperty('loopSound');
  expect(plain).toEqual([]); // no suena dos veces por los dos caminos
});

it('volver a programar no duplica, y una toma que ya pasó conserva solo los timbres que faltan', async () => {
  const doses = [{ occId: 'a', dueAt: at(-12) }];
  await scheduleServerDoses('mayor', doses);
  await scheduleServerDoses('mayor', doses);
  expect(minutes()).toEqual([3, 13, 16]);
  // Sin red (null): los que quedan se conservan.
  await scheduleServerDoses('mayor', null);
  expect(minutes()).toEqual([3, 13, 16]);
  // Cambiar a Suave quita los que ya no van.
  await scheduleServerDoses('mayor', doses, ALARM_RINGS.soft);
  expect(minutes()).toEqual([1, 14, 17]);
});

it('usa los timbres que mande el servidor; si llegan rotos, los normales (nunca una toma sin aviso)', () => {
  const at = (r: ReturnType<typeof ringsFrom>) => r.map((x) => x.at);
  expect(at(ringsFrom([{ ringMin: 4, pauseMin: 6 }, { ringMin: 2, pauseMin: 0 }]))).toEqual([0, 10, 12]);
  expect(at(ALARM_RINGS.normal)).toEqual([0, 15, 25, 28]);
  for (const bad of [[], [{ ringMin: 0, pauseMin: 1 }], [{ ringMin: Number.NaN, pauseMin: 1 }], [{ ringMin: 3, pauseMin: -1 }]]) expect(ringsFrom(bad)).toBe(ALARM_RINGS.normal);
});

it('al confirmar se calla y no vuelve a sonar; al posponer solo se calla lo de ahora', async () => {
  await scheduleServerDoses('mayor', [{ occId: 'a', dueAt: at(-1) }, { occId: 'b', dueAt: at(60) }]);
  const ringing = `toma|mayor|${at(-1)}|a`;
  shown.add(ringing);
  await silenceServerDose('a', false);
  expect(shown.size).toBe(0);
  expect(triggers.size).toBe(3 + 4);
  shown.add(ringing);
  await silenceServerDose('a', true);
  expect(shown.size).toBe(0);
  expect([...triggers.keys()].every((id) => id.split('|')[3] === 'b')).toBe(true);
  await cancelServerDoses();
  expect(triggers.size).toBe(0);
});

it('plan B: si el módulo rechaza la alarma, avisa con expo-notifications, el mismo canal y las mismas repeticiones', async () => {
  jest.mocked(Kit.default.createTriggerNotification).mockRejectedValue(new Error('sin módulo'));
  const r = await scheduleServerDoses('mayor', [{ occId: 'a', dueAt: at(60) }]);
  expect(r).toMatchObject({ count: 1, failed: 0 });
  expect(plain).toHaveLength(4);
  expect(plain[0]).toMatchObject({ trigger: { channelId: 'toma-alarma', delivery: 'alarmClock' } });
});
