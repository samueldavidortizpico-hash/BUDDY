/** Adultos mayores: alta, contraseña temporal y perfil. Nunca guardar ni registrar `temporaryPassword`: se muestra y se olvida. */
import type { ApiClient } from './client';
import type { Locale, MeInput } from './me';
import { bool, knownOrNull, list, nullable, num, object, oneOf, optional, str } from './parse';
import { route, ROUTES } from './routes';

export type Gender = 'FEMALE' | 'MALE' | 'OTHER' | 'UNDISCLOSED';

/** 1.1.0: cómo suena la alarma de cada toma. Los minutos los calcula el servidor: se muestran, no se envían. */
export interface ServerAlarm {
  preset: 'NORMAL' | 'SUAVE' | 'INSISTENTE' | 'CUSTOM' | null;
  rings: { ringMin: number; pauseMin: number }[];
  caregiverNoticeMin: number;
}
export const parseAlarm = object<ServerAlarm>({
  preset: knownOrNull('NORMAL', 'SUAVE', 'INSISTENTE', 'CUSTOM'),
  rings: list(object<ServerAlarm['rings'][number]>({ ringMin: num, pauseMin: num })),
  caregiverNoticeMin: num,
});
/** 1.1.0, solo al cuidador principal. Hacen falta las tres para usar IA. */
export interface AiAccess {
  /** El servidor la tiene abierta para esta cuenta. */
  available: boolean;
  /** Interruptor del cuidador principal. */
  enabled: boolean;
  consent: 'NONE' | 'GRANTED' | 'REVOKED' | null;
}

export interface ElderCreated {
  elderId: string;
  /** El código con el que entra el adulto mayor (`login({ role: 'elder', loginId, … })`). */
  loginId: string;
  /** `null` si el alta ya se había hecho y se perdió la respuesta: pedir otra con `createTemporaryPassword`. Vence en 24 h. */
  temporaryPassword: string | null;
}
export interface Elder {
  elderId: string;
  displayName: string;
  locale: Locale;
  /** Rige sus horarios; nunca la del cuidador. */
  timeZone: string;
  gender: Gender | null;
  birthYear: number | null;
  notes: string | null;
  phone: string | null;
  /** Solo lo recibe el cuidador principal. */
  loginId: string | null;
  /** Hora local de su pregunta diaria. `null` = apagada; ausente = el servidor no la dijo. */
  checkinTime?: string | null;
  /** Desde cuándo se borrará, si su cuidador principal lo pidió. */
  deletionAt?: string | null;
  alarmProfile?: ServerAlarm;
  ai?: AiAccess;
}
/** Solo lo que cambia. `birthYear` 1900–2100, `notes` hasta 500, `phone` como `+573001234567`. El contrato no permite borrar un dato. */
export type ElderPatch = Partial<MeInput & { gender: Gender; birthYear: number; notes: string; phone: string; checkinTime: string | null; alarmProfile: { preset: 'NORMAL' | 'SUAVE' | 'INSISTENTE' }; aiEnabled: boolean }>;

const parseCreated = object<ElderCreated>({ elderId: str, loginId: str, temporaryPassword: nullable(str) });
const parseTemporary = object<{ temporaryPassword: string }>({ temporaryPassword: str });
const parseElder = object<Elder>({
  elderId: str,
  displayName: str,
  locale: oneOf('es', 'en'),
  timeZone: str,
  gender: nullable(oneOf('FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED')),
  birthYear: nullable(num),
  notes: nullable(str),
  phone: nullable(str),
  loginId: nullable(str),
  checkinTime: optional(nullable(str)),
  deletionAt: optional(nullable(str)),
  alarmProfile: optional(parseAlarm),
  ai: optional(object<AiAccess>({ available: bool, enabled: bool, consent: knownOrNull('NONE', 'GRANTED', 'REVOKED') })),
});

export function eldersApi(api: ApiClient, newId: () => string) {
  /**
   * Altas sin confirmar: los mismos datos repiten la misma `Idempotency-Key`, así que reintentar o tocar dos veces no crea
   * a otra persona. ponytail: solo en memoria; si el sistema cierra la app a media alta, `getMe()` dice si ya quedó creada.
   */
  const pending = new Map<string, { key: string; running: Promise<ElderCreated> | null }>();

  return {
    /** Solo cuidadores con perfil. `PLAN_REQUIRED` si el plan no admite más personas. Ante un error, repetir con los mismos datos. */
    createElder(input: MeInput): Promise<ElderCreated> {
      const id = JSON.stringify([input.displayName, input.locale, input.timeZone]);
      const entry = pending.get(id) ?? { key: newId(), running: null };
      pending.set(id, entry);
      entry.running ??= api
        .request({ ...route(ROUTES.createElder), headers: { 'Idempotency-Key': entry.key }, body: input, parse: parseCreated })
        .then(({ data }) => {
          pending.delete(id);
          return data;
        })
        .finally(() => {
          entry.running = null;
        });
      return entry.running;
    },
    /** Cuidador principal. Cierra la sesión del adulto mayor en su celular: avisar antes de usarla. */
    createTemporaryPassword: async (elderId: string): Promise<string> =>
      (await api.request({ ...route(ROUTES.createTemporaryPassword, { elderId }), parse: parseTemporary })).data.temporaryPassword,
    /** `CONSENT_PENDING` mientras el adulto mayor no acepte; `NOT_FOUND` si no hay vínculo. */
    getElder: async (elderId: string): Promise<Elder> => (await api.request({ ...route(ROUTES.getElder, { elderId }), parse: parseElder })).data,
    /** Cuidador principal. */
    updateElder: async (elderId: string, patch: ElderPatch): Promise<Elder> =>
      (await api.request({ ...route(ROUTES.updateElder, { elderId }), body: patch, parse: parseElder })).data,
  };
}
