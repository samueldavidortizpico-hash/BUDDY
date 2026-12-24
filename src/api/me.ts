/** Perfil propio y vínculos. */
import type { ApiClient } from './client';
import { parseAlarm, type ServerAlarm } from './elders';
import { isApiError } from './errors';
import { bool, knownOrNull, list, nullable, object, oneOf, optional, str } from './parse';
import { route, ROUTES } from './routes';
import { parseLocationRequest, type LocationRequest } from './v11';

export type Locale = 'es' | 'en';
/** ADMIN = cuidador principal. `null` = rol que no se reconoce: sin permisos. */
export type LinkRole = 'ADMIN' | 'FAMILY' | 'NURSE';

export interface Profile {
  userId: string;
  role: 'CAREGIVER' | 'ELDER';
  displayName: string;
  locale: Locale;
  timeZone: string;
}
export interface Link {
  otherUserId: string;
  direction: 'CARES_FOR' | 'CARED_BY';
  status: 'PENDING' | 'ACTIVE' | 'REVOKED';
  isPrimary: boolean;
  linkRole: LinkRole | null;
}
export interface Me extends Profile {
  links: Link[];
  /** Si pidió borrar su cuenta: desde cuándo se borra (hasta entonces se puede cancelar). Ausente en servidores viejos. */
  deletionAt?: string | null;
  /** Solo el adulto mayor: el único celular que recibe sus avisos. `null` = ninguno. Ausente = el servidor no lo dijo. */
  activeDevice?: { deviceId: string } | null;
  /** Solo el adulto mayor: hora de su pregunta diaria, para agendar el aviso en su celular. */
  checkinTime?: string | null;
  /** 1.1.0, solo el adulto mayor: para programar su alarma. */
  alarmProfile?: ServerAlarm;
  /** 1.1.0, solo el adulto mayor: le piden su posición. Se toma UNA y se envía. */
  locationRequest?: LocationRequest | null;
}
/** `displayName`: de 1 a 80 caracteres. `timeZone`: nombre IANA. Lo que no se envía no cambia. */
export interface MeInput {
  displayName: string;
  locale?: Locale;
  timeZone?: string;
}
/** `no_profile`: la cuenta existe en Cognito y todavía no en BUDDY. El cuidador sigue con `putMe` o canjeando una invitación. */
export type MeResult = { status: 'ready'; me: Me } | { status: 'no_profile' };

const profileShape = { userId: str, role: oneOf('CAREGIVER', 'ELDER'), displayName: str, locale: oneOf('es', 'en'), timeZone: str };
const parseProfile = object<Profile>(profileShape);
const parseDevice = nullable(object<{ deviceId: string }>({ deviceId: str }));
const parseMe = object<Me>({
  ...profileShape,
  links: list(object<Link>({
    otherUserId: str,
    direction: oneOf('CARES_FOR', 'CARED_BY'),
    status: oneOf('PENDING', 'ACTIVE', 'REVOKED'),
    isPrimary: bool,
    linkRole: knownOrNull('ADMIN', 'FAMILY', 'NURSE'),
  })),
  activeDevice: (v) => (v === undefined ? undefined : parseDevice(v)), // ausente y `null` no son lo mismo
  deletionAt: optional(nullable(str)),
  checkinTime: optional(nullable(str)),
  alarmProfile: optional(parseAlarm),
  locationRequest: optional(nullable(parseLocationRequest)),
});

/** `onWrongRole`: aquí ROLE_NOT_ALLOWED solo puede significar que se entró por el cliente del otro rol. */
export const meApi = (api: ApiClient, onWrongRole: () => Promise<void>) => ({
  async getMe(): Promise<MeResult> {
    try {
      const { data } = await api.request({ ...route(ROUTES.getMe), parse: parseMe });
      return { status: 'ready', me: data };
    } catch (e) {
      if (isApiError(e, 'PROFILE_NOT_FOUND')) return { status: 'no_profile' };
      if (isApiError(e, 'ROLE_NOT_ALLOWED')) await onWrongRole().catch(() => undefined);
      throw e;
    }
  },
  /** Crea el perfil de cuidador o lo actualiza. Se puede repetir. El adulto mayor recibe ROLE_NOT_ALLOWED. */
  putMe: async (input: MeInput): Promise<Profile> => (await api.request({ ...route(ROUTES.putMe), body: input, parse: parseProfile })).data,
});
