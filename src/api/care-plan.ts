/**
 * Existencias, citas y resumen del día (contrato 0.15.0 a 0.16.0; fases D y E). Escribe el cuidador principal; las de plan dan
 * `PLAN_REQUIRED` si el suyo no las incluye. La app transporta lo que se escribió y muestra cuentas: no deduce nada clínico.
 */
import type { ApiClient } from './client';
import { list, nothing, nullable, num, object, oneOf, optional, str } from './parse';
import { route, ROUTES } from './routes';

export interface StockInput {
  /** Cuánto hay ahora, en la unidad de la dosis. `null` = dejar de contar. */
  quantity: number | null;
  /** Avisar cuando alcance para estos días o menos (1 a 60). */
  alertDays?: number;
  /** La que se leyó; no enviarla la primera vez. */
  version?: number;
}
export interface Stock {
  quantity: number;
  alertDays: number;
  /** Solo en la lista de medicamentos: días completos que alcanza con los horarios de ahora. Una resta, no un consejo. */
  daysLeft?: number | null;
  countedAt: string;
  version: number;
}
export interface AppointmentInput {
  title: string;
  /** Día y hora locales del adulto mayor. */
  localDate: string;
  localTime: string;
  place?: string;
  notes?: string;
  /** Minutos antes para avisar; `null` = sin recordatorio del servidor. */
  reminderMin: number | null;
  version?: number;
}
export interface Appointment extends Omit<AppointmentInput, 'version'> {
  apptId: string;
  startsAt: string;
  version: number;
  updatedAt: string;
}
export interface Appointments {
  timeZone: string;
  today: string;
  appointments: Appointment[];
}
export interface Checkin {
  date: string;
  answers: CheckinAnswers;
  questionsVersion: number;
  receivedAt: string;
}
/** Las tres preguntas del servidor (versión 1). Se guardan tal cual. */
export interface CheckinAnswers {
  /** ¿Cómo te sientes hoy? */
  q1: 'GOOD' | 'FAIR' | 'BAD';
  /** ¿Ya comiste algo? */
  q2: 'YES' | 'NOT_YET';
  /** ¿Quieres que te llamen? Solo `YES` avisa a alguien. */
  q3: 'YES' | 'NO';
}
export interface DaySummary {
  timeZone: string;
  today: string;
  date: string;
  /** `unconfirmed`: ya pasó su hora y nadie respondió. No significa que no se tomara. */
  doses: { total: number; taken: number; skipped: number; unconfirmed: number; upcoming: number };
  checkin: Checkin | null;
  /** Última señal del celular; no depende de `date`. */
  lastSeenAt: string | null;
}

export const parseStock = object<Stock>({ quantity: num, alertDays: num, daysLeft: optional(nullable(num)), countedAt: str, version: num });
const parseAppointment = object<Appointment>({
  apptId: str,
  title: str,
  localDate: str,
  localTime: str,
  place: optional(str),
  notes: optional(str),
  reminderMin: nullable(num),
  startsAt: str,
  version: num,
  updatedAt: str,
});
export const parseCheckin = object<Checkin>({
  date: str,
  answers: object<CheckinAnswers>({ q1: oneOf('GOOD', 'FAIR', 'BAD'), q2: oneOf('YES', 'NOT_YET'), q3: oneOf('YES', 'NO') }),
  questionsVersion: num,
  receivedAt: str,
});
const parseSummary = object<DaySummary>({
  timeZone: str,
  today: str,
  date: str,
  doses: object<DaySummary['doses']>({ total: num, taken: num, skipped: num, unconfirmed: num, upcoming: num }),
  checkin: nullable(parseCheckin),
  lastSeenAt: nullable(str),
});

export const carePlanApi = (api: ApiClient) => ({
  /** `null` al dejar de contar (204). */
  saveStock: async (elderId: string, medId: string, input: StockInput): Promise<Stock | null> =>
    (await api.request({ ...route(ROUTES.putStock, { elderId, medId }), body: input, parse: nullable(parseStock) })).data,
  getAppointments: async (elderId: string): Promise<Appointments> =>
    (await api.request({
      ...route(ROUTES.getAppointments, { elderId }),
      parse: object<Appointments>({ timeZone: str, today: str, appointments: list(parseAppointment) }),
    })).data,
  /** `apptId`: UUID creado en el celular; repetir no duplica. */
  saveAppointment: async (elderId: string, apptId: string, input: AppointmentInput): Promise<Appointment> =>
    (await api.request({ ...route(ROUTES.putAppointment, { elderId, apptId }), body: input, parse: parseAppointment })).data,
  deleteAppointment: async (elderId: string, apptId: string): Promise<void> =>
    (await api.request({ ...route(ROUTES.deleteAppointment, { elderId, apptId }), parse: nothing })).data,
  /** Hoy (sin `date`) o hasta 90 días atrás. Solo el cuidador principal, con plan PLUS o más. */
  getSummary: async (elderId: string, date?: string): Promise<DaySummary> => {
    const r = route(ROUTES.getSummary, { elderId });
    return (await api.request({ ...r, path: date ? `${r.path}?date=${encodeURIComponent(date)}` : r.path, parse: parseSummary })).data;
  },
});
