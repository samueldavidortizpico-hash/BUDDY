/**
 * Modo servidor: el servidor manda y la base local cifrada es su caché (docs/SINCRONIZACION.md).
 *
 * - **Cola de envíos** = el registro de cambios de la base (cifrado, sobrevive a cerrar la app). Lo que se guardó sin red se
 *   envía después, en orden, con el último estado de cada registro. Ids creados en el celular (UUID): repetir no duplica.
 * - **Errores:** sin red, tiempo, 5xx, 429 o `CONFLICT` → se detiene y se reintenta después, sin perder nada.
 *   `VERSION_CONFLICT` o `NOT_FOUND` → otra persona lo cambió o lo borró: gana el servidor y se relee. Cualquier otro rechazo
 *   (datos inválidos, falta consentimiento, tope) se descarta y se cuenta para decirlo en pantalla: nunca en silencio.
 * - **Lectura:** perfil, personas, medicamentos con su horario y existencias, citas y tomas de ayer a mañana; una vez al día,
 *   también las tomas de los 30 días anteriores (historial). Un registro con cambios sin enviar no se pisa hasta enviarlos.
 * - **Existencias (fase D):** las cuenta el servidor (baja con cada toma confirmada) y avisa con `LOW_STOCK`; el celular solo
 *   envía lo que el cuidador corrige o compra. **Chequeo (fase F):** el del adulto mayor se envía cuando tiene las tres respuestas.
 *
 * Sin `console`: aquí pasan nombres de medicamentos (buddy-medical-safety).
 */
import type {
  AnswerInput,
  Appointments,
  AppointmentInput,
  Checkin,
  CheckinAnswers,
  ServerAppointment,
  Stock,
  StockInput,
  ElderCreated,
  ElderPatch,
  Elder as ServerElder,
  Medication as ServerMedication,
  MedicationInput,
  Medications,
  MeInput,
  MeResult,
  Occurrence,
  Occurrences,
  ScheduleInput,
  ScheduleSaved,
} from '@/api';
import { ApiError, type ApiErrorCode } from '@/api/errors';
import type { Appointment, DoseEvent, Elder, SyncMeta } from '@/domain/types';
import { db, useDb, type ChangeEntry, type CollectionName, type Collections } from '@/infrastructure/local/db';
import { addDays } from '@/utils/dates';

import {
  displayName,
  fromOccurrence,
  fromServerAppointment,
  fromServerElder,
  fromServerMedication,
  toAnswer,
  toElderPatch,
  toServerAppointment,
  toServerCheckin,
  toServerMedication,
  toServerSchedule,
  type Fields,
} from './mappers';

export interface SyncApi {
  getMe(): Promise<MeResult>;
  createElder(input: MeInput): Promise<ElderCreated>;
  getElder(elderId: string): Promise<ServerElder>;
  updateElder(elderId: string, patch: ElderPatch): Promise<ServerElder>;
  getMedications(elderId: string): Promise<Medications>;
  saveMedication(elderId: string, medId: string, input: MedicationInput): Promise<ServerMedication>;
  deleteMedication(elderId: string, medId: string): Promise<void>;
  saveSchedule(elderId: string, medId: string, schedId: string, input: ScheduleInput): Promise<ScheduleSaved>;
  getOccurrences(elderId: string, from: string, to: string): Promise<Occurrences>;
  answerOccurrence(elderId: string, occId: string, answer: AnswerInput): Promise<Occurrence>;
  saveStock(elderId: string, medId: string, input: StockInput): Promise<Stock | null>;
  getAppointments(elderId: string): Promise<Appointments>;
  saveAppointment(elderId: string, apptId: string, input: AppointmentInput): Promise<ServerAppointment>;
  deleteAppointment(elderId: string, apptId: string): Promise<void>;
  saveCheckin(date: string, answers: CheckinAnswers): Promise<Checkin>;
}

export interface SyncContext {
  /** Dueño de la caché: `dataOwnerId` de la sesión (en la del adulto mayor, él mismo). */
  ownerId: string;
  role: 'caregiver' | 'elder';
  /** Fecha AAAA-MM-DD de este celular; el servidor corrige con la del adulto mayor. */
  today: string;
  timeZone: string;
  newId: () => string;
  /** El servidor creó a la persona: su código de acceso y contraseña temporal se muestran UNA vez y no se guardan. */
  onElderCreated?: (created: ElderCreated & { localId: string }) => void;
}

/** Colecciones que el servidor guarda (fases A a F), en el orden de envío. El resto sigue solo en este celular. */
export const SERVER_COLLECTIONS = ['elders', 'medications', 'doses', 'appointments', 'checkins'] as const satisfies readonly CollectionName[];
type ServerCollection = (typeof SERVER_COLLECTIONS)[number];

const RETRY: ApiErrorCode[] = ['NETWORK', 'TIMEOUT', 'INTERNAL', 'THROTTLED', 'CONFLICT', 'UNAUTHORIZED', 'STORAGE', 'UNKNOWN', 'BAD_RESPONSE', 'NOT_CONFIGURED'];
const SERVER_WINS: ApiErrorCode[] = ['VERSION_CONFLICT', 'NOT_FOUND'];

export interface PushResult {
  sent: number;
  /** Se detuvo por esto; lo demás sigue en la cola. */
  stopped: ApiError | null;
  /** Otra persona lo cambió o lo borró antes: se mostró lo del servidor. */
  conflicts: number;
  /** Rechazados y descartados (no se pueden enviar así). */
  rejected: ApiErrorCode[];
}

/** Cambios pendientes que irán al servidor. */
export const pendingForServer = (ownerId: string) => db.pendingChanges(ownerId).filter((c) => (SERVER_COLLECTIONS as readonly string[]).includes(c.entity));

const raw = <K extends CollectionName>(coll: K, id: string) => useDb.getState()[coll][id] as Collections[K] | undefined;

/** Escritura de la sincronización: sin registro de cambios (no se reenvía) y ya marcada como enviada. */
function save<K extends ServerCollection>(coll: K, base: Pick<SyncMeta, 'id' | 'ownerUserId' | 'elderId'>, fields: Partial<Fields<Collections[K]>>, remote: SyncMeta['remote'], deleted = false) {
  const current = raw(coll, base.id);
  const t = new Date().toISOString();
  db.putMany(coll, [
    {
      createdBy: base.ownerUserId,
      createdAt: t,
      ...current,
      ...fields,
      id: base.id,
      ownerUserId: base.ownerUserId,
      elderId: base.elderId,
      updatedAt: t,
      deletedAt: deleted ? (current?.deletedAt ?? t) : null,
      syncStatus: 'synced',
      version: current?.version ?? 1,
      remote,
    } as Collections[K],
  ]);
}

// ── Envío ────────────────────────────────────────────────────

export async function push(api: SyncApi, ctx: SyncContext): Promise<PushResult> {
  const result: PushResult = { sent: 0, stopped: null, conflicts: 0, rejected: [] };
  const groups = new Map<string, ChangeEntry[]>();
  for (const c of pendingForServer(ctx.ownerId)) {
    const key = `${c.entity}:${c.entityId}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const order = (k: string) => SERVER_COLLECTIONS.indexOf(k.split(':')[0] as ServerCollection);

  for (const key of [...groups.keys()].sort((a, b) => order(a) - order(b))) {
    const entries = groups.get(key)!;
    const [coll, id] = [entries[0].entity as ServerCollection, entries[0].entityId];
    try {
      const done = await sendOne(api, ctx, coll, id);
      if (!done) continue; // espera a que se envíe primero la persona
      db.markSynced(entries.map((e) => e.id));
      result.sent++;
    } catch (e) {
      const code: ApiErrorCode = e instanceof ApiError ? e.code : 'UNKNOWN';
      if (RETRY.includes(code)) {
        result.stopped = e instanceof ApiError ? e : new ApiError('UNKNOWN');
        return result;
      }
      // Lo que manda el servidor se relee después; la cola no se atasca con algo que nunca va a pasar.
      db.markSynced(entries.map((x) => x.id));
      if (SERVER_WINS.includes(code)) result.conflicts++;
      else result.rejected.push(code);
    }
  }
  return result;
}

/** `false`: todavía no se puede (su persona no existe aún en el servidor). */
async function sendOne(api: SyncApi, ctx: SyncContext, coll: ServerCollection, id: string): Promise<boolean> {
  if (coll === 'elders') {
    const elder = raw('elders', id);
    // Borrar a una persona en el servidor tiene plazo y confirmación propios (Ajustes): aquí nunca se borra.
    if (!elder || elder.deletedAt || ctx.role !== 'caregiver') return true;
    let elderId = id;
    if (!elder.remote) {
      const created = await api.createElder({ displayName: displayName(elder) || 'Sin nombre', locale: 'es', timeZone: ctx.timeZone });
      db.rekeyElder(id, created.elderId);
      elderId = created.elderId;
      save('elders', { ...elder, id: elderId, elderId }, {}, { version: 1 });
      ctx.onElderCreated?.({ ...created, localId: id });
    }
    const current = raw('elders', elderId)!;
    await api.updateElder(elderId, toElderPatch(current));
    return true;
  }

  if (coll === 'medications') {
    const med = raw('medications', id);
    if (!med || ctx.role !== 'caregiver') return true;
    if (!med.elderId || !raw('elders', med.elderId)?.remote) return false;
    if (med.deletedAt) {
      if (med.remote) await api.deleteMedication(med.elderId, id);
      save('medications', med, {}, undefined, true);
      return true;
    }
    const saved = await api.saveMedication(med.elderId, id, toServerMedication(med));
    // La versión nueva se guarda antes del horario: si este falla, el reintento no choca consigo mismo.
    const remote = { ...med.remote, version: saved.version };
    save('medications', med, {}, remote);
    const schedule = toServerSchedule({ ...med, remote });
    if (schedule.times.length) {
      const schedId = remote.schedId ?? ctx.newId();
      const s = await api.saveSchedule(med.elderId, id, schedId, schedule);
      save('medications', med, {}, { ...remote, schedId, schedVersion: s.version });
    }
    await sendStock(api, raw('medications', id)!);
    return true;
  }

  if (coll === 'appointments') {
    const appt = raw('appointments', id);
    if (!appt || ctx.role !== 'caregiver') return true;
    if (!appt.elderId || !raw('elders', appt.elderId)?.remote) return false;
    if (appt.deletedAt) {
      if (appt.remote) await api.deleteAppointment(appt.elderId, id);
      save('appointments', appt, {}, undefined, true);
      return true;
    }
    const saved = await api.saveAppointment(appt.elderId, id, toServerAppointment(appt));
    save('appointments', appt, {}, { version: saved.version });
    return true;
  }

  if (coll === 'checkins') {
    const c = raw('checkins', id);
    const answers = c && !c.deletedAt ? toServerCheckin(c) : null;
    // Solo el adulto mayor responde su chequeo, y solo con las tres respuestas.
    if (!c || !answers || ctx.role !== 'elder') return true;
    await api.saveCheckin(c.date, answers);
    save('checkins', c, {}, { version: 1 });
    return true;
  }

  const dose = raw('doses', id);
  if (!dose?.elderId) return true;
  const answer = toAnswer(dose);
  if (!answer) return true;
  const o = await api.answerOccurrence(dose.elderId, id, answer);
  save('doses', dose, fromOccurrence(o, dose), { version: o.version });
  return true;
}

/** Lo que el cuidador corrigió o compró. Si no cambió desde la última lectura, no se envía (el servidor ya lo descuenta solo). */
async function sendStock(api: SyncApi, med: Collections['medications']) {
  const remote = med.remote;
  if (!remote || !med.elderId) return;
  const known = remote.stockVersion !== undefined ? (remote.stockQty ?? null) : null;
  if (med.unitsOnHand === known) return;
  if (med.unitsOnHand === null && remote.stockVersion === undefined) return;
  const stock = await api.saveStock(med.elderId, med.id, {
    quantity: med.unitsOnHand === null ? null : Math.round(Math.max(0, med.unitsOnHand) * 1000) / 1000,
    ...(med.unitsOnHand !== null ? { alertDays: Math.min(60, Math.max(1, Math.round(med.refillAlertDays || 5))) } : {}),
    ...(remote.stockVersion !== undefined ? { version: remote.stockVersion } : {}),
  });
  const next = { ...remote, stockVersion: stock?.version, stockQty: stock?.quantity ?? null };
  if (!stock) delete next.stockVersion;
  save('medications', med, {}, next);
}

// ── Lectura ──────────────────────────────────────────────────

export interface PullResult {
  /** La cuenta existe en Cognito pero no en BUDDY: falta `PUT /me`. */
  noProfile: boolean;
  /** Personas sin consentimiento: sus datos no se pueden ver (y se dice). */
  consentPending: string[];
  elderIds: string[];
}

const blankElder = (elderId: string, name: string, timeZone: string): ServerElder => ({
  elderId,
  displayName: name,
  locale: 'es',
  timeZone,
  gender: null,
  birthYear: null,
  notes: null,
  phone: null,
  loginId: null,
});

/** Persona y día del último historial leído. En memoria: al abrir la app se vuelve a leer una vez. */
const historyRead = new Map<string, string>();

export async function pull(api: SyncApi, ctx: SyncContext): Promise<PullResult> {
  const me = await api.getMe();
  if (me.status === 'no_profile') return { noProfile: true, consentPending: [], elderIds: [] };
  const elderIds =
    ctx.role === 'elder' ? [me.me.userId] : me.me.links.filter((l) => l.direction === 'CARES_FOR' && l.status === 'ACTIVE').map((l) => l.otherUserId);
  const busy = new Set(pendingForServer(ctx.ownerId).map((c) => c.entityId));
  const consentPending: string[] = [];

  for (const elderId of elderIds) {
    const base = { id: elderId, ownerUserId: ctx.ownerId, elderId };
    const local = raw('elders', elderId);
    if (!busy.has(elderId)) {
      // El adulto mayor no puede leer su ficha (`GET /elders/{id}` es del cuidador): basta con su nombre.
      let server: ServerElder | null = ctx.role === 'elder' ? blankElder(elderId, me.me.displayName, me.me.timeZone) : null;
      if (!server) {
        try {
          server = await api.getElder(elderId);
        } catch (e) {
          if (!(e instanceof ApiError && e.code === 'CONSENT_PENDING')) throw e;
          server = blankElder(elderId, local ? displayName(local) : '', ctx.timeZone);
        }
      }
      save('elders', base, fromServerElder(server, local), { version: local?.remote?.version ?? 1 });
    }

    let meds: Medications;
    try {
      meds = await api.getMedications(elderId);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'CONSENT_PENDING') {
        consentPending.push(elderId);
        continue;
      }
      throw e;
    }
    const seen = new Set<string>();
    for (const m of meds.medications) {
      seen.add(m.medId);
      if (busy.has(m.medId)) continue;
      const s = m.schedules[0];
      const local = raw('medications', m.medId);
      // Existencias: si el servidor las cuenta, mandan; si dejó de contarlas, ya no hay; si nunca las contó, quedan las de aquí.
      const counted = m.stock ? { unitsOnHand: m.stock.quantity, refillAlertDays: m.stock.alertDays } : local?.remote?.stockVersion !== undefined ? { unitsOnHand: null } : {};
      save('medications', { ...base, id: m.medId }, { ...fromServerMedication(m, local), ...counted }, {
        version: m.version,
        ...(s ? { schedId: s.schedId, schedVersion: s.version } : {}),
        ...(m.stock ? { stockVersion: m.stock.version, stockQty: m.stock.quantity } : {}),
      });
    }
    // Lo que se borró en el servidor (o desde otro celular) desaparece de la caché.
    for (const m of db.list('medications', ctx.ownerId, elderId)) {
      if (m.remote && !seen.has(m.id) && !busy.has(m.id)) save('medications', m, {}, m.remote, true);
    }

    const occ = await api.getOccurrences(elderId, addDays(ctx.today, -1), addDays(ctx.today, 1));
    const live = new Set<string>();
    for (const o of occ.occurrences) {
      live.add(o.occId);
      if (busy.has(o.occId)) continue;
      save('doses', { ...base, id: o.occId }, fromOccurrence(o, raw('doses', o.occId)), { version: o.version });
    }
    // Tomas creadas en este celular antes del modo servidor, o canceladas allá: en el rango leído solo valen las del servidor.
    const from = addDays(ctx.today, -1);
    const to = addDays(ctx.today, 1);
    for (const d of db.list('doses', ctx.ownerId, elderId)) {
      if (d.date >= from && d.date <= to && !live.has(d.id) && !busy.has(d.id)) save('doses', d, {} as Partial<Fields<DoseEvent>>, d.remote, true);
    }

    // Historial (fase E): una vez al día, las tomas de los 30 días anteriores. Solo se agregan; nada se borra por no venir.
    const historyKey = `${ctx.ownerId}:${elderId}`;
    if (historyRead.get(historyKey) !== ctx.today) {
      const old = await api.getOccurrences(elderId, addDays(ctx.today, -30), addDays(ctx.today, -2));
      for (const o of old.occurrences) if (!busy.has(o.occId)) save('doses', { ...base, id: o.occId }, fromOccurrence(o, raw('doses', o.occId)), { version: o.version });
      historyRead.set(historyKey, ctx.today);
    }

    // Citas (fase D).
    const appts = await api.getAppointments(elderId);
    const seenAppts = new Set<string>();
    for (const a of appts.appointments) {
      seenAppts.add(a.apptId);
      if (!busy.has(a.apptId)) save('appointments', { ...base, id: a.apptId }, fromServerAppointment(a, raw('appointments', a.apptId)), { version: a.version });
    }
    for (const a of db.list('appointments', ctx.ownerId, elderId)) {
      if (a.remote && !seenAppts.has(a.id) && !busy.has(a.id)) save('appointments', a, {} as Partial<Fields<Appointment>>, a.remote, true);
    }
  }

  // Personas que ya no están vinculadas a esta cuenta.
  if (ctx.role === 'caregiver') {
    for (const e of db.list('elders', ctx.ownerId)) if (e.remote && !elderIds.includes(e.id) && !busy.has(e.id)) save('elders', e, {} as Partial<Fields<Elder>>, e.remote, true);
  }
  return { noProfile: false, consentPending, elderIds };
}

