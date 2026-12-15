/**
 * Almacenamiento cifrado de la base local (V4 Fase 3, docs/ALMACENAMIENTO_SEGURO.md). Envuelve el AsyncStorage actual:
 * cada escritura se guarda cifrada con AES-GCM (autenticado: un byte cambiado no se descifra) y la clave vive en el
 * SecureStore (Keychain / Keystore), nunca junto a los datos.
 *
 * Migración sin pérdida: lee el original en claro → guarda una copia de respaldo → cifra → verifica descifrando → solo
 * entonces borra el original. La copia se borra en la siguiente apertura exitosa. Si algo falla, el original queda como
 * estaba y la base NO abre (`unavailable`): nunca se trabaja en claro. Si la clave se perdió o los datos fueron alterados,
 * no finge que no hay datos: queda bloqueado para escritura (no sobrescribe nada) y la lectura falla con su causa
 * (`StorageOpenError`), que la portada de arranque explica. En esos dos casos `setAside` aparta el archivo cifrado SIN
 * borrarlo para empezar de nuevo. En la consola solo sale el tipo de fallo, y solo en desarrollo (`diagnoseOpen`).
 */
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';

export interface Cipher {
  /** Cifra texto. `create`: puede generar la clave si aún no existe (solo en la migración). */
  encrypt(plain: string, create?: boolean): Promise<string>;
  decrypt(sealed: string): Promise<string>;
}

export interface KeyStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export interface TextStorage {
  getAllKeys(): Promise<readonly string[]>;
  getItem(name: string): Promise<string | null>;
  setItem(name: string, value: string): Promise<void>;
  removeItem(name: string): Promise<void>;
}

/**
 * Por qué no se pudo abrir la base. `key_lost`: el archivo está, su clave ya no (reintentar no sirve). `tampered`: la
 * clave está, pero el archivo no se descifra. `unavailable`: el teléfono no dejó leer la clave o el archivo ahora mismo.
 */
export type OpenFailure = 'key_lost' | 'tampered' | 'unavailable';
export type StorageHealth = 'ok' | OpenFailure;

export class StorageOpenError extends Error {
  kind: OpenFailure;
  constructor(kind: OpenFailure) {
    super(kind);
    this.kind = kind;
  }
}

export class KeyMissingError extends StorageOpenError {
  constructor() {
    super('key_lost');
  }
}

/**
 * TEMPORAL (2026-12-12): diagnóstico del arranque en el iPhone. Solo en desarrollo y solo el tipo de fallo: nunca datos,
 * nombres ni la clave. Quitar cuando el caso de Expo Go quede confirmado.
 */
export function diagnoseOpen(kind: OpenFailure | 'slow') {
  if (__DEV__) console.log(`[BUDDY] La base local no abrió bien: ${kind}`);
}

/** AES-256-GCM de expo-crypto; el nombre de la base va como dato asociado (no se puede cambiar un archivo por otro). */
export function createAesCipher(keys: KeyStore, keyName = 'buddy.db.key', aad = 'buddy.db'): Cipher {
  let cached: Promise<AESEncryptionKey> | null = null;
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const load = async (create: boolean): Promise<AESEncryptionKey> => {
    let saved: AESEncryptionKey | null;
    try {
      const text = await keys.get(keyName);
      saved = text ? ((await AESEncryptionKey.import(text, 'base64')) as AESEncryptionKey) : null;
    } catch {
      // El llavero no respondió (p. ej. teléfono bloqueado): la clave no está perdida, se puede reintentar.
      throw new StorageOpenError('unavailable');
    }
    if (saved) return saved;
    if (!create) throw new KeyMissingError();
    const fresh = (await AESEncryptionKey.generate(256)) as AESEncryptionKey;
    await keys.set(keyName, await fresh.encoded('base64'));
    return fresh;
  };
  // Se comparte la promesa, no el resultado: dos escrituras seguidas en un teléfono nuevo no pueden crear dos claves.
  const key = (create: boolean) => {
    if (!cached) {
      cached = load(create);
      cached.catch(() => (cached = null));
    }
    return cached;
  };
  return {
    async encrypt(plain, create = false) {
      const sealed = await aesEncryptAsync(enc.encode(plain), await key(create), { additionalData: enc.encode(aad) });
      return sealed.combined('base64');
    },
    async decrypt(sealed) {
      const k = await key(false);
      try {
        const bytes = await aesDecryptAsync(AESSealedData.fromCombined(sealed), k, { additionalData: enc.encode(aad) });
        return dec.decode(bytes as Uint8Array);
      } catch {
        throw new StorageOpenError('tampered');
      }
    },
  };
}

/** Envoltorio para `createJSONStorage` de zustand: misma interfaz que AsyncStorage. */
export function createEncryptedStorage(base: TextStorage, cipher: Cipher) {
  let state: StorageHealth = 'ok';
  const ENC = (n: string) => `${n}.enc`;
  const BAK = (n: string) => `${n}.bak`;
  const ASIDE = (n: string) => `${n}.apartado.`;

  async function migrate(name: string, plain: string): Promise<string> {
    try {
      await base.setItem(BAK(name), plain);
      const sealed = await cipher.encrypt(plain, true);
      await base.setItem(ENC(name), sealed);
      if ((await cipher.decrypt(sealed)) !== plain) throw new Error('verify');
      await base.removeItem(name);
      state = 'ok';
      return plain;
    } catch {
      // El original sigue intacto y se reintenta. No se abre: lo nuevo se escribiría en claro (2026-12-15).
      await base.removeItem(ENC(name)).catch(() => undefined);
      state = 'unavailable';
      throw new StorageOpenError('unavailable');
    }
  }

  return {
    health: (): StorageHealth => state,
    async getItem(name: string): Promise<string | null> {
      const [sealed, plain, backup] = await Promise.all([base.getItem(ENC(name)), base.getItem(name), base.getItem(BAK(name))]);
      if (sealed) {
        try {
          const value = await cipher.decrypt(sealed);
          // Apertura exitosa: el original (si una migración se interrumpió antes de borrarlo) y el respaldo sobran.
          if (plain !== null) await base.removeItem(name);
          if (backup !== null) await base.removeItem(BAK(name));
          state = 'ok';
          return value;
        } catch (e) {
          const kind = e instanceof StorageOpenError ? e.kind : 'tampered';
          // Cifrado a medias (se interrumpió al escribirlo): se rehace desde el original. Si solo falló el llavero, no:
          // la migración también fallaría y borraría el cifrado.
          if (plain !== null && kind !== 'unavailable') return migrate(name, plain);
          state = kind;
          // Sin escribir nada, se informa la causa (nunca "no hay datos"). Tampoco se abre con el respaldo: la escritura
          // está bloqueada y las tomas confirmadas se perderían sin aviso.
          throw new StorageOpenError(kind);
        }
      }
      if (plain !== null) return migrate(name, plain);
      return null;
    },
    async setItem(name: string, value: string): Promise<void> {
      if (state !== 'ok') return; // bloqueado: no sobrescribir datos que no se pudieron leer
      await base.setItem(ENC(name), await cipher.encrypt(value, true));
    },
    async removeItem(name: string): Promise<void> {
      await Promise.all([base.removeItem(name), base.removeItem(ENC(name)), base.removeItem(BAK(name))]);
    },
    /**
     * Clave perdida o archivo alterado: aparta lo guardado sin borrarlo, para empezar de nuevo. Copia → comprueba la copia
     * → solo entonces quita el original. Antes vuelve a intentar abrirlo: si abre, no aparta nada y devuelve `false`.
     */
    async setAside(name: string, stamp = new Date().toISOString()): Promise<boolean> {
      const sealed = await base.getItem(ENC(name));
      if (sealed === null || state === 'unavailable') return false;
      try {
        JSON.parse(await cipher.decrypt(sealed)); // descifrar no basta: si no es la base, tampoco abriría
        state = 'ok';
        return false;
      } catch (e) {
        // El llavero no respondió: puede que el archivo esté bien.
        if (e instanceof StorageOpenError && e.kind === 'unavailable') throw e;
      }
      const backup = await base.getItem(BAK(name));
      const move = async (from: string, to: string, value: string) => {
        await base.setItem(to, value);
        if ((await base.getItem(to)) !== value) throw new StorageOpenError('unavailable');
        return () => base.removeItem(from);
      };
      const done = [await move(ENC(name), `${ASIDE(name)}${stamp}.enc`, sealed)];
      const backupKey = `${ASIDE(name)}${stamp}.bak`;
      if (backup !== null) done.push(await move(BAK(name), backupKey, backup));
      for (const removeOriginal of done) await removeOriginal();
      state = 'ok';
      // El respaldo estaba en claro: apartado queda cifrado con la clave actual. Si falla, se conserva como estaba.
      if (backup !== null) await cipher.encrypt(backup, true).then((v) => base.setItem(backupKey, v)).catch(() => undefined);
      return true;
    },
    /** Borra lo apartado (eliminar la cuenta). Devuelve si había algo. */
    async deleteAside(name: string): Promise<boolean> {
      const keys = (await base.getAllKeys()).filter((k) => k.startsWith(ASIDE(name)));
      for (const k of keys) await base.removeItem(k);
      return keys.length > 0;
    },
  };
}
