/**
 * Avisos locales del adulto mayor a partir de las tomas del servidor (docs/backend/api-dev.md, "Tomas").
 *
 * Se programan las 64 más cercanas por `dueAt` al abrir la app, al volver a ella, al iniciar sesión, después de cada cambio
 * hecho desde este celular y cada 15 minutos con la app abierta. Un cambio hecho desde otro celular con esta app cerrada no se
 * conoce hasta abrirla: para eso hace falta el push del servidor.
 *
 * Solo en la sesión del adulto mayor. Ante la duda (sin red, sesión vencida) se conservan los avisos: es preferible uno de más
 * que ninguno.
 */
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';

import { deviceId, getMe, getOccurrences, heartbeat, isApiError, onWrite, registerDevice, type ApiErrorCode, type Occurrence } from '@/api';
import { authService } from '@/auth/instance';
import { secureKeys } from '@/auth/secure-store';
import type { SignedIn } from '@/auth/service';
import { FEATURES } from '@/config/features';
import { lastRingMin } from '@/domain/alarm';
import { useDb } from '@/infrastructure/local/db';
import { cancelServerDoses, notificationPermission, scheduleServerDoses } from '@/infrastructure/notifications';
import { alarmRings, useAlarmStore } from '@/state/alarm';
import { addDays, toISODate } from '@/utils/dates';

/** Lo que iOS conserva pendiente por app. */
export const MAX_REMINDERS = 64;
const REFRESH_MS = 15 * 60_000;
const MUTED_KEY = 'buddy.reminders.muted';

export interface ReminderState {
  /**
   * `idle`: no hay sesión de adulto mayor. `no_permission`: no sonará nada, y la pantalla debe decirlo. `displaced`: suenan en
   * otro celular y falta que la persona elija. `muted`: eligió seguir sin ellos; la pantalla debe recordarlo.
   */
  status: 'idle' | 'scheduled' | 'no_permission' | 'displaced' | 'muted';
  count: number;
  /** Instante del último aviso programado. */
  until: string | null;
  /** La última revisión falló: los avisos que hay pueden no estar al día. `SYSTEM` = el celular rechazó alguno. */
  error: ApiErrorCode | 'SYSTEM' | null;
}
const IDLE: ReminderState = { status: 'idle', count: 0, until: null, error: null };
export const useReminders = create<ReminderState>(() => IDLE);
const set = (next: Partial<ReminderState>) => useReminders.setState({ ...IDLE, ...next });

/**
 * Las que faltan por responder, de la más cercana a la más lejana. `tailMin`: las que ya pasaron siguen contando mientras les
 * queden timbres.
 */
export function nextDoses(occurrences: Occurrence[], now: number, tailMin = 0): Occurrence[] {
  return occurrences
    .filter((o) => o.status === 'PENDING' && Date.parse(o.dueAt) + tailMin * 60_000 > now)
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))
    .slice(0, MAX_REMINDERS);
}

const markOf = (s: SignedIn) => `${s.userId} ${s.startedAt}`;
const elderSession = (): SignedIn | null => {
  const s = authService.getState();
  return s.status === 'signedIn' && s.role === 'elder' ? s : null;
};

/** Qué celular recibe los avisos del adulto mayor, según el servidor. `unknown`: sin red o sin respuesta clara. */
async function activeDevice(): Promise<'this' | 'other' | 'none' | 'unknown'> {
  try {
    const result = await getMe();
    const active = result.status === 'ready' ? result.me.activeDevice : undefined;
    if (active === undefined) return 'unknown';
    if (active === null) return 'none';
    // El servidor guarda el id en minúsculas.
    return active.deviceId.toLowerCase() === (await deviceId()).toLowerCase() ? 'this' : 'other';
  } catch {
    return 'unknown';
  }
}

async function sync(): Promise<void> {
  await authService.ready();
  const s = elderSession();
  if (!s) {
    const other = authService.getState();
    // Una sesión vencida o anulada no apaga los recordatorios: el adulto mayor no la cerró y quizá no sepa volver a entrar.
    if (other.status === 'signedIn' || (other.status === 'signedOut' && (other.reason === 'logout' || other.reason === 'wrong_role'))) await cancelServerDoses();
    return set({});
  }

  const active = FEATURES.displacedDevice ? await activeDevice() : 'this';
  if (FEATURES.displacedDevice) {
    const muted = (await secureKeys.getItem(MUTED_KEY).catch(() => null)) === markOf(s);
    if (active === 'other' || (active === 'unknown' && muted)) {
      await cancelServerDoses();
      return set({ status: muted ? 'muted' : 'displaced' });
    }
    if (muted) await secureKeys.removeItem(MUTED_KEY).catch(() => undefined);
  }

  const permission = await notificationPermission(false);
  // Latido: al abrir, al volver y cada revisión (el servidor guarda uno por hora). Solo cuenta el del celular activo.
  if (permission !== 'unsupported') void deviceId().then((id) => heartbeat(id, permission === 'granted')).catch(() => undefined);
  if (permission !== 'granted') return set({ status: 'no_permission' });

  let doses: Occurrence[] | null = null;
  let error: ReminderState['error'] = null;
  try {
    // Un día de margen a cada lado: las fechas son las del adulto mayor y este celular puede estar en otra zona.
    const today = toISODate(new Date());
    const { occurrences } = await getOccurrences(s.userId, addDays(today, -1), addDays(today, 7));
    // Respondida aquí y todavía sin enviar: el servidor la da por pendiente, pero no debe volver a sonar.
    const local = useDb.getState().doses;
    const open = occurrences.filter((o) => !['taken', 'skipped'].includes(local[o.occId]?.status ?? ''));
    doses = nextDoses(open, Date.now(), Platform.OS === 'android' ? lastRingMin(alarmRings()) : 0);
  } catch (e) {
    if (isApiError(e, 'CONSENT_PENDING')) doses = [];
    else error = isApiError(e) ? e.code : 'UNKNOWN';
  }
  const still = elderSession();
  if (!still || markOf(still) !== markOf(s)) return; // la sesión cambió mientras tanto: ya hay otra revisión en cola

  const { count, until, failed } = await scheduleServerDoses(s.userId, doses, alarmRings());
  set({ status: 'scheduled', count, until, error: error ?? (failed ? 'SYSTEM' : null) });
  // Ningún celular recibe los avisos del servidor: este los toma. Si falla, se repite en la próxima revisión; los locales ya están.
  if (active === 'none') void registerDevice({ takeOver: true }).catch(() => undefined);
}

let running: Promise<void> = Promise.resolve();
let queued: Promise<void> | null = null;
/** Vuelve a leer las tomas y reprograma. Una a la vez; si ya hay otra esperando, es la misma. Nunca falla: mirar `error`. */
export function syncReminders(): Promise<void> {
  queued ??= running.then(() => {
    queued = null;
    running = sync().catch(() => useReminders.setState({ error: 'SYSTEM' }));
    return running;
  });
  return queued;
}

/** Se llama una vez, al abrir la app. Devuelve cómo detenerlo. */
export function startReminders(): () => void {
  const run = () => void syncReminders();
  run();
  const offSession = authService.subscribe(run);
  const offWrite = onWrite(run);
  const offAlarm = useAlarmStore.subscribe(run);
  const app = AppState.addEventListener('change', (state) => state === 'active' && run());
  const timer = setInterval(run, REFRESH_MS);
  return () => {
    offSession();
    offWrite();
    offAlarm();
    app.remove();
    clearInterval(timer);
  };
}

/** "Usar este celular": se lo quita al otro a propósito. Falla con `ApiError` si no hay red; entonces nada cambió. */
export async function takeReminders(): Promise<'ok' | 'no_permission'> {
  if ((await notificationPermission(true)) !== 'granted') return 'no_permission';
  if ((await registerDevice({ takeOver: true })) === 'no_permission') return 'no_permission';
  await syncReminders();
  return 'ok';
}

/** "Seguir sin recordatorios". Vale para esta sesión: si este celular vuelve a ser el activo, se olvida. */
export async function continueWithoutReminders(): Promise<void> {
  const s = elderSession();
  if (s) await secureKeys.setItem(MUTED_KEY, markOf(s)).catch(() => undefined);
  set({ status: 'muted' });
}
