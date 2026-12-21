/**
 * Adaptador de expo-notifications para el NotificationScheduler. Solo notificaciones LOCALES (las programa el propio
 * teléfono): funcionan en Expo Go en iOS y Android. Las notificaciones remotas (push) y los avisos en el celular de otra
 * persona requieren servidor y build instalable (Fases 2 y 3, docs/NOTIFICACIONES.md). En web no hay soporte: no-op.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { planSignature, type PlannedNotification } from '@/domain/notifications';

const CHANNEL = 'recordatorios';
/**
 * Auditoría 2026-12-11 (R3): canal propio para las tomas. Si alguien silencia el agua o las comidas, los medicamentos
 * siguen sonando. Un canal ya creado no cambia de importancia: por eso es un identificador nuevo.
 */
const MED_CHANNEL = 'medicamentos';
const channelFor = (key: string) => (key.startsWith('med-') ? MED_CHANNEL : CHANNEL);
const SUMMARY_ID = 'admin-daily-summary';
export const PUSH_CHANNEL = 'avisos';
/** Avisos de las tomas del servidor: `toma|<adulto mayor>|<dueAt>|<occId>`. El plan local y su limpieza no los tocan. */
const SERVER_DOSE = 'toma|';
const isServerDose = (n: { identifier: string }) => n.identifier.startsWith(SERVER_DOSE);
export const notificationsSupported = Platform.OS === 'ios' || Platform.OS === 'android';

let handlerSet = false;
const seenNotices = new Set<string>();
/** `false` si este `noticeId` del servidor ya se mostró en esta apertura. Sin `noticeId` (avisos locales), siempre `true`. */
export function firstNotice(data: unknown): boolean {
  const id = typeof data === 'object' && data !== null ? (data as { noticeId?: unknown }).noticeId : undefined;
  if (typeof id !== 'string') return true;
  if (seenNotices.has(id)) return false;
  seenNotices.add(id);
  return true;
}
let lastSignature = '';
// Una sola cola para aplicar, cancelar y limpiar: un plan anterior nunca termina después del siguiente.
let scheduling: Promise<unknown> = Promise.resolve();
function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const result = scheduling.then(work);
  scheduling = result.catch(() => undefined);
  return result;
}

function ensureHandler() {
  if (handlerSet || !notificationsSupported) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      // El servidor puede enviar dos veces el mismo aviso si se pierde la respuesta de Expo: el repetido no se muestra.
      const show = firstNotice(n.request.content.data);
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
    },
  });
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  // En Android 13+ el permiso no se pide hasta que exista al menos un canal.
  await Notifications.setNotificationChannelAsync(MED_CHANNEL, { name: 'Medicamentos', importance: AndroidImportance.HIGH, enableVibrate: true });
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Recordatorios de BUDDY', importance: AndroidImportance.HIGH });
  // Avisos del servidor (alertas a la familia, ayuda). El servidor debe enviarlos con `channelId: "avisos"` (docs/PUBLICACION.md).
  await Notifications.setNotificationChannelAsync(PUSH_CHANNEL, { name: 'Avisos de tu familia', importance: AndroidImportance.HIGH, enableVibrate: true });
}

export type PermissionState = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export async function notificationPermission(ask: boolean): Promise<PermissionState> {
  if (!notificationsSupported) return 'unsupported';
  ensureHandler();
  await ensureChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || !ask) return current.granted ? 'granted' : current.canAskAgain ? 'undetermined' : 'denied';
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted ? 'granted' : asked.canAskAgain ? 'undetermined' : 'denied';
}

/**
 * Android: los medicamentos van como alarma (`setAlarmClock`): el ahorro de batería de Samsung o Xiaomi no la retrasa.
 * Necesita el permiso de alarmas exactas (Android 12+); sin él la librería cae sola a la entrega normal, unos minutos tarde.
 */
const deliveryFor = (channelId: string) => (channelId === MED_CHANNEL ? ({ delivery: 'alarmClock' } as const) : {});

function toTrigger(t: PlannedNotification['trigger'], channelId: string): Notifications.NotificationTriggerInput {
  switch (t.type) {
    case 'daily':
      return { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: t.hour, minute: t.minute, channelId, ...deliveryFor(channelId) };
    case 'weekly':
      return { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: t.weekday, hour: t.hour, minute: t.minute, channelId, ...deliveryFor(channelId) };
    default:
      return { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(t.date), channelId, ...deliveryFor(channelId) };
  }
}

/** Android 12+: si los avisos pueden sonar a la hora exacta. En iOS y en Android viejos, siempre. */
export async function exactAlarmsAllowed(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  return (await Notifications.getExactAlarmPermissionsAsync().catch(() => null))?.granted ?? true;
}

/** Abre el ajuste del sistema "Alarmas y recordatorios" y vuelve con el resultado. */
export async function askExactAlarms(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  return (await Notifications.requestExactAlarmPermissionsAsync().catch(() => null))?.granted ?? false;
}

/**
 * Reemplaza los avisos programados por el plan nuevo (solo si cambió). No pide permiso: si no lo hay, no programa y
 * devuelve 'denied'/'undetermined' para que la pantalla lo explique.
 */
export function applyPlan(plan: PlannedNotification[]): Promise<{ state: PermissionState; scheduled: number }> {
  const snapshot = plan.map(n => ({ ...n, trigger: { ...n.trigger } }));
  return exclusive(() => replacePlan(snapshot));
}

async function replacePlan(plan: PlannedNotification[]): Promise<{ state: PermissionState; scheduled: number }> {
  const state = await notificationPermission(false);
  if (state !== 'granted') return { state, scheduled: 0 };
  const sig = planSignature(plan);
  if (sig === lastSignature) return { state, scheduled: plan.length };
  // Auditoría 2026-12-11 (R2): antes se cancelaba TODO y luego se programaba uno por uno; si la app se cerraba a mitad,
  // faltaban avisos. Ahora solo se cancela lo que sale del plan y cada aviso se reemplaza por su clave: en cualquier
  // punto de una interrupción, los avisos que siguen en el plan quedan programados. El resumen diario del administrador
  // no es del plan y se queda.
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const keep = new Set(plan.map((n) => n.key));
  // Si falla a mitad de camino, un reintento debe reconstruir el plan completo.
  lastSignature = '';
  await Promise.all(scheduled.filter((n) => n.identifier !== SUMMARY_ID && !isServerDose(n) && !keep.has(n.identifier)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  const existing = new Set(scheduled.map((n) => n.identifier));
  for (const n of plan) {
    if (existing.has(n.key)) await Notifications.cancelScheduledNotificationAsync(n.key);
    await Notifications.scheduleNotificationAsync({ identifier: n.key, content: { title: n.title, body: n.body, sound: true }, trigger: toTrigger(n.trigger, channelFor(n.key)) });
  }
  lastSignature = sig;
  return { state, scheduled: plan.length };
}

/** Notificación de prueba en 5 s, para ver cómo le llega al adulto mayor (pide permiso en contexto). */
export async function sendTestNotification(elderName: string): Promise<PermissionState> {
  const state = await notificationPermission(true);
  if (state !== 'granted') return state;
  await Notifications.scheduleNotificationAsync({
    content: { title: `Hola, ${elderName}`, body: 'Así te llegarán los recordatorios de BUDDY.', sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL },
  });
  return state;
}

/** Al cerrar sesión o salir de la pantalla del adulto mayor en un teléfono que no es suyo. */
export function clearScheduled() {
  return exclusive(async () => {
    if (!notificationsSupported) return;
    lastSignature = '';
    // La cuenta local y la del servidor son independientes: salir de una no apaga los recordatorios de la otra.
    const all = await Notifications.getAllScheduledNotificationsAsync();
    if (all.some(isServerDose)) for (const n of all.filter((x) => !isServerDose(x))) await Notifications.cancelScheduledNotificationAsync(n.identifier);
    else await Notifications.cancelAllScheduledNotificationsAsync();
  });
}

export interface ServerDoses {
  count: number;
  /** Instante del último aviso programado. */
  until: string | null;
  /** Cuántos rechazó el sistema. */
  failed: number;
}

/**
 * Deja programadas exactamente estas tomas, por su instante exacto, y quita cualquier otra del servidor, también las de otra
 * persona. `null` = no se pudo leer la lista: conserva las que ya había de `elderId`.
 *
 * Siempre se vuelven a programar todas, aunque no hayan cambiado: "Forzar detención" en Android borra las alarmas del sistema
 * y la librería las sigue dando por programadas. Repetir el identificador reemplaza el aviso, no lo duplica.
 * En la pantalla de bloqueo no va el nombre del medicamento. Quien llama comprueba antes el permiso.
 */
export function scheduleServerDoses(elderId: string, doses: { occId: string; dueAt: string }[] | null): Promise<ServerDoses> {
  return exclusive(async () => {
    const mine = `${SERVER_DOSE}${elderId}|`;
    const existing = (await Notifications.getAllScheduledNotificationsAsync()).filter(isServerDose).map((n) => n.identifier);
    const wanted = doses ? doses.map((d) => `${mine}${d.dueAt}|${d.occId}`) : existing.filter((id) => id.startsWith(mine)).sort();
    for (const id of existing) if (!wanted.includes(id)) await Notifications.cancelScheduledNotificationAsync(id);
    const result: ServerDoses = { count: 0, until: null, failed: 0 };
    for (const id of wanted) {
      const dueAt = id.split('|')[2];
      const date = new Date(dueAt);
      if (date.getTime() <= Date.now()) continue;
      // El último lo dice: después de él no hay más avisos hasta que alguien abra la app.
      const body = id === wanted.at(-1) ? 'Abre BUDDY para ver cuál es y para que siga recordándote.' : 'Abre BUDDY para ver cuál es.';
      try {
        await Notifications.scheduleNotificationAsync({
          identifier: id,
          content: { title: 'Hora de tu medicamento', body, sound: true },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: MED_CHANNEL, ...deliveryFor(MED_CHANNEL) },
        });
        result.count++;
        result.until = dueAt;
      } catch {
        result.failed++;
      }
    }
    return result;
  });
}

export function cancelServerDoses(): Promise<void> {
  return exclusive(async () => {
    if (!notificationsSupported) return;
    for (const n of (await Notifications.getAllScheduledNotificationsAsync()).filter(isServerDose)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  });
}

/** Cancela T y T+N aunque la pantalla que aplica el plan no esté montada. */
export function cancelDoseNotifications(medicationId: string, date?: string, time?: string): Promise<void> {
  return exclusive(async () => {
    if (!notificationsSupported) return;
    lastSignature = '';
    const prefix = date && time ? `med-${medicationId}-${date}-${time}` : `med-${medicationId}-`;
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of scheduled) {
      if ((date && time ? n.identifier === prefix || n.identifier === `${prefix}-r` : n.identifier.startsWith(prefix)) || (!date && n.identifier === `stock-${medicationId}`)) {
        await Notifications.cancelScheduledNotificationAsync(n.identifier);
      }
    }
  });
}

/**
 * Resumen diario del administrador (V3.0): una notificación local hoy a la hora elegida con el resumen calculado AHORA
 * (el texto dice hasta qué hora son los datos). Se reemplaza cada vez que cambian los datos con la app abierta. Sin texto
 * (sin registros reales) o con la hora ya pasada, no se programa. No pide permiso.
 */
export async function scheduleDailySummary(text: string | null, when: Date | null): Promise<PermissionState> {
  const state = await notificationPermission(false);
  if (state !== 'granted') return state;
  await Notifications.cancelScheduledNotificationAsync(SUMMARY_ID).catch(() => undefined);
  if (!text || !when || when.getTime() <= Date.now()) return state;
  await Notifications.scheduleNotificationAsync({
    identifier: SUMMARY_ID,
    content: { title: 'Resumen de hoy en BUDDY', body: text, sound: false },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL },
  });
  return state;
}
