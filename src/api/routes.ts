/**
 * Todas las rutas que usa la app, en un solo lugar. `contract.test.ts` comprueba que cada una está en
 * docs/backend/openapi.yaml y que ninguna está marcada como NO DESPLEGADA en docs/backend/api-dev.md.
 */
export const ROUTES = {
  getMe: 'GET /me',
  putMe: 'PUT /me',
  putDevice: 'PUT /devices/{deviceId}',
  deleteDevice: 'DELETE /devices/{deviceId}',
  createElder: 'POST /elders',
  getElder: 'GET /elders/{elderId}',
  updateElder: 'PUT /elders/{elderId}/profile',
  createTemporaryPassword: 'POST /elders/{elderId}/temporary-password',
  getConsent: 'GET /me/consents/{type}',
  putConsent: 'PUT /me/consents/{type}',
  deleteConsent: 'DELETE /me/consents/{type}',
  createInvite: 'POST /elders/{elderId}/invites',
  getInvites: 'GET /elders/{elderId}/invites',
  deleteInvite: 'DELETE /elders/{elderId}/invites/{inviteId}',
  redeemInvite: 'POST /invites/redeem',
  getElderLinks: 'GET /elders/{elderId}/links',
  deleteElderLink: 'DELETE /elders/{elderId}/links/{caregiverId}',
  putPrimary: 'PUT /elders/{elderId}/primary',
  getMedications: 'GET /elders/{elderId}/medications',
  putMedication: 'PUT /elders/{elderId}/medications/{medId}',
  deleteMedication: 'DELETE /elders/{elderId}/medications/{medId}',
  putSchedule: 'PUT /elders/{elderId}/medications/{medId}/schedules/{schedId}',
  deleteSchedule: 'DELETE /elders/{elderId}/medications/{medId}/schedules/{schedId}',
  getOccurrences: 'GET /elders/{elderId}/occurrences',
  putOccurrence: 'PUT /elders/{elderId}/occurrences/{occId}',
} as const;

type Method = 'GET' | 'PUT' | 'POST' | 'DELETE';
type Params<R extends string> = R extends `${string}{${infer P}}${infer Rest}` ? P | Params<Rest> : never;

/** Método y ruta con sus parámetros codificados. Faltar un parámetro es un error de tipos. */
export function route<R extends (typeof ROUTES)[keyof typeof ROUTES]>(template: R, ...args: Params<R> extends never ? [] : [Record<Params<R>, string>]) {
  const [method, path] = template.split(' ') as [Method, string];
  const params: Record<string, string> = args[0] ?? {};
  return { method, path: path.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(params[name])) };
}
