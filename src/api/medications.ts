/**
 * Medicamentos, horarios y tomas de un adulto mayor. La app transporta lo que escribió el cuidador: no valida dosis, no
 * interpreta textos y no deduce nada clínico.
 *
 * Qué hace la pantalla con cada error (el cliente nunca repite una escritura por su cuenta):
 * - `VERSION_CONFLICT`: otra persona lo cambió antes. `reload()`, mostrar lo actual y preguntar. No reenviar a ciegas.
 * - `CARE_LIMIT_REACHED`: tope técnico (100 medicamentos por persona, 10 horarios por medicamento). No ofrecer otro plan.
 * - `CONFLICT`, `NETWORK`, `TIMEOUT`: se puede repetir igual; con los mismos ids no se crea nada dos veces.
 * - `NOT_FOUND` al editar: otra persona lo borró. Quitarlo de la pantalla; ese id no se reutiliza.
 * - `CONSENT_PENDING`: el adulto mayor no ha aceptado, o retiró el permiso.
 * - `OCCURRENCE_FUTURE_DAY`: la toma es de mañana en adelante, según el día del adulto mayor. Nada cambió: mostrar
 *   `FUTURE_DAY_MESSAGE` y no repetir. No debería llegar: los botones van solo si `localDate <= today`.
 */
import { parseStock, type Stock } from './care-plan';
import type { ApiClient } from './client';
import { list, nothing, nullable, num, object, oneOf, optional, str } from './parse';
import { route, ROUTES } from './routes';

export type MedicationForm = 'TABLET' | 'CAPSULE' | 'SYRUP' | 'DROPS' | 'CREAM' | 'INJECTION' | 'PATCH' | 'OTHER';
export type DoseUnit = 'UNIT' | 'ML' | 'DROPS' | 'APPLICATION';

/** Reemplaza el medicamento entero: un opcional que no se envía queda borrado. */
export interface MedicationInput {
  name: string;
  /** Texto libre, por ejemplo "50 mg". */
  strength?: string;
  form: MedicationForm;
  doseAmount: number;
  doseUnit: DoseUnit;
  instructions?: string;
  status: 'ACTIVE' | 'PAUSED';
  /** La que leyó la app. Obligatoria al editar; no enviarla al crear. */
  version?: number;
}
export interface Medication extends Omit<MedicationInput, 'version'> {
  medId: string;
  version: number;
  updatedAt: string;
}
/** Reemplaza el horario entero. Horas y fechas locales del adulto mayor, nunca del celular del cuidador. */
export interface ScheduleInput {
  /** "08:00", de 1 a 24. "Cada N horas" se envía como la lista de horas. */
  times: string[];
  /** 0 = domingo … 6 = sábado. Todos los días = los siete. */
  daysOfWeek: number[];
  /** AAAA-MM-DD. */
  startDate: string;
  /** Inclusive. Sin ella, no termina. */
  endDate?: string;
  /** Igual que en el medicamento. */
  version?: number;
}
export interface Schedule extends Omit<ScheduleInput, 'version'> {
  medId: string;
  schedId: string;
  version: number;
  updatedAt: string;
}
export interface ScheduleSaved extends Schedule {
  /** Desde qué día rigen las horas enviadas. Si es mañana, decirlo: hoy sigue con las de antes. */
  appliesFrom: string;
}
export interface Medications {
  /** Sube con cada cambio de medicamentos, horarios, consentimiento o zona. */
  configVersion: number;
  /** Zona del adulto mayor. Rige todas las horas. */
  timeZone: string;
  /** `stock`: solo si se cuentan sus existencias (contrato 0.15.0). */
  medications: (Medication & { schedules: Schedule[]; stock?: Stock; /** 1.1.0: cuándo se subió su foto; `null` = sin foto; ausente = servidor 1.0.0. */ photoAt?: string | null })[];
}

/** Una toma. Copia el medicamento de ese momento: el historial no cambia aunque luego se edite o se borre. */
export interface Occurrence {
  occId: string;
  medId: string;
  schedId: string;
  localDate: string;
  /** La hora escrita en el horario, para mostrarla. Para avisar, `dueAt`. */
  localTime: string;
  /** Instante exacto en UTC. */
  dueAt: string;
  timeZone: string;
  name: string;
  strength?: string;
  form: MedicationForm;
  doseAmount: number;
  doseUnit: DoseUnit;
  instructions?: string;
  /** `PENDING` con `dueAt` pasado = sin respuesta, nunca "omitida". `TAKEN` = la persona dijo que la tomó. */
  status: 'PENDING' | 'TAKEN' | 'SKIPPED';
  /** Solo si hay respuesta, igual que los dos siguientes. */
  answeredAt?: string;
  answeredRole?: 'SELF' | 'ADMIN' | 'NURSE';
  answeredClient?: 'ELDER_APP' | 'CAREGIVER_APP';
  version: number;
  updatedAt: string;
}
export interface Occurrences {
  timeZone: string;
  /** Hoy en la zona del adulto mayor. Solo se pueden marcar las tomas con `localDate <= today`. */
  today: string;
  /** Por orden de `dueAt`. Las canceladas no aparecen. */
  occurrences: Occurrence[];
}
export interface AnswerInput {
  /** `PENDING` deshace la respuesta. */
  status: Occurrence['status'];
  /** La que leyó la app. */
  version: number;
  /** Cuándo respondió la persona (UTC, terminada en Z), si el celular estaba sin red. Sin ella, la hora del servidor. */
  answeredAt?: string;
}

/** Para `OCCURRENCE_FUTURE_DAY`. Sirve igual para el adulto mayor y para quien lo cuida. */
export const FUTURE_DAY_MESSAGE = 'Esta toma es de mañana o después. Todavía no se puede marcar: podrás hacerlo ese día.';

const form = oneOf('TABLET', 'CAPSULE', 'SYRUP', 'DROPS', 'CREAM', 'INJECTION', 'PATCH', 'OTHER');
const doseUnit = oneOf('UNIT', 'ML', 'DROPS', 'APPLICATION');
const medication = { medId: str, name: str, strength: optional(str), form, doseAmount: num, doseUnit, instructions: optional(str), status: oneOf('ACTIVE', 'PAUSED'), version: num, updatedAt: str };
const schedule = { medId: str, schedId: str, times: list(str), daysOfWeek: list(num), startDate: str, endDate: optional(str), version: num, updatedAt: str };

const parseMedication = object<Medication>(medication);
const parseScheduleSaved = object<ScheduleSaved>({ ...schedule, appliesFrom: str });
const parseMedications = object<Medications>({
  configVersion: num,
  timeZone: str,
  medications: list(object<Medications['medications'][number]>({ ...medication, schedules: list(object<Schedule>(schedule)), stock: optional(parseStock), photoAt: (v) => (v === undefined ? undefined : nullable(str)(v)) })),
});
const parseOccurrence = object<Occurrence>({
  occId: str,
  medId: str,
  schedId: str,
  localDate: str,
  localTime: str,
  dueAt: str,
  timeZone: str,
  name: str,
  strength: optional(str),
  form,
  doseAmount: num,
  doseUnit,
  instructions: optional(str),
  status: oneOf('PENDING', 'TAKEN', 'SKIPPED'),
  answeredAt: optional(str),
  answeredRole: optional(oneOf('SELF', 'ADMIN', 'NURSE')),
  answeredClient: optional(oneOf('ELDER_APP', 'CAREGIVER_APP')),
  version: num,
  updatedAt: str,
});
const parseOccurrences = object<Occurrences>({ timeZone: str, today: str, occurrences: list(parseOccurrence) });

/** `deviceId`: el de este celular, o `undefined` si el teléfono no dejó leerlo. Marcar una toma no depende de él. */
export const medicationsApi = (api: ApiClient, deviceId: () => Promise<string | undefined>) => ({
  /** El cuidador principal siempre; los demás, con consentimiento. Lo borrado no aparece. */
  getMedications: async (elderId: string): Promise<Medications> =>
    (await api.request({ ...route(ROUTES.getMedications, { elderId }), parse: parseMedications })).data,
  /**
   * Cuidador principal. Crear, editar, pausar y reanudar son lo mismo. `medId`: un UUID creado por la app UNA vez, al abrir el
   * formulario (`randomUUID` de expo-crypto), para que reintentar no cree otro.
   */
  saveMedication: async (elderId: string, medId: string, input: MedicationInput): Promise<Medication> =>
    (await api.request({ ...route(ROUTES.putMedication, { elderId, medId }), body: input, parse: parseMedication })).data,
  /** Cuidador principal. Borra también sus horarios. Se puede repetir. */
  deleteMedication: async (elderId: string, medId: string): Promise<void> =>
    (await api.request({ ...route(ROUTES.deleteMedication, { elderId, medId }), parse: nothing })).data,
  /** Cuidador principal. `schedId`: igual que `medId`. */
  saveSchedule: async (elderId: string, medId: string, schedId: string, input: ScheduleInput): Promise<ScheduleSaved> =>
    (await api.request({ ...route(ROUTES.putSchedule, { elderId, medId, schedId }), body: input, parse: parseScheduleSaved })).data,
  /** Cuidador principal. Se puede repetir. */
  deleteSchedule: async (elderId: string, medId: string, schedId: string): Promise<void> =>
    (await api.request({ ...route(ROUTES.deleteSchedule, { elderId, medId, schedId }), parse: nothing })).data,
  /**
   * Tomas entre dos fechas AAAA-MM-DD del adulto mayor, las dos inclusive. Máximo 31 días por petición y 90 hacia atrás; hacia
   * adelante hay 7 días contando hoy. Sin consentimiento no se genera ninguna.
   */
  getOccurrences: async (elderId: string, from: string, to: string): Promise<Occurrences> => {
    const { method, path } = route(ROUTES.getOccurrences, { elderId });
    return (await api.request({ method, path: `${path}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, parse: parseOccurrences })).data;
  },
  /**
   * Marcar o deshacer. El adulto mayor siempre; cuidador principal y enfermera, con consentimiento; un familiar recibe
   * `NOT_FOUND`. Hasta 7 días atrás. Repetir la misma respuesta es seguro.
   */
  answerOccurrence: async (elderId: string, occId: string, answer: AnswerInput): Promise<Occurrence> =>
    (await api.request({ ...route(ROUTES.putOccurrence, { elderId, occId }), body: { ...answer, deviceId: await deviceId() }, parse: parseOccurrence })).data,
});
