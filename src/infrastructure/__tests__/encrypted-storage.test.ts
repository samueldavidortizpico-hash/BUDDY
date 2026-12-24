/**
 * V4 Fase 3: almacenamiento cifrado. Cifrador de prueba con AES-256-GCM real de Node (autenticado), para que la
 * detección de manipulación sea verdadera; el de la app usa el mismo algoritmo de expo-crypto. Datos [PRUEBA].
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import { createEncryptedStorage, KeyMissingError, StorageOpenError, type Cipher, type TextStorage } from '../local/encrypted-storage';

function memory(): TextStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getAllKeys: async () => [...data.keys()],
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => void data.set(k, v),
    removeItem: async (k) => void data.delete(k),
  };
}

function gcm(keys: Map<string, Buffer>): Cipher {
  const key = (create: boolean) => {
    if (!keys.has('k')) {
      if (!create) throw new KeyMissingError();
      keys.set('k', randomBytes(32));
    }
    return keys.get('k')!;
  };
  return {
    async encrypt(plain, create = false) {
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', key(create), iv);
      const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
      return Buffer.concat([iv, body, c.getAuthTag()]).toString('base64');
    },
    async decrypt(sealed) {
      const raw = Buffer.from(sealed, 'base64');
      const d = createDecipheriv('aes-256-gcm', key(false), raw.subarray(0, 12));
      d.setAuthTag(raw.subarray(raw.length - 16));
      return Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString('utf8');
    },
  };
}

const DATA = JSON.stringify({ state: { medications: { m1: { name: '[PRUEBA] Losartán' } } }, version: 2 });

it('cifra y descifra ida y vuelta, sin dejar el texto en claro', async () => {
  const base = memory();
  const s = createEncryptedStorage(base, gcm(new Map()));
  await s.setItem('buddy.db', DATA);
  expect(base.data.get('buddy.db.enc')).not.toContain('Losartán');
  expect(base.data.has('buddy.db')).toBe(false);
  expect(await s.getItem('buddy.db')).toBe(DATA);
});

it('detecta la manipulación (un byte cambiado) y no sobrescribe nada', async () => {
  const base = memory();
  const keys = new Map<string, Buffer>();
  await createEncryptedStorage(base, gcm(keys)).setItem('buddy.db', DATA);
  const raw = Buffer.from(base.data.get('buddy.db.enc')!, 'base64');
  raw[20] ^= 0xff;
  base.data.set('buddy.db.enc', raw.toString('base64'));
  const reopened = createEncryptedStorage(base, gcm(keys));
  await expect(reopened.getItem('buddy.db')).rejects.toBeTruthy();
  expect(reopened.health()).toBe('tampered');
  await reopened.setItem('buddy.db', '{}');
  expect(base.data.get('buddy.db.enc')).toBe(raw.toString('base64'));
});

it('migra datos existentes en claro: respaldo, cifra, verifica y solo entonces borra el original', async () => {
  const base = memory();
  base.data.set('buddy.db', DATA);
  const keys = new Map<string, Buffer>();
  const s = createEncryptedStorage(base, gcm(keys));
  expect(await s.getItem('buddy.db')).toBe(DATA);
  expect(base.data.has('buddy.db')).toBe(false);
  expect(base.data.get('buddy.db.bak')).toBe(DATA);
  expect(s.health()).toBe('ok');
  // La siguiente apertura exitosa borra el respaldo.
  const again = createEncryptedStorage(base, gcm(keys));
  expect(await again.getItem('buddy.db')).toBe(DATA);
  expect(base.data.has('buddy.db.bak')).toBe(false);
});

it('clave perdida: no finge que no hay datos, dice la causa y no escribe', async () => {
  const base = memory();
  base.data.set('buddy.db', DATA);
  await createEncryptedStorage(base, gcm(new Map())).getItem('buddy.db');
  const lost = createEncryptedStorage(base, gcm(new Map()));
  const before = new Map(base.data);
  // Tampoco se abre con el respaldo: como no se puede escribir, las tomas confirmadas se perderían sin aviso.
  await expect(lost.getItem('buddy.db')).rejects.toMatchObject({ kind: 'key_lost' });
  expect(lost.health()).toBe('key_lost');
  await lost.setItem('buddy.db', '{}');
  expect(base.data).toEqual(before);
});

it('el llavero no responde: es reintentable, no "clave perdida", y no toca nada aunque haya un original', async () => {
  const base = memory();
  const keys = new Map<string, Buffer>();
  await createEncryptedStorage(base, gcm(keys)).setItem('buddy.db', DATA);
  base.data.set('buddy.db', DATA); // migración interrumpida antes de borrar el original
  const before = new Map(base.data);
  let locked = true;
  const real = gcm(keys);
  const s = createEncryptedStorage(base, { ...real, decrypt: (v) => (locked ? Promise.reject(new StorageOpenError('unavailable')) : real.decrypt(v)) });
  await expect(s.getItem('buddy.db')).rejects.toMatchObject({ kind: 'unavailable' });
  expect(base.data).toEqual(before);
  await expect(s.setAside('buddy.db')).resolves.toBe(false); // no se sabe si el archivo está mal
  expect(base.data).toEqual(before);
  locked = false;
  expect(await s.getItem('buddy.db')).toBe(DATA);
});

describe('empezar de nuevo (setAside)', () => {
  const lostDb = async () => {
    const base = memory();
    const keys = new Map<string, Buffer>();
    await createEncryptedStorage(base, gcm(keys)).setItem('buddy.db', DATA);
    return { base, keys, sealed: base.data.get('buddy.db.enc')! };
  };

  it('aparta el archivo idéntico, abre vacío y vuelve a guardar cifrado; la clave antigua todavía lo abre', async () => {
    const { base, keys, sealed } = await lostDb();
    const s = createEncryptedStorage(base, gcm(new Map()));
    await expect(s.getItem('buddy.db')).rejects.toMatchObject({ kind: 'key_lost' });
    expect(await s.setAside('buddy.db', 'T')).toBe(true);
    expect([...base.data]).toEqual([['buddy.db.apartado.T.enc', sealed]]);
    expect(await s.getItem('buddy.db')).toBeNull();
    await s.setItem('buddy.db', '{"nuevo":1}');
    expect(base.data.get('buddy.db.enc')).not.toContain('nuevo');
    expect(await s.getItem('buddy.db')).toBe('{"nuevo":1}');
    expect(await gcm(keys).decrypt(base.data.get('buddy.db.apartado.T.enc')!)).toBe(DATA);
  });

  it('archivo alterado: también se aparta, idéntico y sin borrarse, y lo nuevo se guarda cifrado con la misma clave', async () => {
    const { base, keys, sealed } = await lostDb();
    const raw = Buffer.from(sealed, 'base64');
    raw[20] ^= 0xff;
    const altered = raw.toString('base64');
    base.data.set('buddy.db.enc', altered);
    const s = createEncryptedStorage(base, gcm(keys));
    await expect(s.getItem('buddy.db')).rejects.toMatchObject({ kind: 'tampered' });
    expect(await s.setAside('buddy.db', 'T')).toBe(true);
    expect([...base.data]).toEqual([['buddy.db.apartado.T.enc', altered]]);
    await s.setItem('buddy.db', DATA);
    expect(await createEncryptedStorage(base, gcm(keys)).getItem('buddy.db')).toBe(DATA);
  });

  it('descifra bien pero no es la base (JSON roto): se aparta, para que "Empezar de nuevo" no se quede sin efecto', async () => {
    const base = memory();
    const s = createEncryptedStorage(base, gcm(new Map()));
    await s.setItem('buddy.db', '{roto');
    expect(await s.setAside('buddy.db', 'T')).toBe(true);
    expect([...base.data.keys()]).toEqual(['buddy.db.apartado.T.enc']);
  });

  it('si la clave reapareció, no aparta nada y abre los datos', async () => {
    const { base, keys } = await lostDb();
    const now = new Map<string, Buffer>();
    const s = createEncryptedStorage(base, gcm(now));
    await expect(s.getItem('buddy.db')).rejects.toBeTruthy();
    now.set('k', keys.get('k')!);
    expect(await s.setAside('buddy.db')).toBe(false);
    expect(await s.getItem('buddy.db')).toBe(DATA);
  });

  it('si no hay espacio para la copia, el original queda intacto y sigue bloqueado', async () => {
    const { base, sealed } = await lostDb();
    const full: TextStorage = { ...base, setItem: async () => { throw new Error('[PRUEBA] sin espacio'); } };
    const s = createEncryptedStorage(full, gcm(new Map()));
    await expect(s.getItem('buddy.db')).rejects.toBeTruthy();
    await expect(s.setAside('buddy.db')).rejects.toThrow('sin espacio');
    expect([...base.data]).toEqual([['buddy.db.enc', sealed]]);
    expect(s.health()).toBe('key_lost');
  });

  it('el respaldo en claro también se aparta, y queda cifrado', async () => {
    const { base } = await lostDb();
    base.data.set('buddy.db.bak', DATA);
    const s = createEncryptedStorage(base, gcm(new Map()));
    await expect(s.getItem('buddy.db')).rejects.toBeTruthy();
    await s.setAside('buddy.db', 'T');
    expect([...base.data.keys()].sort()).toEqual(['buddy.db.apartado.T.bak', 'buddy.db.apartado.T.enc']);
    expect([...base.data.values()].join()).not.toContain('Losartán');
  });

  it('deleteAside borra solo lo apartado', async () => {
    const { base } = await lostDb();
    const s = createEncryptedStorage(base, gcm(new Map()));
    expect(await s.deleteAside('buddy.db')).toBe(false);
    await expect(s.getItem('buddy.db')).rejects.toBeTruthy();
    await s.setAside('buddy.db');
    await s.setItem('buddy.db', '{}');
    base.data.set('buddy.session', 'x');
    expect(await s.deleteAside('buddy.db')).toBe(true);
    expect([...base.data.keys()].sort()).toEqual(['buddy.db.enc', 'buddy.session']);
  });
});

it('interrupción a mitad de migración: al reabrir se recupera sin pérdida', async () => {
  const base = memory();
  base.data.set('buddy.db', DATA);
  const keys = new Map<string, Buffer>();
  // Falla después de escribir el cifrado y antes de borrar el original (se cae la app).
  const broken: TextStorage = { ...base, removeItem: async () => { throw new Error('[PRUEBA] corte'); } };
  await expect(createEncryptedStorage(broken, gcm(keys)).getItem('buddy.db')).rejects.toMatchObject({ kind: 'unavailable' });
  expect(base.data.get('buddy.db')).toBe(DATA);
  // Reapertura normal: lee lo cifrado o el original, y termina la migración.
  const s = createEncryptedStorage(base, gcm(keys));
  expect(await s.getItem('buddy.db')).toBe(DATA);
  expect(base.data.has('buddy.db')).toBe(false);
});

it('si cifrar falla al migrar: no abre, no escribe en claro, el original queda idéntico y al reintentar migra', async () => {
  const base = memory();
  base.data.set('buddy.db', DATA);
  const real = gcm(new Map());
  let broken = true;
  const s = createEncryptedStorage(base, { ...real, encrypt: (p, c) => (broken ? Promise.reject(new Error('[PRUEBA] sin cifrado')) : real.encrypt(p, c)) });
  await expect(s.getItem('buddy.db')).rejects.toMatchObject({ kind: 'unavailable' });
  await s.setItem('buddy.db', '{"v":2}');
  expect(base.data.get('buddy.db')).toBe(DATA);
  expect([...base.data.values()].join()).not.toContain('"v":2');
  expect(base.data.has('buddy.db.enc')).toBe(false);
  broken = false;
  expect(await s.getItem('buddy.db')).toBe(DATA);
  expect(base.data.has('buddy.db')).toBe(false);
});
