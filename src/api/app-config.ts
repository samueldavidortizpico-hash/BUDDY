/**
 * `GET /app-config` (contrato 1.0.0): público, sin sesión. Versión mínima de la app, catálogo de planes y versión vigente de cada
 * texto de consentimiento. Se lee una vez por apertura; si falla, se vuelve a intentar en la siguiente llamada.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

import { BACKEND_CONFIG } from '@/config/env';

import type { PlanCode } from './account';
import { ApiError } from './errors';
import { bool, nullable, num, object, oneOf, optional, str } from './parse';

export interface PlanInfo {
  plan: PlanCode;
  features: Record<string, boolean>;
  limits: { elders: number; family: number; nurses: number };
  /** 1.1.0: pesos enteros; `annual` es el total del año. Ausente = el servidor todavía no los publica. */
  price?: { currency: string; monthly: number; annual: number };
}
export interface AppConfig {
  apiVersion: string;
  minAppVersion: { ios?: string; android?: string };
  /** De menor a mayor. */
  plans: PlanInfo[];
  /** Por tipo: versión vigente del texto y sha256 del texto exacto (`null` = aún sin fijar). */
  consents: Record<string, { textVersion: string; sha256: string | null }>;
  payments: { enabled: boolean };
  /** 1.1.0: `paidMonths` seguidos del plan mensual dan `freeMonths` sin cobro. */
  loyalty?: { paidMonths: number; freeMonths: number };
}

const record =
  <T>(parse: (v: unknown) => T) =>
  (v: unknown): Record<string, T> => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new ApiError('BAD_RESPONSE');
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, parse(x)]));
  };

const PLANS = ['GRATIS', 'PLUS', 'SALUD', 'FAMILIAR'] as const;
const parsePlan = object<PlanInfo>({ plan: oneOf(...PLANS), features: record(bool), limits: object<PlanInfo['limits']>({ elders: num, family: num, nurses: num }),
  price: optional(object<NonNullable<PlanInfo['price']>>({ currency: str, monthly: num, annual: num })),
});
/** Un plan que esta versión no conoce se descarta, no rompe la lectura (regla 3 del contrato). */
const parsePlans = (v: unknown): PlanInfo[] => {
  if (!Array.isArray(v)) throw new ApiError('BAD_RESPONSE');
  return v.filter((p: { plan?: unknown }) => PLANS.some((k) => k === p?.plan)).map(parsePlan);
};

export const parseAppConfig = object<AppConfig>({
  apiVersion: str,
  minAppVersion: object<AppConfig['minAppVersion']>({ ios: optional(str), android: optional(str) }),
  plans: parsePlans,
  consents: record(object<{ textVersion: string; sha256: string | null }>({ textVersion: str, sha256: nullable(str) })),
  payments: object<AppConfig['payments']>({ enabled: bool }),
  loyalty: optional(object<NonNullable<AppConfig['loyalty']>>({ paidMonths: num, freeMonths: num })),
});

const TIMEOUT_MS = 8_000;
let cached: Promise<AppConfig> | null = null;

/** Falla con `ApiError` (`NOT_CONFIGURED`, `NETWORK`, `TIMEOUT`, `BAD_RESPONSE`…). */
export function getAppConfig(): Promise<AppConfig> {
  cached ??= (async () => {
    const base = BACKEND_CONFIG.aws?.apiBaseUrl;
    if (!base) throw new ApiError('NOT_CONFIGURED');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${base}/app-config`, { headers: { Accept: 'application/json' }, signal: ctrl.signal }).catch(() => {
        throw new ApiError(ctrl.signal.aborted ? 'TIMEOUT' : 'NETWORK');
      });
      if (!res.ok) throw new ApiError(res.status >= 500 ? 'INTERNAL' : 'UNKNOWN', res.status);
      return parseAppConfig(await res.json().catch(() => null));
    } finally {
      clearTimeout(timer);
    }
  })().catch((e: unknown) => {
    cached = null;
    throw e;
  });
  return cached;
}

/** ¿El servidor ya habla el contrato 1.1.0? `null`: no se pudo saber (sin red). */
export async function server11(): Promise<boolean | null> {
  try {
    const [major, minor] = (await getAppConfig()).apiVersion.split('.').map(Number);
    return major > 1 || (major === 1 && minor >= 1);
  } catch {
    return null;
  }
}

/** sha256 en hexadecimal del texto exacto que se mostró (contrato 1.0.0, `textHash` del consentimiento). */
export const textHash = (text: string): string => bytesToHex(sha256(utf8ToBytes(text)));

/** Versión vigente y hash del texto que la app muestra, para aceptar un consentimiento. Falla si no se pudo leer la configuración. */
export async function consentProof(type: string, text: string): Promise<{ textVersion: string; textHash: string }> {
  const c = (await getAppConfig()).consents[type];
  if (!c) throw new ApiError('BAD_RESPONSE');
  return { textVersion: c.textVersion, textHash: textHash(text) };
}
