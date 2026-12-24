/**
 * Orquestador del modo servidor: cuándo enviar la cola y releer, y en qué estado está (para decirlo en pantalla).
 *
 * Corre al iniciar sesión, al abrir o volver a la app, poco después de cada cambio guardado y cada 5 minutos. Uno a la vez.
 * Sin red, reintenta con espera creciente (o lo que diga `Retry-After`), sin bucles. Al volver la red relee UNA vez al final.
 */
import { randomUUID } from 'expo-crypto';
import { AppState } from 'react-native';
import { create } from 'zustand';

import {
  answerOccurrence,
  createElder,
  deleteAppointment,
  deleteMedication,
  deleteSchedule,
  getAppointments,
  getElder,
  getMe,
  getMedications,
  getOccurrences,
  saveAppointment,
  saveCheckin,
  saveMedication,
  saveSchedule,
  saveStock,
  updateElder,
  type ApiErrorCode,
} from '@/api';
import { ApiError } from '@/api/errors';
import { FEATURES } from '@/config/features';
import { dataOwnerId, roleOf } from '@/domain/auth';
import { db, useDb } from '@/infrastructure/local/db';
import { dropUnsentDemo } from '@/state/demo';
import { setServerAlarm } from '@/state/alarm';
import { answerLocationRequest } from '@/state/my-location';
import { useSession } from '@/state/session';
import { toISODate } from '@/utils/dates';

import { downloadPhoto, uploadPhoto } from './photos';
import { pendingForServer, pull, push, type SyncApi, type SyncContext } from './server-sync';

export interface SyncStatus {
  /** `off`: modo local o sin sesión. `offline`: hay cambios guardados aquí que se enviarán al volver la conexión. */
  phase: 'off' | 'syncing' | 'idle' | 'offline' | 'error';
  /** Cambios guardados en este celular que aún no llegan al servidor. */
  pending: number;
  lastSyncAt: string | null;
  error: ApiErrorCode | null;
  /** Desde la última vez que se mostró: cambios de otra persona que ganaron, y cambios que el servidor no aceptó. */
  conflicts: number;
  rejected: ApiErrorCode[];
  /** Personas cuyo adulto mayor aún no acepta compartir sus datos. */
  consentPending: string[];
  /** Personas que no caben en el plan: siguen solo en este celular y BUDDY no les avisa. */
  blocked: string[];
  /** Cuenta sin perfil en BUDDY: falta completar el registro (`PUT /me`). */
  noProfile: boolean;
}

const OFF: SyncStatus = { phase: 'off', pending: 0, lastSyncAt: null, error: null, conflicts: 0, rejected: [], consentPending: [], blocked: [], noProfile: false };
export const useSyncStatus = create<SyncStatus>(() => OFF);

/** Código de acceso y contraseña temporal recién creados. Solo en memoria: se muestran una vez (buddy-medical-safety). */
export const useNewElderAccess = create<{ elderId: string; loginId: string; temporaryPassword: string | null } | null>(() => null);

const api: SyncApi = {
  getMe,
  createElder,
  getElder,
  updateElder,
  getMedications,
  saveMedication,
  deleteMedication,
  saveSchedule,
  deleteSchedule,
  getOccurrences,
  answerOccurrence,
  saveStock,
  getAppointments,
  saveAppointment,
  deleteAppointment,
  saveCheckin,
  uploadPhoto,
  downloadPhoto,
};

const PERIOD_MS = 5 * 60_000;
const DEBOUNCE_MS = 1_500;
const MAX_BACKOFF_MS = 10 * 60_000;
const OFFLINE: ApiErrorCode[] = ['NETWORK', 'TIMEOUT', 'THROTTLED', 'INTERNAL', 'CONFLICT'];

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Bogota';
  } catch {
    return 'America/Bogota'; // el cuidador la corrige en el perfil
  }
}

function context(): SyncContext | null {
  const user = useSession.getState().user;
  if (!FEATURES.serverData || !user) return null;
  const role = roleOf(user);
  if (role === 'nurse') return null; // ponytail: en el servidor la enfermera es un cuidador NURSE; su pantalla propia llega después
  return {
    ownerId: dataOwnerId(user),
    role,
    today: toISODate(new Date()),
    timeZone: deviceTimeZone(),
    newId: randomUUID,
    onMe: (me) => {
      if (me.role !== 'ELDER') return;
      setServerAlarm(me.alarmProfile);
      void answerLocationRequest(me.locationRequest);
    },
    onElderCreated: ({ elderId, loginId, temporaryPassword }) => useNewElderAccess.setState({ elderId, loginId, temporaryPassword }),
  };
}

let running: Promise<void> | null = null;
let again = false;
let failures = 0;
let retry: ReturnType<typeof setTimeout> | null = null;

async function run(): Promise<void> {
  const ctx = context();
  if (!ctx) return useSyncStatus.setState(OFF);
  if (ctx.role === 'caregiver') dropUnsentDemo();
  const pending = () => pendingForServer(ctx.ownerId).length;
  useSyncStatus.setState({ phase: 'syncing', pending: pending() });
  try {
    const sent = await push(api, ctx);
    useSyncStatus.setState((s) => ({ conflicts: s.conflicts + sent.conflicts, rejected: [...s.rejected, ...sent.rejected], blocked: sent.blocked }));
    if (sent.stopped) throw sent.stopped;
    const read = await pull(api, ctx);
    failures = 0;
    useSyncStatus.setState({ phase: 'idle', pending: pending(), lastSyncAt: new Date().toISOString(), error: null, consentPending: read.consentPending, noProfile: read.noProfile });
    // Si la cuenta no tiene persona activa (o ya no está vinculada), la primera del servidor. Una persona que aún no se pudo enviar
    // sigue siendo la activa: cambiarla sola hacía "desaparecer" sus medicamentos.
    const account = db.list('accounts', ctx.ownerId)[0];
    const active = account?.activeElderId ? db.get('elders', account.activeElderId) : undefined;
    const waiting = !!active && !active.deletedAt && !active.remote;
    if (ctx.role === 'caregiver' && account && read.elderIds[0] && !waiting && !read.elderIds.includes(account.activeElderId ?? '')) {
      db.update('accounts', account.id, { activeElderId: read.elderIds[0] });
    }
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError('UNKNOWN');
    useSyncStatus.setState({ phase: OFFLINE.includes(err.code) ? 'offline' : 'error', pending: pending(), error: err.code });
    failures++;
    if (retry) clearTimeout(retry);
    retry = setTimeout(() => void syncNow(), err.retryAfterMs ?? Math.min(MAX_BACKOFF_MS, 15_000 * 2 ** (failures - 1)));
  }
}

/** Envía y relee. Si ya está corriendo, se repite una vez al terminar. Nunca falla: mirar `useSyncStatus`. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = run().finally(() => {
    running = null;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  return running;
}

/** Ya se mostraron los conflictos y rechazos. */
export const clearSyncNotices = () => useSyncStatus.setState({ conflicts: 0, rejected: [] });

/** Se llama una vez al abrir la app. Devuelve cómo detenerlo. */
export function startServerSync(): () => void {
  if (!FEATURES.serverData) return () => undefined;
  let debounce: ReturnType<typeof setTimeout> | null = null;
  const soon = () => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => void syncNow(), DEBOUNCE_MS);
  };
  void syncNow();
  const offSession = useSession.subscribe((s, prev) => {
    if (s.user?.id !== prev.user?.id) void syncNow();
  });
  // Cada cambio guardado entra al registro de cambios: se envía poco después (varios seguidos, juntos).
  const offWrites = useDb.subscribe((s, prev) => {
    if (s.changelog.at(-1)?.id !== prev.changelog.at(-1)?.id) soon();
  });
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'active') void syncNow();
  });
  const timer = setInterval(() => void syncNow(), PERIOD_MS);
  return () => {
    offSession();
    offWrites();
    app.remove();
    clearInterval(timer);
    if (debounce) clearTimeout(debounce);
    if (retry) clearTimeout(retry);
  };
}
