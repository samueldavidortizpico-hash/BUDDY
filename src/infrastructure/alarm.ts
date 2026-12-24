/**
 * Alarma de Android con `react-native-notify-kit`: suena sin parar, se quita sola y abre la pantalla completa. `expo-notifications`
 * no hace ninguna de las tres. En iPhone, en Expo Go o si el módulo falta, `kit()` es `null` y quien llama usa el plan B: avisos de
 * alta prioridad de `expo-notifications` con el mismo canal y sonido, repetidos.
 *
 * El canal lo crea `expo-notifications`: es el que deja elegir el volumen de ALARMA (suena aunque el celular esté en silencio).
 */
import { AndroidAudioContentType, AndroidAudioUsage, AndroidImportance, AndroidNotificationVisibility, setNotificationChannelAsync } from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import type { Ring } from '@/domain/alarm';

export const ALARM_CHANNEL = 'toma-alarma';
/** Actividad propia que se muestra sobre el bloqueo (plugins/with-alarm-activity.js). La principal nunca lo hace: tiene datos de salud. */
const ALARM_ACTIVITY = 'co.buddy.app.AlarmActivity';
export const TEST_ALARM = 'prueba-alarma';

type Kit = typeof import('react-native-notify-kit');
let loaded: Kit | null | undefined;
export function kit(): Kit | null {
  if (Platform.OS !== 'android') return null;
  if (loaded === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- carga diferida: sin el módulo nativo, import rompería la app
      loaded = require('react-native-notify-kit') as Kit;
    } catch {
      loaded = null; // Expo Go o un build sin el módulo
    }
  }
  return loaded;
}

export async function ensureAlarmChannel(): Promise<void> {
  await setNotificationChannelAsync(ALARM_CHANNEL, {
    name: 'Alarma de medicamentos',
    importance: AndroidImportance.MAX,
    sound: 'alarma.wav',
    enableVibrate: true,
    vibrationPattern: [0, 600, 400, 600, 400],
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC, // el texto no lleva el nombre del medicamento
    audioAttributes: { usage: AndroidAudioUsage.ALARM, contentType: AndroidAudioContentType.SONIFICATION },
  });
}

/** Programa un timbre. Repetir el `id` lo reemplaza. Lanza si el sistema lo rechaza. */
export async function scheduleRing(k: Kit, input: { id: string; title: string; body: string; date: Date; ring: Pick<Ring, 'forMin' | 'loop'>; channelId: string }): Promise<void> {
  const { ring } = input;
  await k.default.createTriggerNotification(
    {
      id: input.id,
      title: input.title,
      body: input.body,
      android: {
        channelId: input.channelId,
        smallIcon: 'notification_icon', // el que genera el plugin de expo-notifications
        color: '#174A59',
        category: k.AndroidCategory.ALARM,
        visibility: k.AndroidVisibility.PUBLIC,
        pressAction: { id: 'default' },
        ...(ring.forMin === null ? {} : { timeoutAfter: ring.forMin * 60_000 }),
        ...(ring.loop ? { loopSound: true, fullScreenAction: { id: 'alarma', launchActivity: ALARM_ACTIVITY } } : {}),
      },
    },
    // Como la alarma del reloj: el ahorro de batería no la retrasa. Sin permiso de alarmas exactas, el módulo cae a una normal.
    { type: k.TriggerType.TIMESTAMP, timestamp: input.date.getTime(), alarmManager: { type: k.AlarmType.SET_ALARM_CLOCK } },
  );
}

/** "Probar la alarma": suena en 10 segundos, hasta medio minuto. `false` si este celular no puede con la alarma completa. */
export async function testAlarm(): Promise<boolean> {
  const k = kit();
  if (!k) return false;
  await ensureAlarmChannel();
  await scheduleRing(k, { id: TEST_ALARM, title: 'Prueba de alarma', body: 'Así va a sonar la hora de tu medicamento.', date: new Date(Date.now() + 10_000), ring: { forMin: 0.5, loop: true }, channelId: ALARM_CHANNEL });
  return true;
}

export interface PhoneAlarmState {
  /** `null`: este celular no lo dice o no aplica (Android viejo, iPhone). */
  fullScreen: boolean | null;
  /** El ahorro de batería puede dormir a BUDDY. */
  batterySaver: boolean | null;
}
export async function phoneAlarmState(): Promise<PhoneAlarmState> {
  const k = kit();
  if (!k) return { fullScreen: null, batterySaver: null };
  const [settings, batterySaver] = await Promise.all([k.default.getNotificationSettings().catch(() => null), k.default.isBatteryOptimizationEnabled().catch(() => null)]);
  const full = settings?.android?.fullScreenIntent;
  return { fullScreen: full === undefined || full === k.AndroidNotificationSetting.NOT_SUPPORTED ? null : full === k.AndroidNotificationSetting.ENABLED, batterySaver };
}
/** Abre el ajuste de batería; si el fabricante no lo tiene, la ficha de BUDDY en los ajustes. */
export const openBatterySettings = () => (kit()?.default.openBatteryOptimizationSettings() ?? Promise.reject(new Error('sin módulo'))).catch(() => Linking.openSettings());
/** "Inicio automático" de Xiaomi, "Aplicaciones en suspensión" de Samsung… */
export async function openMakerSettings(): Promise<void> {
  const k = kit();
  const info = await k?.default.getPowerManagerInfo().catch(() => null);
  await (k && info?.activity ? k.default.openPowerManagerSettings() : Linking.openSettings()).catch(() => Linking.openSettings());
}

/** Los avisos de tomas que están sonando o a la vista ahora mismo. */
export async function shownIds(): Promise<string[]> {
  const list = await kit()?.default.getDisplayedNotifications().catch(() => []);
  return (list ?? []).flatMap((n) => (n.id ? [n.id] : []));
}
