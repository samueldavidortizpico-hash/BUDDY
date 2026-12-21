/**
 * Configuración del servidor por entorno (dev y prod). Solo identificadores PÚBLICOS: la URL del API, la región y los ids
 * del pool de usuarios y del cliente de Cognito (cliente público, sin secreto). Las variables `EXPO_PUBLIC_*` se
 * incrustan en el bundle: aquí nunca va un secreto (buddy-medical-safety).
 *
 * - `EXPO_PUBLIC_BACKEND` = `local` (por defecto) | `aws`.
 * - `EXPO_PUBLIC_STAGE` = `dev` | `prod`, y los mismos nombres que `buddy-backend/config/app/{dev,prod}.env`: `.env.development`
 *   (dev, en el repo) y las variables de EAS para preview y producción (prod). `EXPO_PUBLIC_API_BASE_URL` es el nombre viejo de
 *   `EXPO_PUBLIC_API_URL` y se sigue leyendo.
 * - Con `aws` y la configuración incompleta o inválida, la app NO se cae: `aws` queda en `null` y `problems` dice qué
 *   falta, para que el selector de servidor responda "no configurado" en lugar de fallar en silencio.
 *
 * Expo solo reemplaza las variables escritas como `process.env.EXPO_PUBLIC_NOMBRE` (acceso estático): por eso se leen
 * una por una abajo y la validación es una función pura que se prueba aparte.
 */
export type BackendKind = 'local' | 'aws';
export type Stage = 'dev' | 'prod';

export interface AwsConfig {
  region: string;
  /** Sin barra final: `https://api.ejemplo.com/v1`. */
  apiBaseUrl: string;
  userPoolId: string;
  /** Un cliente por rol. Con el equivocado, la API responde 403 ROLE_NOT_ALLOWED en todas las rutas. */
  clientIds: { caregiver: string; elder: string };
}

export interface BackendConfig {
  backend: BackendKind;
  /** Ambiente del servidor; `null` si no se dijo (modo local). */
  stage: Stage | null;
  /** Solo con `backend: 'aws'` y todo válido. */
  aws: AwsConfig | null;
  /** Qué falta o es inválido (sin valores: solo el nombre de la variable). */
  problems: string[];
}

export interface RawEnv {
  backend?: string;
  stage?: string;
  apiBaseUrl?: string;
  region?: string;
  userPoolId?: string;
  caregiverClientId?: string;
  elderClientId?: string;
}

const REGION = /^[a-z]{2}(-gov)?-[a-z]+-\d+$/;
const HTTPS_URL = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[^\s?#]*)?$/;
const POOL_ID = /^([a-z]{2}(-gov)?-[a-z]+-\d+)_[A-Za-z0-9]+$/;
const CLIENT_ID = /^[A-Za-z0-9]{1,128}$/;

/** Lee y valida la configuración. Pura: no toca `process.env`. */
export function parseBackendConfig(raw: RawEnv): BackendConfig {
  const value = raw.backend?.trim() ?? '';
  const stageRaw = raw.stage?.trim() ?? '';
  const stage: Stage | null = stageRaw === 'dev' || stageRaw === 'prod' ? stageRaw : null;
  if (value === '' || value === 'local') return { backend: 'local', stage, aws: null, problems: [] };
  if (value !== 'aws') return { backend: 'local', stage, aws: null, problems: ['EXPO_PUBLIC_BACKEND'] };

  const region = raw.region?.trim() ?? '';
  const apiBaseUrl = (raw.apiBaseUrl?.trim() ?? '').replace(/\/+$/, '');
  const userPoolId = raw.userPoolId?.trim() ?? '';
  const caregiver = raw.caregiverClientId?.trim() ?? '';
  const elder = raw.elderClientId?.trim() ?? '';

  const problems: string[] = [];
  if (!REGION.test(region)) problems.push('EXPO_PUBLIC_AWS_REGION');
  if (stageRaw !== '' && !stage) problems.push('EXPO_PUBLIC_STAGE');
  if (!HTTPS_URL.test(apiBaseUrl)) problems.push('EXPO_PUBLIC_API_URL');
  // El id del pool lleva su región delante ("us-east-2_AbC123"): si no coincide, el emisor de los tokens tampoco.
  if (POOL_ID.exec(userPoolId)?.[1] !== region) problems.push('EXPO_PUBLIC_COGNITO_USER_POOL_ID');
  if (!CLIENT_ID.test(caregiver)) problems.push('EXPO_PUBLIC_COGNITO_CAREGIVER_CLIENT_ID');
  if (!CLIENT_ID.test(elder) || elder === caregiver) problems.push('EXPO_PUBLIC_COGNITO_ELDER_CLIENT_ID');

  return problems.length
    ? { backend: 'aws', stage, aws: null, problems }
    : { backend: 'aws', stage, aws: { region, apiBaseUrl, userPoolId, clientIds: { caregiver, elder } }, problems };
}

export const BACKEND_CONFIG: BackendConfig = parseBackendConfig({
  backend: process.env.EXPO_PUBLIC_BACKEND,
  stage: process.env.EXPO_PUBLIC_STAGE,
  apiBaseUrl: process.env.EXPO_PUBLIC_API_URL ?? process.env.EXPO_PUBLIC_API_BASE_URL,
  region: process.env.EXPO_PUBLIC_AWS_REGION,
  userPoolId: process.env.EXPO_PUBLIC_COGNITO_USER_POOL_ID,
  caregiverClientId: process.env.EXPO_PUBLIC_COGNITO_CAREGIVER_CLIENT_ID,
  elderClientId: process.env.EXPO_PUBLIC_COGNITO_ELDER_CLIENT_ID,
});

/**
 * Política de privacidad publicada (https). Vacía hasta tenerla: Ajustes muestra la versión dentro de la app y
 * `docs/PUBLICACION.md` la marca como pendiente para las tiendas.
 */
export const PRIVACY_URL: string | null = HTTPS_URL.test(process.env.EXPO_PUBLIC_PRIVACY_URL ?? '') ? (process.env.EXPO_PUBLIC_PRIVACY_URL as string) : null;
