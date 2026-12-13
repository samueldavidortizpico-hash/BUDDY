/** Consentimiento del adulto mayor. Solo él, desde su cuenta: un cuidador recibe `ROLE_NOT_ALLOWED` y no puede darlo por él. */
import type { ApiClient } from './client';
import { nothing, nullable, object, oneOf, str } from './parse';
import { route, ROUTES } from './routes';

export type ConsentType = 'CARE_DATA';

export interface Consent {
  type: ConsentType;
  /** `NONE`: todavía no ha respondido. */
  status: 'NONE' | 'GRANTED' | 'REVOKED';
  textVersion: string | null;
  grantedAt: string | null;
  revokedAt: string | null;
}

const parseConsent = object<Consent>({
  type: oneOf('CARE_DATA'),
  status: oneOf('NONE', 'GRANTED', 'REVOKED'),
  textVersion: nullable(str),
  grantedAt: nullable(str),
  revokedAt: nullable(str),
});

export const consentsApi = (api: ApiClient) => ({
  getConsent: async (type: ConsentType): Promise<Consent> => (await api.request({ ...route(ROUTES.getConsent, { type }), parse: parseConsent })).data,
  /** `textVersion`: la versión exacta del texto que leyó en pantalla (letras, números, `.`, `-` o `_`; hasta 32). */
  grantConsent: async (type: ConsentType, textVersion: string): Promise<Consent> =>
    (await api.request({ ...route(ROUTES.putConsent, { type }), body: { textVersion }, parse: parseConsent })).data,
  /** Sus familiares y su enfermera dejan de ver sus datos. */
  revokeConsent: async (type: ConsentType): Promise<void> => (await api.request({ ...route(ROUTES.deleteConsent, { type }), parse: nothing })).data,
});
