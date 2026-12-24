/** Validaciones puras de formularios (correo, contraseña, teléfonos de Colombia, nombres, números). */

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email));
}

export type PasswordStrength = 0 | 1 | 2 | 3 | 4;

/** 0 muy débil … 4 muy fuerte. Mínimo aceptado: 8 caracteres y fuerza ≥ 2. */
export function passwordStrength(pw: string): PasswordStrength {
  if (pw.length < 8) return pw.length >= 4 ? 1 : 0;
  let score = 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 14) score++;
  return Math.min(4, score) as PasswordStrength;
}

export function isAcceptablePassword(pw: string): boolean {
  return pw.length >= 8 && passwordStrength(pw) >= 2;
}

/**
 * Contraseña temporal legible para dictar por teléfono ("Kp7m-r4tw-9xh2"): sin letras o números que se confunden
 * (0/O, 1/l/I) y siempre aceptable (mayúscula, minúscula, número y guiones). Recibe 12 bytes aleatorios.
 */
export function tempPassword(bytes: Uint8Array): string {
  const lower = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = lower + digits;
  const c = Array.from(bytes.slice(0, 12), (b, i) => (i === 0 ? lower.toUpperCase()[b % lower.length] : i === 2 ? digits[b % digits.length] : all[b % all.length]));
  return `${c.slice(0, 4).join('')}-${c.slice(4, 8).join('')}-${c.slice(8, 12).join('')}`;
}

/** Deja solo dígitos y quita el indicativo +57. */
export function digitsOnly(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.length === 12 && d.startsWith('57') ? d.slice(2) : d;
}

/**
 * Teléfono de Colombia: celular de 10 dígitos que empieza por 3, o fijo nacional de 10 dígitos que empieza por 60
 * (marcación desde 2021), o fijo local de 7 dígitos. Las líneas de emergencia (123) también se aceptan.
 */
export function isValidColombianPhone(phone: string): boolean {
  const d = digitsOnly(phone);
  if (d === '123' || d === '112' || d === '155') return true;
  if (d.length === 10) return d.startsWith('3') || d.startsWith('60');
  return d.length === 7;
}

/** Países para el código del teléfono: Colombia y donde más viven los hijos que cuidan a distancia. */
export const COUNTRY_CODES = [
  { code: '57', name: 'Colombia' },
  { code: '1', name: 'Estados Unidos y Canadá' },
  { code: '34', name: 'España' },
  { code: '52', name: 'México' },
  { code: '54', name: 'Argentina' },
  { code: '55', name: 'Brasil' },
  { code: '56', name: 'Chile' },
  { code: '58', name: 'Venezuela' },
  { code: '51', name: 'Perú' },
  { code: '593', name: 'Ecuador' },
  { code: '507', name: 'Panamá' },
  { code: '506', name: 'Costa Rica' },
  { code: '33', name: 'Francia' },
  { code: '49', name: 'Alemania' },
  { code: '39', name: 'Italia' },
  { code: '44', name: 'Reino Unido' },
] as const;

/** Sin "+" es de Colombia. Un "+" de un país que no está en la lista se deja como se escribió (`code` vacío). */
export function splitPhone(phone: string): { code: string; number: string } {
  const p = phone.trim();
  if (!p.startsWith('+')) return { code: '57', number: p };
  const digits = p.replace(/\D/g, '');
  const code = COUNTRY_CODES.find((c) => digits.startsWith(c.code))?.code;
  return code ? { code, number: digits.slice(code.length) } : { code: '', number: p };
}
/** Colombia se guarda sin código, como siempre; los demás, como `+13055550123`. */
export function joinPhone(code: string, number: string): string {
  if (!code || code === '57') return number;
  return `+${code}${number.replace(/\D/g, '')}`;
}
export const isValidPhone = (phone: string): boolean => {
  const { code, number } = splitPhone(phone);
  return code === '57' ? isValidColombianPhone(number) : /^\+[1-9]\d{6,14}$/.test(phone.replace(/[\s()-]/g, ''));
};
/** Como lo pide el servidor (`+573001234567`), o `null` si no es un número al que se pueda llamar desde otro país. */
export function toE164(phone: string): string | null {
  const { code, number } = splitPhone(phone);
  const full = code === '57' ? (digitsOnly(number).length === 10 ? `+57${digitsOnly(number)}` : '') : phone.replace(/[\s()-]/g, '');
  return /^\+[1-9]\d{6,14}$/.test(full) ? full : null;
}

/** "3001234567" → "300 123 4567"; "+13055550123" → "+1 3055550123" */
export function formatPhone(phone: string): string {
  const { code, number } = splitPhone(phone);
  if (code !== '57') return code ? `+${code} ${number}` : phone.trim();
  const d = digitsOnly(phone);
  if (d.length === 10) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  if (d.length === 7) return `${d.slice(0, 3)} ${d.slice(3)}`;
  return phone.trim();
}

export function isValidName(name: string): boolean {
  return name.trim().length >= 2;
}

/** Acepta "70", "70,5", "70.5". Devuelve null si no es un número dentro del rango. */
export function parseDecimal(text: string, min: number, max: number): number | null {
  const v = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(v) && v >= min && v <= max ? v : null;
}

/** Quita tildes y mayúsculas para comparar textos ("Penicilina" ≈ "penicilina"). */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
