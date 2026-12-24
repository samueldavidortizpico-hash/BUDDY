/**
 * Traducción entre el servidor (docs/backend/openapi.yaml) y la base local, que en modo servidor es su caché. Funciones puras.
 *
 * El servidor guarda menos que la app: principio activo, para qué sirve, descripción, foto, existencias locales y el perfil de
 * salud (alergias, condiciones…) se quedan SOLO en el celular donde se escribieron. Lo que el servidor sí guarda, manda.
 * Nada se interpreta: la app transporta lo que escribió el cuidador (buddy-medical-safety).
 */
import type {
  AppointmentInput,
  CheckinAnswers,
  ElderPatch,
  MedicationInput,
  Occurrence,
  Schedule,
  ScheduleInput,
  ServerAppointment,
  Elder as ServerElder,
  Gender as ServerGender,
  Medication as ServerMedication,
} from '@/api';
import { scheduleDays, scheduleTimes } from '@/domain/schedule';
import { ALERT_KINDS, appointmentAddress, type Appointment, type CheckinAnswer, type DoseEvent, type DoseStatus, type DoseUnit, type Elder, type Gender, type MedForm, type Medication, type Weekday } from '@/domain/types';
import { toE164 } from '@/domain/validation';

const ALL_DAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

/** Lo que la sincronización escribe en un registro: el resto de `SyncMeta` lo pone ella. */
export type Fields<T> = Omit<T, 'id' | 'ownerUserId' | 'elderId' | 'createdBy' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'syncStatus' | 'version' | 'remote'>;

// ── Medicamentos ─────────────────────────────────────────────

export function toServerMedication(med: Medication): MedicationInput {
  const strength = med.strength.trim();
  const instructions = med.instructions.trim();
  return {
    name: med.name.trim(),
    ...(strength ? { strength } : {}),
    form: med.form.toUpperCase() as MedicationInput['form'],
    doseAmount: med.doseAmount,
    doseUnit: med.doseUnit.toUpperCase() as MedicationInput['doseUnit'],
    ...(instructions ? { instructions } : {}),
    status: med.paused ? 'PAUSED' : 'ACTIVE',
    ...(med.remote ? { version: med.remote.version } : {}),
  };
}

/** Un horario por medicamento. "Cada N horas" viaja como la lista de horas. */
export function toServerSchedule(med: Medication): ScheduleInput {
  const days = scheduleDays(med.schedule);
  return {
    times: [...new Set(scheduleTimes(med.schedule))].sort(),
    daysOfWeek: days.length ? [...days].sort() : ALL_DAYS,
    startDate: med.startDate,
    ...(med.endDate ? { endDate: med.endDate } : {}),
    ...(med.remote?.schedVersion !== undefined ? { version: med.remote.schedVersion } : {}),
  };
}

/**
 * Medicamento del servidor sobre el local (si existe). Con varios horarios (creados fuera de esta app) se juntan sus horas: la
 * app muestra uno. ponytail: días y fechas salen del primero; si el backend permite horarios distintos por día, mostrar la lista.
 */
export function fromServerMedication(s: ServerMedication & { schedules: Schedule[] }, local?: Medication): Fields<Medication> {
  const first = s.schedules[0];
  const times = [...new Set(s.schedules.flatMap((x) => x.times))].sort();
  const days = first && first.daysOfWeek.length < 7 ? (first.daysOfWeek as Weekday[]) : [];
  return {
    activeIngredient: '',
    purpose: '',
    description: '',
    unitsPerPackage: null,
    unitsOnHand: null,
    refillAlertDays: 7,
    photoUri: null,
    ...strip(local),
    name: s.name,
    strength: s.strength ?? '',
    form: s.form.toLowerCase() as MedForm,
    doseAmount: s.doseAmount,
    doseUnit: s.doseUnit.toLowerCase() as DoseUnit,
    instructions: s.instructions ?? '',
    paused: s.status === 'PAUSED',
    schedule: { kind: 'times', times, days },
    startDate: first?.startDate ?? local?.startDate ?? s.updatedAt.slice(0, 10),
    endDate: first?.endDate ?? null,
  };
}

// ── Citas y chequeo (fases D y F) ────────────────────────────

/**
 * Lo que el servidor guarda de una cita: título, día, hora, lugar y notas. Médico, teléfono y preguntas se quedan en este celular.
 * Sin recordatorio del servidor (`reminderMin: null`): el celular del adulto mayor ya lo programa y no debe sonar dos veces.
 */
export function toServerAppointment(a: Appointment): AppointmentInput {
  const place = appointmentAddress(a).slice(0, 160);
  const notes = a.notes?.trim().slice(0, 500);
  return {
    title: (a.title.trim() || 'Cita').slice(0, 80),
    localDate: a.date,
    localTime: a.time,
    ...(place ? { place } : {}),
    ...(notes ? { notes } : {}),
    reminderMin: null,
    ...(a.remote ? { version: a.remote.version } : {}),
  };
}

/** Si el lugar no cambió, se conservan aquí sus partes (clínica, ciudad, referencia); si cambió en otro celular, manda el del servidor. */
export function fromServerAppointment(s: ServerAppointment, local?: Appointment): Fields<Appointment> {
  const samePlace = !!local && appointmentAddress(local) === (s.place ?? '');
  const base = strip(local);
  return {
    ...base,
    title: s.title,
    date: s.localDate,
    time: s.localTime,
    place: samePlace ? (base.place ?? '') : (s.place ?? ''),
    ...(samePlace ? {} : { institution: undefined, city: undefined, reference: undefined }),
    notes: s.notes,
  };
}

const Q1 = { good: 'GOOD', regular: 'FAIR', bad: 'BAD' } as const;
/** Las tres respuestas juntas, o `null` si falta alguna (el servidor las pide a la vez). Se guardan tal cual, sin interpretarlas. */
export function toServerCheckin(c: CheckinAnswer): CheckinAnswers | null {
  if (!c.mood || c.ate == null || c.wantsCall == null) return null;
  return { q1: Q1[c.mood], q2: c.ate ? 'YES' : 'NOT_YET', q3: c.wantsCall ? 'YES' : 'NO' };
}

// ── Tomas ────────────────────────────────────────────────────

const STATUS: Record<Occurrence['status'], DoseStatus> = { PENDING: 'pending', TAKEN: 'taken', SKIPPED: 'skipped' };
const ROLE = { SELF: 'elder', ADMIN: 'caregiver', NURSE: 'nurse' } as const;

/** Una toma del servidor. Lo que solo vive aquí (posponer, historial) se conserva mientras el servidor no diga otra cosa. */
export function fromOccurrence(o: Occurrence, local?: DoseEvent): Fields<DoseEvent> {
  const status = STATUS[o.status];
  // "Posponer" no existe en el servidor: una toma pospuesta aquí sigue PENDING allá.
  const snoozed = local?.status === 'snoozed' && status === 'pending' ? local : null;
  return {
    ...strip(local),
    medicationId: o.medId,
    date: o.localDate,
    time: o.localTime,
    status: snoozed ? 'snoozed' : status,
    respondedAt: o.answeredAt ?? snoozed?.respondedAt ?? null,
    snoozedTo: snoozed?.snoozedTo ?? null,
    snoozeCount: local?.snoozeCount ?? 0,
    answeredBy: o.answeredRole ? ROLE[o.answeredRole] : (snoozed?.answeredBy ?? null),
  };
}

/** Respuesta a enviar, o `null` si la toma no tiene nada que el servidor guarde (posponer es solo de este celular). */
export function toAnswer(dose: DoseEvent): { status: Occurrence['status']; version: number; answeredAt?: string } | null {
  if (!dose.remote || dose.status === 'snoozed') return null;
  const status = dose.status === 'taken' ? 'TAKEN' : dose.status === 'skipped' ? 'SKIPPED' : 'PENDING';
  return { status, version: dose.remote.version, ...(status !== 'PENDING' && dose.respondedAt ? { answeredAt: new Date(dose.respondedAt).toISOString() } : {}) };
}

// ── Adulto mayor ─────────────────────────────────────────────

const GENDER: Record<Gender, ServerGender> = { female: 'FEMALE', male: 'MALE', other: 'OTHER', undisclosed: 'UNDISCLOSED' };

export const displayName = (e: Pick<Elder, 'firstName' | 'lastName'>) => `${e.firstName} ${e.lastName}`.trim().slice(0, 80);

/** Lo que el servidor guarda del perfil. Un dato vacío no se envía: el contrato no permite borrarlo. */
export function toElderPatch(e: Elder): ElderPatch {
  const year = e.birthDate ? Number(e.birthDate.slice(0, 4)) : null;
  const phone = e.phone ? toE164(e.phone) : null;
  return {
    displayName: displayName(e) || 'Sin nombre',
    gender: GENDER[e.gender],
    ...(year && year >= 1900 ? { birthYear: year } : {}),
    ...(phone ? { phone } : {}),
    // Solo si se cambió aquí: un celular que no la conocía borraba la del servidor (regla 10 del contrato).
    ...(e.checkinTime !== (e.remote?.checkinTime ?? null) ? { checkinTime: e.checkinTime } : {}),
  };
}

/** Perfil del servidor sobre el local. Una persona que este celular no conocía queda con su registro ya terminado. */
export function fromServerElder(s: ServerElder, local?: Elder): Fields<Elder> {
  const [firstName = '', ...rest] = s.displayName.trim().split(/\s+/);
  const sameName = !!local && displayName(local) === s.displayName.trim();
  const gender = (Object.keys(GENDER) as Gender[]).find((k) => GENDER[k] === s.gender);
  return {
    gender: 'undisclosed',
    birthDate: null,
    age: null,
    weightKg: null,
    heightCm: null,
    relation: 'other',
    relationOther: '',
    allergies: [],
    conditions: [],
    avoid: [],
    surgeries: [],
    insurer: '',
    doctor: '',
    dietRestrictions: [],
    foodAllergies: [],
    checkinTime: null,
    summaries: 'daily',
    alertPrefs: Object.fromEntries(ALERT_KINDS.map((k) => [k, true])) as Elder['alertPrefs'],
    screen: { textScale: 'large', appearance: 'auto', voice: false, voiceRate: 0.9, maxSnoozes: 2 },
    equivalences: {},
    setupStep: 8,
    setupDone: true,
    ...strip(local),
    firstName: sameName ? local!.firstName : firstName,
    lastName: sameName ? local!.lastName : rest.join(' '),
    ...(gender ? { gender } : {}),
    ...(s.phone ? { phone: s.phone } : {}),
    ...(s.checkinTime !== undefined ? { checkinTime: s.checkinTime } : {}),
  };
}

function strip<T extends object>(r: T | undefined): Partial<T> {
  if (!r) return {};
  const { id: _i, ownerUserId: _o, elderId: _e, createdBy: _c, createdAt: _ca, updatedAt: _u, deletedAt: _d, syncStatus: _s, version: _v, remote: _r, ...rest } = r as T & Record<string, unknown>;
  return rest as Partial<T>;
}
