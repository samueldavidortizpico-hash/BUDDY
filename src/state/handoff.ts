/**
 * Entrega del teléfono al adulto mayor: la app muestra solo su pantalla hasta que el familiar escribe su PIN.
 * PIN de 4 dígitos con sal + scrypt (como las contraseñas; auditoría 2026-12-11, S4); 5 intentos y bloqueo creciente
 * (30 s, 60 s, …, máx. 15 min). Los PIN antiguos (SHA-256 iterado) se migran a scrypt al escribirse bien.
 */
import { db } from '@/infrastructure/local/db';
import type { AccountSettings } from '@/domain/types';
import { hashPassword, hashSecret, newSalt, same } from '@/infrastructure/local/auth';

import { FEATURES } from '@/config/features';

import { currentRole, currentUserId } from './session';

const MAX = 5;
/** Solo para verificar PIN antiguos (antes de scrypt). */
const PIN_ITERATIONS = 300;
const GUARD_KEY = 'pin.guard';
let unlocking = false;

export type PinResult = { result: 'ok' } | { result: 'wrong'; left: number } | { result: 'locked'; seconds: number };

/** Espera creciente tras 5 intentos fallidos: 30 s, 60 s, … hasta 15 min. */
function lockSeconds(failed: number) {
  return Math.min(900, 30 * 2 ** (failed - MAX));
}

function account() {
  return db.list('accounts', currentUserId())[0];
}

const pinHashOf = (pin: string, salt: string, kdf: AccountSettings['pinKdf']) => (kdf === 'scrypt' ? hashPassword(pin, salt) : hashSecret(pin, salt, PIN_ITERATIONS));

/** PIN correcto de una cuenta antigua: se vuelve a guardar con scrypt y sal nueva (si la cuenta no cambió mientras). */
async function upgradePin(acc: AccountSettings, pin: string) {
  if (acc.pinKdf === 'scrypt') return;
  const salt = await newSalt();
  const pinHash = await hashPassword(pin, salt);
  const now = account();
  if (now?.id === acc.id && now.pinHash === acc.pinHash) db.update('accounts', acc.id, { pinSalt: salt, pinHash, pinKdf: 'scrypt' });
}

export const handoffActions = {
  hasPin: () => {
    const acc = account();
    return !!acc?.pinHash && !!acc.pinSalt;
  },
  async setPin(pin: string) {
    const acc = account();
    // El PIN es del administrador: una cuenta vinculada no lo cambia aunque llegue aquí.
    if (!acc || currentRole() !== 'caregiver' || !/^\d{4}$/.test(pin)) return false;
    const salt = await newSalt();
    const pinHash = await hashPassword(pin, salt);
    if (currentUserId() !== acc.ownerUserId || account()?.id !== acc.id) return false;
    db.update('accounts', acc.id, { pinSalt: salt, pinHash, pinKdf: 'scrypt' });
    return true;
  },
  start(elderId: string) {
    const userId = currentUserId();
    const elder = db.get('elders', elderId);
    const acc = account();
    if (currentRole() !== 'caregiver' || !elder || elder.deletedAt || elder.ownerUserId !== userId || !acc?.pinHash || !acc.pinSalt) {
      throw new Error('No se puede entregar el teléfono sin paciente y PIN válidos.');
    }
    db.setHandoff({ userId, elderId, failedPins: 0, lockedUntil: null, mode: 'locked' });
  },
  /** "Probar como [nombre]": la pantalla real del adulto mayor con banner "Modo prueba"; se sale sin PIN. */
  startTest(elderId: string) {
    const userId = currentUserId();
    const elder = db.get('elders', elderId);
    // Sale sin PIN y deja actuar como el adulto mayor: solo existe con las herramientas de desarrollo.
    if (!FEATURES.devTools || currentRole() !== 'caregiver' || !elder || elder.deletedAt || elder.ownerUserId !== userId) throw new Error('No se puede probar sin una persona válida.');
    db.setHandoff({ userId, elderId, failedPins: 0, lockedUntil: null, mode: 'test' });
  },
  /** Sale del modo prueba. No sirve para una entrega real (esa exige el PIN). */
  exitTest(): boolean {
    const h = db.draftHandoff();
    if (!h || h.mode !== 'test') return false;
    db.setHandoff(null);
    return true;
  },
  /** Devuelve 'ok', 'wrong' (con intentos restantes) o 'locked' (con segundos de espera). */
  async unlock(pin: string): Promise<{ result: 'ok' } | { result: 'wrong'; left: number } | { result: 'locked'; seconds: number }> {
    if (unlocking) throw new Error('Ya hay una verificación de PIN en curso.');
    unlocking = true;
    try {
      const userId = currentUserId();
      const h = db.draftHandoff();
      const acc = account();
      if (!h) return { result: 'ok' };
      if (h.userId !== userId || !acc?.pinHash || !acc.pinSalt) throw new Error('No se puede verificar el PIN guardado.');
      if (h.lockedUntil && Date.parse(h.lockedUntil) > Date.now()) {
        return { result: 'locked', seconds: Math.ceil((Date.parse(h.lockedUntil) - Date.now()) / 1000) };
      }
      const matches = /^\d{4}$/.test(pin) && same(await pinHashOf(pin, acc.pinSalt, acc.pinKdf), acc.pinHash);
      if (currentUserId() !== userId || db.draftHandoff() !== h || account()?.pinHash !== acc.pinHash || account()?.pinSalt !== acc.pinSalt) {
        throw new Error('La entrega o la sesión cambió durante la verificación.');
      }
      if (matches) {
        db.setHandoff(null);
        await upgradePin(acc, pin);
        return { result: 'ok' };
      }
      const failed = h.failedPins + 1;
      if (failed >= MAX) {
        const seconds = lockSeconds(failed);
        db.setHandoff({ ...h, failedPins: failed, lockedUntil: new Date(Date.now() + seconds * 1000).toISOString() });
        return { result: 'locked', seconds };
      }
      db.setHandoff({ ...h, failedPins: failed });
      return { result: 'wrong', left: MAX - failed };
    } finally {
      unlocking = false;
    }
  },
  /**
   * Verifica el PIN del administrador sin entrega activa (pantalla del adulto mayor con su propio acceso).
   * Mismo límite de intentos y espera creciente; el contador vive en el borrador de la cuenta dueña.
   */
  async verifyAdminPin(pin: string): Promise<PinResult> {
    if (unlocking) throw new Error('Ya hay una verificación de PIN en curso.');
    unlocking = true;
    try {
      const owner = currentUserId();
      const acc = account();
      if (!acc?.pinHash || !acc.pinSalt) throw new Error('No hay PIN guardado.');
      const guard = db.draft<{ failed: number; lockedUntil: string | null }>(owner, GUARD_KEY) ?? { failed: 0, lockedUntil: null };
      if (guard.lockedUntil && Date.parse(guard.lockedUntil) > Date.now()) {
        return { result: 'locked', seconds: Math.ceil((Date.parse(guard.lockedUntil) - Date.now()) / 1000) };
      }
      const matches = /^\d{4}$/.test(pin) && same(await pinHashOf(pin, acc.pinSalt, acc.pinKdf), acc.pinHash);
      if (matches) {
        db.setDraft(owner, GUARD_KEY, undefined);
        await upgradePin(acc, pin);
        return { result: 'ok' };
      }
      const failed = guard.failed + 1;
      if (failed >= MAX) {
        const seconds = lockSeconds(failed);
        db.setDraft(owner, GUARD_KEY, { failed, lockedUntil: new Date(Date.now() + seconds * 1000).toISOString() });
        return { result: 'locked', seconds };
      }
      db.setDraft(owner, GUARD_KEY, { failed, lockedUntil: null });
      return { result: 'wrong', left: MAX - failed };
    } finally {
      unlocking = false;
    }
  },
};
