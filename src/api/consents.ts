/** Consentimiento del adulto mayor. Solo él, desde su cuenta: un cuidador recibe `ROLE_NOT_ALLOWED` y no puede darlo por él. */
import type { ApiClient } from './client';
import { bool, nothing, nullable, object, oneOf, optional, str } from './parse';
import { route, ROUTES } from './routes';

/** `TRUSTED_CONTACT`: que avisen a SU contacto de confianza (0.21.0). 1.1.0: `LOCATION`, su última posición; `AI`, inteligencia artificial. */
export type ConsentType = 'CARE_DATA' | 'TRUSTED_CONTACT' | 'LOCATION' | 'AI';

export interface Consent {
  type: ConsentType;
  /** `NONE`: todavía no ha respondido. */
  status: 'NONE' | 'GRANTED' | 'REVOKED';
  textVersion: string | null;
  grantedAt: string | null;
  revokedAt: string | null;
  /** 1.0.0: el texto cambió desde que aceptó. Se le vuelve a pedir; mientras tanto el anterior sigue valiendo. */
  needsRenewal?: boolean;
  currentTextVersion?: string;
}

export interface GrantInput {
  /** La versión vigente (`GET /app-config`) del texto que leyó en pantalla. */
  textVersion: string;
  /** sha256 en hexadecimal del texto exacto que vio. */
  textHash?: string;
  /** Solo con `TRUSTED_CONTACT`: el contacto que vio al aceptar. Si ya es otro, `VERSION_CONFLICT`. */
  contactId?: string;
}

const parseConsent = object<Consent>({
  type: oneOf('CARE_DATA', 'TRUSTED_CONTACT', 'LOCATION', 'AI'),
  status: oneOf('NONE', 'GRANTED', 'REVOKED'),
  textVersion: nullable(str),
  grantedAt: nullable(str),
  revokedAt: nullable(str),
  needsRenewal: optional(bool),
  currentTextVersion: optional(str),
});

export const consentsApi = (api: ApiClient) => ({
  getConsent: async (type: ConsentType): Promise<Consent> => (await api.request({ ...route(ROUTES.getConsent, { type }), parse: parseConsent })).data,
  grantConsent: async (type: ConsentType, input: GrantInput): Promise<Consent> =>
    (await api.request({ ...route(ROUTES.putConsent, { type }), body: input, parse: parseConsent })).data,
  /** Sus familiares y su enfermera dejan de ver sus datos (o deja de avisarse al contacto de confianza). */
  revokeConsent: async (type: ConsentType): Promise<void> => (await api.request({ ...route(ROUTES.deleteConsent, { type }), parse: nothing })).data,
});
