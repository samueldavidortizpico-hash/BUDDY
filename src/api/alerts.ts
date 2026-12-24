/**
 * Ayuda, chequeo diario, alertas y contacto de confianza (contrato 0.10.0 a 1.0.0; fase F). Pedir ayuda y responder el chequeo
 * son del adulto mayor; las alertas las ven sus cuidadores con consentimiento. Nada de esto depende del plan.
 *
 * Una alerta nunca es una emergencia: `UNCONFIRMED` es "sin confirmar" (pudo tomarla y no marcarla) y `SILENCE` es "el celular
 * no se comunica", nunca "le pasó algo". Un `kind` desconocido se muestra como genérico.
 */
import type { ApiClient } from './client';
import { type CheckinAnswers, type Checkin, parseCheckin } from './care-plan';
import { ApiError } from './errors';
import { bool, knownOrNull, list, nothing, nullable, num, object, optional, str } from './parse';
import { route, ROUTES } from './routes';

export type AlertKind = 'UNCONFIRMED' | 'HELP' | 'CALL' | 'PERMISSION' | 'SILENCE' | 'SESSION_EXPIRING' | 'LOW_STOCK' | 'DEVICE_LOST' | 'CAREGIVER_NO_DEVICE';
export const ALERT_KINDS: readonly AlertKind[] = ['UNCONFIRMED', 'HELP', 'CALL', 'PERMISSION', 'SILENCE', 'SESSION_EXPIRING', 'LOW_STOCK', 'DEVICE_LOST', 'CAREGIVER_NO_DEVICE'];

export interface AlertPerson {
  userId: string;
  displayName: string | null;
  at: string;
}
export interface ServerAlert {
  alertId: string;
  /** `null`: un tipo que esta versión de la app no conoce (se muestra como genérico). */
  kind: AlertKind | null;
  openedAt: string;
  state: 'OPEN' | 'ACKED' | 'RESOLVED' | null;
  dueAt?: string;
  pendingDoses?: number;
  presses?: number;
  lastPressAt?: string;
  lastSeenAt?: string;
  sessionExpiresAt?: string;
  medIds?: string[];
  checkinDate?: string;
  caregiver?: { userId: string; displayName: string | null };
  seenBy: AlertPerson[];
  ackedBy: AlertPerson | null;
}
export interface HelpResult {
  alertId: string;
  merged: boolean;
  /** Solo `SENT` dice que el servicio de envío lo aceptó (no que alguien lo vio). En lo demás, ofrecer llamar. */
  notice: 'SENT' | 'NO_DEVICES' | 'PENDING' | 'NO_CONSENT' | null;
  notifiedPeople: number;
  /** `true` = no salió ningún aviso real (dev). */
  simulated: boolean;
}
export interface TrustedContact {
  contactId: string;
  name: string;
  phone: string;
  version: number;
  updatedAt: string;
  /** Lo que respondió el adulto mayor sobre ESTE contacto. Solo con `GRANTED` se le avisaría. */
  consent: 'PENDING' | 'GRANTED' | 'REVOKED' | null;
}
export interface TrustedContactInput {
  name: string;
  /** Internacional: `+573001234567`. */
  phone: string;
  version?: number;
}

const person = object<AlertPerson>({ userId: str, displayName: nullable(str), at: str });
const parseAlert = object<ServerAlert>({
  alertId: str,
  kind: knownOrNull(...ALERT_KINDS),
  openedAt: str,
  state: knownOrNull('OPEN', 'ACKED', 'RESOLVED'),
  dueAt: optional(str),
  pendingDoses: optional(num),
  presses: optional(num),
  lastPressAt: optional(str),
  lastSeenAt: optional(str),
  sessionExpiresAt: optional(str),
  medIds: optional(list(str)),
  checkinDate: optional(str),
  caregiver: optional(object<{ userId: string; displayName: string | null }>({ userId: str, displayName: nullable(str) })),
  seenBy: list(person),
  ackedBy: nullable(person),
});
const parseHelp = object<HelpResult>({
  alertId: str,
  merged: bool,
  notice: knownOrNull('SENT', 'NO_DEVICES', 'PENDING', 'NO_CONSENT'),
  notifiedPeople: num,
  simulated: bool,
});
const parseContact = object<{ contact: TrustedContact | null }>({
  contact: nullable(object<TrustedContact>({ contactId: str, name: str, phone: str, version: num, updatedAt: str, consent: knownOrNull('PENDING', 'GRANTED', 'REVOKED') })),
});

export const alertsApi = (api: ApiClient) => ({
  /** Adulto mayor. `key`: un UUID por pulsación; repetirlo no avisa dos veces. Hasta 25 s: el servidor puede tardar 20. */
  requestHelp: async (key: string): Promise<HelpResult> =>
    (await api.request({ ...route(ROUTES.help), headers: { 'Idempotency-Key': key }, parse: parseHelp, timeoutMs: 25_000 })).data,
  /** Adulto mayor: chequeo de hoy o de ayer (su día local). Repetirlo reemplaza. Solo `q3: 'YES'` avisa. */
  saveCheckin: async (date: string, answers: CheckinAnswers): Promise<Checkin> =>
    (await api.request({ ...route(ROUTES.putCheckin, { date }), body: { answers }, parse: parseCheckin })).data,
  /** Cuidadores con consentimiento. Máximo 31 días por petición y 90 hacia atrás. */
  getCheckins: async (elderId: string, from: string, to: string): Promise<Checkin[]> => {
    const r = route(ROUTES.getCheckins, { elderId });
    return (await api.request({ ...r, path: `${r.path}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, parse: object<{ checkins: Checkin[] }>({ checkins: list(parseCheckin) }) })).data.checkins;
  },
  /** Últimos 30 días, la más nueva primero (máximo 50). */
  getAlerts: async (elderId: string): Promise<ServerAlert[]> =>
    (await api.request({ ...route(ROUTES.getAlerts, { elderId }), parse: object<{ alerts: ServerAlert[] }>({ alerts: list(parseAlert) }) })).data.alerts,
  markAlert: async (elderId: string, alertId: string, status: 'SEEN' | 'ACKED'): Promise<ServerAlert> =>
    (await api.request({ ...route(ROUTES.putAlert, { elderId, alertId }), body: { status }, parse: parseAlert })).data,
  /** El cuidador principal y el propio adulto mayor. */
  getTrustedContact: async (elderId: string): Promise<TrustedContact | null> =>
    (await api.request({ ...route(ROUTES.getTrustedContact, { elderId }), parse: parseContact })).data.contact,
  /** Cuidador principal. Cada cambio lo deja en `PENDING` hasta que el adulto mayor lo acepte. */
  saveTrustedContact: async (elderId: string, input: TrustedContactInput): Promise<TrustedContact> => {
    const r = await api.request({ ...route(ROUTES.putTrustedContact, { elderId }), body: input, parse: parseContact });
    if (!r.data.contact) throw new ApiError('BAD_RESPONSE');
    return r.data.contact;
  },
  deleteTrustedContact: async (elderId: string): Promise<void> => (await api.request({ ...route(ROUTES.deleteTrustedContact, { elderId }), parse: nothing })).data,
});
