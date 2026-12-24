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
  // Contrato 0.10.0 a 1.0.0
  health: 'GET /health',
  appConfig: 'GET /app-config',
  deleteMe: 'DELETE /me',
  cancelMeDeletion: 'DELETE /me/deletion',
  getEntitlements: 'GET /me/entitlements',
  exportMe: 'GET /me/export',
  help: 'POST /me/help',
  putCheckin: 'PUT /me/checkins/{date}',
  heartbeat: 'PUT /me/heartbeat',
  deleteElder: 'DELETE /elders/{elderId}',
  cancelElderDeletion: 'DELETE /elders/{elderId}/deletion',
  exportElder: 'GET /elders/{elderId}/export',
  getTrustedContact: 'GET /elders/{elderId}/trusted-contact',
  putTrustedContact: 'PUT /elders/{elderId}/trusted-contact',
  deleteTrustedContact: 'DELETE /elders/{elderId}/trusted-contact',
  putStock: 'PUT /elders/{elderId}/medications/{medId}/stock',
  getAppointments: 'GET /elders/{elderId}/appointments',
  putAppointment: 'PUT /elders/{elderId}/appointments/{apptId}',
  deleteAppointment: 'DELETE /elders/{elderId}/appointments/{apptId}',
  getSummary: 'GET /elders/{elderId}/summary',
  getCheckins: 'GET /elders/{elderId}/checkins',
  getAlerts: 'GET /elders/{elderId}/alerts',
  putAlert: 'PUT /elders/{elderId}/alerts/{alertId}',
  // Contrato 1.1.0 (`v11.ts`): solo si `GET /app-config` dice apiVersion >= 1.1.0
  postPhoto: 'POST /elders/{elderId}/medications/{medId}/photo',
  getPhoto: 'GET /elders/{elderId}/medications/{medId}/photo',
  deletePhoto: 'DELETE /elders/{elderId}/medications/{medId}/photo',
  requestLocation: 'POST /elders/{elderId}/location/request',
  getLocation: 'GET /elders/{elderId}/location',
  putMyLocation: 'PUT /me/location',
  postInteractionCheck: 'POST /elders/{elderId}/interactions/checks',
  putInteractionCheck: 'PUT /elders/{elderId}/interactions/checks/{checkId}',
} as const;

type Method = 'GET' | 'PUT' | 'POST' | 'DELETE';
type Params<R extends string> = R extends `${string}{${infer P}}${infer Rest}` ? P | Params<Rest> : never;

/** Método y ruta con sus parámetros codificados. Faltar un parámetro es un error de tipos. */
export function route<R extends (typeof ROUTES)[keyof typeof ROUTES]>(template: R, ...args: Params<R> extends never ? [] : [Record<Params<R>, string>]) {
  const [method, path] = template.split(' ') as [Method, string];
  const params: Record<string, string> = args[0] ?? {};
  return { method, path: path.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(params[name])) };
}
