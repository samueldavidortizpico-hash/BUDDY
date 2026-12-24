/**
 * Lo que añade el contrato 1.1.0: foto del medicamento, última posición a petición y revisión de interacciones. Mientras
 * `GET /app-config` diga una `apiVersion` menor, estas rutas responden 404: las pantallas preguntan antes con `server11`.
 */
import type { ApiClient } from './client';
import { ApiError } from './errors';
import { knownOrNull, list, nothing, nullable, num, object, oneOf, str } from './parse';
import { route, ROUTES } from './routes';

// ── Foto ─────────────────────────────────────────────────────

export const MAX_PHOTO_BYTES = 1_048_576;
export interface PhotoUpload {
  uploadUrl: string;
  /** Se envían exactamente estas en el `PUT`, sin `Authorization`. */
  headers: Record<string, string>;
  expiresAt: string;
}
const parseHeaders = (v: unknown): Record<string, string> => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new ApiError('BAD_RESPONSE');
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, str(x)]));
};
const parseUpload = object<PhotoUpload>({ uploadUrl: str, headers: parseHeaders, expiresAt: str });

// ── Posición ─────────────────────────────────────────────────

export interface LocationRequest {
  requestedAt: string;
  /** 15 minutos después. */
  expiresAt: string;
}
export interface ServerPosition {
  lat: number;
  lng: number;
  accuracyM: number;
  at: string;
  /** Minutos desde que el celular la tomó. Se muestra siempre. */
  ageMin: number;
}
export const parseLocationRequest = object<LocationRequest>({ requestedAt: str, expiresAt: str });
/** `SENT` = enviado, nunca "recibido". Con los otros dos se ofrece llamar. */
export type LocationNotice = 'SENT' | 'NO_DEVICES' | 'PENDING';

// ── Interacciones ────────────────────────────────────────────

export interface InteractionFinding {
  findingId: string;
  /** `null`: un tipo que esta versión no conoce; se muestra igual, con su cita. */
  kind: 'INTERACTION' | 'SAME_INGREDIENT' | null;
  medicines: { medId: string | null; name: string }[];
  /** Sección de la etiqueta donde está escrito, no una opinión de BUDDY. `null` o `NOT_STATED` = "no indicada por la fuente". */
  severity: 'BOXED_WARNING' | 'CONTRAINDICATED' | 'WARNING' | 'NOT_STATED' | null;
  /** Texto literal de la fuente. */
  quote: string;
  /** Hecho con IA. `null` = solo la cita. */
  summary: { text: string } | null;
  source: { name: string; id: string; version: string | null; date: string | null; url: string | null; consultedAt: string | null };
}
export interface InteractionCheck {
  checkId: string;
  /** `COMPLETE`: hubo etiqueta para todos. No significa "seguro". */
  status: 'COMPLETE' | 'PARTIAL' | 'UNAVAILABLE';
  checkedAt: string;
  /** Va siempre en pantalla. */
  notice: string;
  checked: { medId: string | null; name: string; coverage: 'LABEL' | 'NO_LABEL' | 'UNKNOWN' | 'FAILED' | null }[];
  findings: InteractionFinding[];
}
/** Un hallazgo sin fuente identificada no se muestra (buddy-medical-safety): la lectura entera falla con `BAD_RESPONSE`. */
export const parseCheck = object<InteractionCheck>({
  checkId: str,
  status: oneOf('COMPLETE', 'PARTIAL', 'UNAVAILABLE'),
  checkedAt: str,
  notice: str,
  checked: list(object<InteractionCheck['checked'][number]>({ medId: nullable(str), name: str, coverage: knownOrNull('LABEL', 'NO_LABEL', 'UNKNOWN', 'FAILED') })),
  findings: list(
    object<InteractionFinding>({
      findingId: str,
      kind: knownOrNull('INTERACTION', 'SAME_INGREDIENT'),
      medicines: list(object<InteractionFinding['medicines'][number]>({ medId: nullable(str), name: str })),
      severity: knownOrNull('BOXED_WARNING', 'CONTRAINDICATED', 'WARNING', 'NOT_STATED'),
      quote: str,
      summary: nullable(object<{ text: string }>({ text: str })),
      source: object<InteractionFinding['source']>({ name: str, id: str, version: nullable(str), date: nullable(str), url: nullable(str), consultedAt: nullable(str) }),
    }),
  ),
});

const parseAsked = object<LocationRequest & { notice: LocationNotice }>({ requestedAt: str, expiresAt: str, notice: oneOf('SENT', 'NO_DEVICES', 'PENDING') });
const parseLocation = object<{ location: ServerPosition | null; pendingRequest: LocationRequest | null }>({
  location: nullable(object<ServerPosition>({ lat: num, lng: num, accuracyM: num, at: str, ageMin: num })),
  pendingRequest: nullable(parseLocationRequest),
});

export const v11Api = (api: ApiClient) => ({
  /** Cuidador principal. Luego `PUT uploadUrl` con esas cabeceras y el archivo tal cual. */
  askPhotoUpload: async (elderId: string, medId: string, sizeBytes: number): Promise<PhotoUpload> =>
    (await api.request({ ...route(ROUTES.postPhoto, { elderId, medId }), body: { contentType: 'image/jpeg', sizeBytes }, parse: parseUpload })).data,
  /** Vence en 5 minutos: no se guarda. `NOT_FOUND` si no hay foto. */
  getPhotoUrl: async (elderId: string, medId: string): Promise<string> =>
    (await api.request({ ...route(ROUTES.getPhoto, { elderId, medId }), parse: object<{ url: string }>({ url: str }) })).data.url,
  deletePhoto: async (elderId: string, medId: string): Promise<void> =>
    (await api.request({ ...route(ROUTES.deletePhoto, { elderId, medId }), parse: nothing })).data,

  /** Cuidador principal, con plan Plus y consentimiento `LOCATION`. Repetirla mientras sigue abierta no crea otra. */
  requestLocation: async (elderId: string) => (await api.request({ ...route(ROUTES.requestLocation, { elderId }), parse: parseAsked })).data,
  getLocation: async (elderId: string) => (await api.request({ ...route(ROUTES.getLocation, { elderId }), parse: parseLocation })).data,
  /** Adulto mayor. Sin una petición abierta, `LOCATION_NOT_REQUESTED`: descartar la posición y no repetir. */
  sendMyLocation: async (fix: { lat: number; lng: number; accuracyM: number; at: string }): Promise<void> =>
    (await api.request({ ...route(ROUTES.putMyLocation), body: fix, parse: nothing })).data,

  /** Cuidador principal, plan Salud. `AI_UNAVAILABLE` nunca se muestra como "sin interacciones". */
  checkInteractions: async (elderId: string): Promise<InteractionCheck> =>
    (await api.request({ ...route(ROUTES.postInteractionCheck, { elderId }), body: {}, parse: parseCheck, timeoutMs: 30_000 })).data,
  markInteractionCheck: async (elderId: string, checkId: string, action: 'SEEN' | 'WILL_CONSULT'): Promise<void> =>
    (await api.request({ ...route(ROUTES.putInteractionCheck, { elderId, checkId }), body: { action }, parse: nothing })).data,
});
