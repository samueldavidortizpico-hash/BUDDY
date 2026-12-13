/**
 * Este celular ante el servidor, para los avisos.
 *
 * Un adulto mayor tiene UN solo celular activo: registrar otro borra el anterior (D7 del backend). El celular desplazado no
 * recibe ninguna señal y el contrato no tiene cómo preguntarlo. Por eso, en la cuenta del adulto mayor, cada celular se
 * registra una vez por inicio de sesión: si el viejo volviera a registrarse al abrir la app, le quitaría los avisos al
 * nuevo sin que nadie lo supiera. Para recuperarlos a propósito: `registerDevice({ takeOver: true })`.
 */
import type { SignedIn } from '@/auth/service';
import type { SecureKeys } from '@/auth/secure-store';

import type { ApiClient } from './client';
import { isApiError } from './errors';
import { nothing } from './parse';
import { route, ROUTES } from './routes';

export interface RegisterDeviceOptions {
  /** Si ya se tiene. Sin él, se le pide al sistema (solo si el permiso de avisos ya está dado). */
  expoPushToken?: string;
  /** Adulto mayor: quitarle los avisos al otro celular a propósito. */
  takeOver?: boolean;
}
/** `already_registered`: este celular ya se registró en esta sesión del adulto mayor. NO garantiza que siga siendo el activo. */
export type DeviceRegistration = 'registered' | 'already_registered' | 'no_permission';

export interface DeviceDeps {
  api: ApiClient;
  keys: SecureKeys;
  /** Espera a que se lea la sesión guardada; falla si no hay. Sin esto, un celular desplazado se registraría al abrir la app. */
  session: () => Promise<SignedIn>;
  platform: 'ios' | 'android' | null;
  appVersion: string | undefined;
  newId: () => string;
  /** `null` = sin permiso de avisos. */
  getPushToken: () => Promise<string | null>;
}

const ID_KEY = 'buddy.device.id';
const MARK_KEY = 'buddy.device.registered';
/** Cerrar sesión no puede quedarse esperando a una red mala. */
const UNREGISTER_TIMEOUT_MS = 8_000;

export function devicesApi({ api, keys, session, platform, appVersion, newId, getPushToken }: DeviceDeps) {
  let id: Promise<string> | null = null;
  /** Un UUID por instalación. Una sola lectura: dos llamadas a la vez no crean dos celulares. */
  function deviceId(): Promise<string> {
    id ??= (async () => {
      const saved = await keys.getItem(ID_KEY);
      if (saved) return saved;
      const fresh = newId();
      await keys.setItem(ID_KEY, fresh);
      return fresh;
    })().catch((e) => {
      id = null;
      throw e;
    });
    return id;
  }

  return {
    deviceId,
    /** Se puede llamar cada vez que se abre la app: si el token cambió, lo actualiza. */
    async registerDevice(options: RegisterDeviceOptions = {}): Promise<DeviceRegistration> {
      const token = options.expoPushToken ?? (platform ? await getPushToken() : null);
      if (!token || !platform) return 'no_permission';
      const s = await session();
      const mark = JSON.stringify([s.userId, s.startedAt, token]);
      if (s.role === 'elder' && !options.takeOver && (await keys.getItem(MARK_KEY)) === mark) return 'already_registered';
      const body = { expoPushToken: token, platform, ...(appVersion ? { appVersion } : {}) };
      await api.request({ ...route(ROUTES.putDevice, { deviceId: await deviceId() }), body, parse: nothing });
      await keys.setItem(MARK_KEY, mark);
      return 'registered';
    },
    /** Este celular deja de recibir avisos de la cuenta abierta. Se puede repetir. */
    async unregisterDevice(): Promise<void> {
      try {
        await api.request({ ...route(ROUTES.deleteDevice, { deviceId: await deviceId() }), parse: nothing, timeoutMs: UNREGISTER_TIMEOUT_MS });
      } catch (e) {
        if (!isApiError(e, 'PROFILE_NOT_FOUND')) throw e; // sin perfil no hay celulares registrados
      }
      await keys.removeItem(MARK_KEY);
    },
  };
}
