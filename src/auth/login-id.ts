/**
 * Usuario del adulto mayor. Él escribe su código de 10 caracteres (base32 de Crockford, en minúsculas en el servidor) y la
 * app arma el usuario de Cognito. Nunca se le muestra el dominio.
 */
import { AuthFlowError } from './errors';

const DOMAIN = 'elder.buddy.invalid';
const LOGIN_ID = /^[0-9a-hjkmnp-tv-z]{10}$/;

/** Acepta mayúsculas, espacios y guiones. Crockford lee la O como 0, y la I y la L como 1: esas letras no existen en un código. */
export const normalizeLoginId = (raw: string): string => raw.toLowerCase().replace(/[\s-]/g, '').replace(/o/g, '0').replace(/[il]/g, '1');

export function elderUsername(raw: string): string {
  const id = normalizeLoginId(raw);
  if (!LOGIN_ID.test(id)) throw new AuthFlowError('invalid_login_id');
  return `${id}@${DOMAIN}`;
}
