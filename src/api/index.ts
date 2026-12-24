/** API de BUDDY para la app. Funciones sueltas; los hooks de lectura están en `@/api/hooks`. */
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';

import { authService } from '@/auth/instance';
import { secureKeys } from '@/auth/secure-store';
import { BACKEND_CONFIG } from '@/config/env';

import { accountApi } from './account';
import { alertsApi } from './alerts';
import { carePlanApi } from './care-plan';
import { circleApi } from './circle';
import { createApiClient, type ApiClient, type ApiRequest } from './client';
import { consentsApi } from './consents';
import { devicesApi } from './devices';
import { eldersApi } from './elders';
import { ApiError } from './errors';
import { meApi } from './me';
import { medicationsApi } from './medications';
import { getPushToken } from './push-token';
import { v11Api } from './v11';

const http = createApiClient({ baseUrl: BACKEND_CONFIG.aws?.apiBaseUrl ?? null, tokens: authService });

const writeListeners = new Set<() => void>();
/** Avisa después de cada escritura, también si falló: sin respuesta, pudo llegar igual. La usan los avisos locales. */
export function onWrite(listener: () => void): () => void {
  writeListeners.add(listener);
  return () => void writeListeners.delete(listener);
}
const api: ApiClient = {
  async request<T>(req: ApiRequest<T>) {
    try {
      return await http.request(req);
    } finally {
      // Registrar o quitar este celular no cambia las tomas.
      if (req.method !== 'GET' && !req.path.startsWith('/devices/')) writeListeners.forEach((l) => l());
    }
  },
};

export const { getMe, putMe } = meApi(api, () => authService.signOut('wrong_role'));

const devices = devicesApi({
  api,
  keys: secureKeys,
  session: async () => {
    await authService.ready();
    const s = authService.getState();
    if (s.status !== 'signedIn') throw new ApiError(s.status === 'unavailable' ? 'STORAGE' : 'UNAUTHORIZED');
    return s;
  },
  platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : null,
  appVersion: Constants.expoConfig?.version,
  newId: randomUUID,
  getPushToken,
});
export const { deviceId, registerDevice, unregisterDevice } = devices;

export const { createElder, createTemporaryPassword, getElder, updateElder } = eldersApi(api, randomUUID);
export const { getConsent, grantConsent, revokeConsent } = consentsApi(api);
export const { createInvite, getInvites, revokeInvite, redeemInvite, getElderLinks, revokeLink, transferPrimary } = circleApi(api);
export const { getMedications, saveMedication, deleteMedication, saveSchedule, deleteSchedule, getOccurrences, answerOccurrence } = medicationsApi(api, () =>
  devices.deviceId().catch(() => undefined),
);

export const { saveStock, getAppointments, saveAppointment, deleteAppointment, getSummary } = carePlanApi(api);
export const { requestHelp, saveCheckin, getCheckins, getAlerts, markAlert, getTrustedContact, saveTrustedContact, deleteTrustedContact } = alertsApi(api);
export const { askPhotoUpload, getPhotoUrl, deletePhoto, requestLocation, getLocation, sendMyLocation, checkInteractions, markInteractionCheck } = v11Api(api);
export { consentProof, getAppConfig, server11, textHash, type AppConfig, type PlanInfo } from './app-config';

export const { getEntitlements, deleteMe, cancelMeDeletion, deleteElder, cancelElderDeletion, exportElder, exportMe, heartbeat } = accountApi(api);

export { ApiError, isApiError, type ApiErrorCode } from './errors';
export type { Entitlements, PlanCode } from './account';
export type { ElderLink, Invite, InviteCreated, InviteKind, RedeemInput, Redeemed } from './circle';
export type { Consent, ConsentType, GrantInput } from './consents';
export type { AlertKind, HelpResult, ServerAlert, TrustedContact, TrustedContactInput } from './alerts';
export { ALERT_KINDS } from './alerts';
export type { Appointment as ServerAppointment, AppointmentInput, Appointments, Checkin, CheckinAnswers, DaySummary, Stock, StockInput } from './care-plan';
export { MAX_PHOTO_BYTES } from './v11';
export type { InteractionCheck, InteractionFinding, LocationNotice, LocationRequest, ServerPosition } from './v11';
export type { DeviceRegistration, RegisterDeviceOptions } from './devices';
export type { AiAccess, Elder, ElderCreated, ElderPatch, Gender, ServerAlarm } from './elders';
export type { Link, LinkRole, Locale, Me, MeInput, MeResult, Profile } from './me';
export { FUTURE_DAY_MESSAGE } from './medications';
export type {
  AnswerInput,
  DoseUnit,
  Medication,
  MedicationForm,
  MedicationInput,
  Medications,
  Occurrence,
  Occurrences,
  Schedule,
  ScheduleInput,
  ScheduleSaved,
} from './medications';
