/** Plan, borrado con plazo y exportación de los datos (contrato 0.17.0 a 0.19.0). Todos los planes. */
import type { ApiClient } from './client';
import { ApiError } from './errors';
import { bool, list, nothing, num, nullable, object, oneOf, optional, str } from './parse';
import { route, ROUTES } from './routes';

export type PlanCode = 'GRATIS' | 'PLUS' | 'SALUD' | 'FAMILIAR';

/** Lo que el servidor dice del plan. Solo informa: cada ruta lo vuelve a comprobar (`PLAN_REQUIRED`, `PLAN_LIMIT_REACHED`). */
export interface Entitlements {
  plan: PlanCode;
  /** Solo para el cuidador. Puede estar en el pasado: entonces el plan es GRATIS. */
  validUntil?: string | null;
  /** Puede traer claves nuevas: las que la app no conozca se muestran igual. Las de seguridad siempre son `true`. */
  features: Record<string, boolean>;
  /** Topes: adultos mayores por cuenta; familiares y enfermeras por adulto mayor. Nunca copiarlos en la app. */
  limits: { elders: number; family: number; nurses: number };
  /** 1.0.0, solo el cuidador: personas suyas que pasan del tope del plan. Recordar, confirmar, ayuda y alertas siguen igual. */
  pausedElderIds?: string[];
  /** 1.1.0, solo el cuidador: cuenta de la fidelidad. `null` = nunca ha pagado. */
  billing?: { period: 'MONTHLY' | 'ANNUAL'; paidInRow: number; freeMonthsLeft: number; cancelled: boolean } | null;
}

const parseFeatures = (v: unknown): Record<string, boolean> => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new ApiError('BAD_RESPONSE');
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, bool(x)]));
};
const parseEntitlements = object<Entitlements>({
  plan: oneOf('GRATIS', 'PLUS', 'SALUD', 'FAMILIAR'),
  validUntil: optional(nullable(str)),
  features: parseFeatures,
  limits: object<Entitlements['limits']>({ elders: num, family: num, nurses: num }),
  pausedElderIds: optional(list(str)),
  billing: optional(nullable(object<NonNullable<Entitlements['billing']>>({ period: oneOf('MONTHLY', 'ANNUAL'), paidInRow: num, freeMonthsLeft: num, cancelled: bool }))),
});
const parseDeletion = object<{ deletionAt: string }>({ deletionAt: str });
/** El archivo tal cual: lo guarda la persona donde elija; la app no lo interpreta. */
const parseExport = (v: unknown): Record<string, unknown> => {
  if (typeof v !== 'object' || v === null) throw new ApiError('BAD_RESPONSE');
  return v as Record<string, unknown>;
};

export const accountApi = (api: ApiClient) => ({
  getEntitlements: async (): Promise<Entitlements> => (await api.request({ ...route(ROUTES.getEntitlements), parse: parseEntitlements })).data,
  /**
   * Pide borrar la propia cuenta: se borra en `deletionAt` (7 días) y hasta entonces todo sigue igual. Repetir da la misma fecha.
   * `PRIMARY_OF_ELDER`: es el cuidador principal de alguien; primero traspasar o pedir también el borrado de esa persona.
   */
  deleteMe: async (): Promise<string> => (await api.request({ ...route(ROUTES.deleteMe), parse: parseDeletion })).data.deletionAt,
  cancelMeDeletion: async (): Promise<void> => (await api.request({ ...route(ROUTES.cancelMeDeletion), parse: nothing })).data,
  /** Cuidador principal: borrar a la persona y todos sus datos, con el mismo plazo. */
  deleteElder: async (elderId: string): Promise<string> => (await api.request({ ...route(ROUTES.deleteElder, { elderId }), parse: parseDeletion })).data.deletionAt,
  cancelElderDeletion: async (elderId: string): Promise<void> => (await api.request({ ...route(ROUTES.cancelElderDeletion, { elderId }), parse: nothing })).data,
  /**
   * Latido del celular del adulto mayor: "la app está viva y así está su permiso de avisos". Sin ubicación ni batería. El servidor
   * guarda uno por hora salvo cambios; si el permiso pasa a DENIED, avisa a su cuidador una vez.
   */
  heartbeat: async (deviceId: string, granted: boolean): Promise<void> =>
    (await api.request({ ...route(ROUTES.heartbeat), body: { deviceId, notifPermission: granted ? 'GRANTED' : 'DENIED' }, parse: nothing })).data,
  /** Máximo 3 al día (`THROTTLED` después). Son datos de salud: no dejar copia en la caché. */
  /** Cuidador principal, con consentimiento. Mismo tope de 3 al día. */
  exportElder: async (elderId: string): Promise<Record<string, unknown>> =>
    (await api.request({ ...route(ROUTES.exportElder, { elderId }), parse: parseExport, timeoutMs: 30_000 })).data,
  exportMe: async (): Promise<Record<string, unknown>> => (await api.request({ ...route(ROUTES.exportMe), parse: parseExport, timeoutMs: 30_000 })).data,
});
