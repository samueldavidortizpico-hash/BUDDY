/** API de BUDDY para la app. Funciones sueltas; los hooks de lectura están en `@/api/hooks`. */
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';

import { authService } from '@/auth/instance';
import { secureKeys } from '@/auth/secure-store';
import { BACKEND_CONFIG } from '@/config/env';

import { circleApi } from './circle';
import { createApiClient } from './client';
import { consentsApi } from './consents';
import { devicesApi } from './devices';
import { eldersApi } from './elders';
import { ApiError } from './errors';
import { meApi } from './me';
import { getPushToken } from './push-token';

const api = createApiClient({ baseUrl: BACKEND_CONFIG.aws?.apiBaseUrl ?? null, tokens: authService });

export const { getMe, putMe } = meApi(api, () => authService.signOut('wrong_role'));

export const { registerDevice, unregisterDevice } = devicesApi({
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

export const { createElder, createTemporaryPassword, getElder, updateElder } = eldersApi(api, randomUUID);
export const { getConsent, grantConsent, revokeConsent } = consentsApi(api);
export const { createInvite, getInvites, revokeInvite, redeemInvite, getElderLinks, revokeLink, transferPrimary } = circleApi(api);

export { ApiError, isApiError, type ApiErrorCode } from './errors';
export type { ElderLink, Invite, InviteCreated, InviteKind, RedeemInput, Redeemed } from './circle';
export type { Consent, ConsentType } from './consents';
export type { DeviceRegistration, RegisterDeviceOptions } from './devices';
export type { Elder, ElderCreated, ElderPatch, Gender } from './elders';
export type { Link, LinkRole, Locale, Me, MeInput, MeResult, Profile } from './me';
