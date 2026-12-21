/** Círculo de cuidado: invitaciones y vínculos de un adulto mayor. Los permisos de cada rol los decide el servidor. */
import type { ApiClient } from './client';
import type { LinkRole } from './me';
import { bool, knownOrNull, list, nothing, nullable, num, object, oneOf, optional, str } from './parse';
import { route, ROUTES } from './routes';

export type InviteKind = 'FAMILY' | 'NURSE';

export interface InviteCreated {
  inviteId: string;
  /** 8 caracteres. Solo llega aquí: mostrarlo y olvidarlo. Un solo uso, vence a los 30 min. */
  code: string;
  kind: InviteKind;
  expiresAt: string;
}
export interface Invite {
  inviteId: string;
  kind: InviteKind;
  createdAt: string;
  expiresAt: string;
}
export interface RedeemInput {
  /** Valen minúsculas, guiones y espacios. */
  code: string;
  /** Obligatorio si `getMe()` dio `no_profile`: el canje crea el perfil. */
  displayName?: string;
}
export interface Redeemed {
  elderId: string;
  linkRole: InviteKind;
}
export interface ElderLink {
  caregiverId: string;
  displayName: string | null;
  linkRole: LinkRole | null;
  isPrimary: boolean;
  status: 'PENDING' | 'ACTIVE';
  escalationOrder: number;
  /** 1.0.0: pasa del tope del plan del principal. Solo se marca: sigue recibiendo alertas y ayuda. */
  paused?: boolean;
  /** 1.0.0: `false` = no tiene ningún celular registrado y no le llega ninguna alerta. */
  hasDevice?: boolean;
}

const kind = oneOf('FAMILY', 'NURSE');
const parseCreated = object<InviteCreated>({ inviteId: str, code: str, kind, expiresAt: str });
const parseInvites = object<{ invites: Invite[] }>({ invites: list(object<Invite>({ inviteId: str, kind, createdAt: str, expiresAt: str })) });
const parseRedeemed = object<Redeemed>({ elderId: str, linkRole: kind });
const parseLinks = object<{ links: ElderLink[] }>({
  links: list(object<ElderLink>({
    caregiverId: str,
    displayName: nullable(str),
    linkRole: knownOrNull('ADMIN', 'FAMILY', 'NURSE'),
    isPrimary: bool,
    status: oneOf('PENDING', 'ACTIVE'),
    escalationOrder: num,
    paused: optional(bool),
    hasDevice: optional(bool),
  })),
});

export const circleApi = (api: ApiClient) => ({
  /** Cuidador principal. `PLAN_REQUIRED` (familiar: plan FAMILIAR; enfermera: plan SALUD) · `INVITE_LIMIT_REACHED`. */
  createInvite: async (elderId: string, inviteKind: InviteKind): Promise<InviteCreated> =>
    (await api.request({ ...route(ROUTES.createInvite, { elderId }), body: { kind: inviteKind }, parse: parseCreated })).data,
  /** Las vigentes, sin código. */
  getInvites: async (elderId: string): Promise<Invite[]> => (await api.request({ ...route(ROUTES.getInvites, { elderId }), parse: parseInvites })).data.invites,
  revokeInvite: async (elderId: string, inviteId: string): Promise<void> =>
    (await api.request({ ...route(ROUTES.deleteInvite, { elderId, inviteId }), parse: nothing })).data,
  /**
   * Quien recibió el código, desde una cuenta de cuidador. `INVITE_INVALID`: no existe, venció, se usó o se anuló (no dice
   * cuál). `CONFLICT`: ya estaba vinculado. `THROTTLED`: demasiados intentos. Después, los datos dan `CONSENT_PENDING` hasta
   * que el adulto mayor acepte.
   */
  redeemInvite: async (input: RedeemInput): Promise<Redeemed> => (await api.request({ ...route(ROUTES.redeemInvite), body: input, parse: parseRedeemed })).data,
  /** Cuidador principal. */
  getElderLinks: async (elderId: string): Promise<ElderLink[]> =>
    (await api.request({ ...route(ROUTES.getElderLinks, { elderId }), parse: parseLinks })).data.links,
  /** El principal quita a otro, o un familiar o enfermera se quita a sí mismo. `CONFLICT`: el principal no puede quitarse. */
  revokeLink: async (elderId: string, caregiverId: string): Promise<void> =>
    (await api.request({ ...route(ROUTES.deleteElderLink, { elderId, caregiverId }), parse: nothing })).data,
  /** Entrega el papel de cuidador principal a un familiar o enfermera activo. Quien lo entrega queda como familiar. */
  transferPrimary: async (elderId: string, caregiverId: string): Promise<void> =>
    (await api.request({ ...route(ROUTES.putPrimary, { elderId }), body: { caregiverId }, parse: nothing })).data,
});
