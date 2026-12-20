/**
 * Arranque con la base cifrada de verdad (2026-12-12): db.ts + zustand + encrypted-storage + SecureStore simulado, con
 * AES-256-GCM de Node detrás de la misma interfaz de expo-crypto. Reproduce el fallo de Expo Go: el archivo cifrado está y
 * su clave ya no. Cada `boot()` es una apertura nueva de la app sobre el mismo teléfono. Datos [PRUEBA].
 */
import { waitFor } from '@testing-library/react-native';

const mockFlag = { encrypted: true };
jest.mock('@/config/features', () => {
  const real = jest.requireActual('@/config/features');
  return { ...real, FEATURES: { ...real.FEATURES, encryptedStorage: mockFlag.encrypted } };
});

const mockFiles = new Map<string, string>();
const mockKeychain = { items: new Map<string, string>(), writes: [] as string[], locked: false };
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getAllKeys: async () => [...mockFiles.keys()],
    getItem: async (k: string) => mockFiles.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockFiles.set(k, v),
    removeItem: async (k: string) => void mockFiles.delete(k),
  },
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => {
    if (mockKeychain.locked) throw new Error('[PRUEBA] llavero bloqueado');
    return mockKeychain.items.get(k) ?? null;
  },
  setItemAsync: async (k: string, v: string) => {
    mockKeychain.writes.push(k);
    mockKeychain.items.set(k, v);
  },
  deleteItemAsync: async (k: string) => void mockKeychain.items.delete(k),
}));
jest.mock('expo-crypto', () => {
  const c = jest.requireActual('crypto');
  const mockKey = (bytes: Buffer) => ({ bytes, encoded: async () => bytes.toString('base64') });
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    CryptoEncoding: { HEX: 'hex' },
    randomUUID: () => c.randomUUID(),
    getRandomBytesAsync: async (n: number) => new Uint8Array(c.randomBytes(n)),
    digestStringAsync: async (_a: string, d: string) => c.createHash('sha256').update(d).digest('hex'),
    AESEncryptionKey: { generate: async () => mockKey(c.randomBytes(32)), import: async (text: string) => mockKey(Buffer.from(text, 'base64')) },
    AESSealedData: { fromCombined: (s: string) => Buffer.from(s, 'base64') },
    aesEncryptAsync: async (plain: Uint8Array, key: { bytes: Buffer }, o: { additionalData: Uint8Array }) => {
      const iv = c.randomBytes(12);
      const x = c.createCipheriv('aes-256-gcm', key.bytes, iv).setAAD(o.additionalData);
      const all = Buffer.concat([iv, x.update(plain), x.final(), x.getAuthTag()]);
      return { combined: async () => all.toString('base64') };
    },
    aesDecryptAsync: async (s: Buffer, key: { bytes: Buffer }, o: { additionalData: Uint8Array }) => {
      const x = c.createDecipheriv('aes-256-gcm', key.bytes, s.subarray(0, 12)).setAAD(o.additionalData);
      x.setAuthTag(s.subarray(-16));
      return new Uint8Array(Buffer.concat([x.update(s.subarray(12, -16)), x.final()]));
    },
  };
});

type Db = typeof import('@/infrastructure/local/db');
type Session = typeof import('@/state/session');

/** Abre la app desde cero (módulos nuevos) y espera a que la base abra o diga por qué no. */
async function boot(): Promise<Db & Session> {
  jest.resetModules();
  const m = { ...(jest.requireActual<Db>('@/infrastructure/local/db')), ...(jest.requireActual<Session>('@/state/session')) };
  await waitFor(() => expect(m.db.isReady() || m.useOpenFailure.getState().kind).toBeTruthy());
  return m;
}
const settle = () => new Promise((r) => setTimeout(r, 30));
const PASSWORD = 'Segura123';
const signUp = (app: Session, email: string) => app.sessionActions.signUp({ name: '[PRUEBA] Ana', email, password: PASSWORD });
const aside = () => [...mockFiles.keys()].filter((k) => k.startsWith('buddy.db.apartado.'));

let log: jest.SpyInstance;
beforeEach(async () => {
  mockFiles.clear();
  mockKeychain.items.clear();
  mockKeychain.locked = false;
  log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const app = await boot();
  await app.startSession();
  const user = await signUp(app, 'ana@example.test');
  app.db.setDraft(user.id, 'nota', '[PRUEBA] Losartán');
  await settle();
});
afterEach(() => log.mockRestore());

it('con la clave, reabre los datos y nada queda en claro', async () => {
  expect([...mockFiles.values()].join()).not.toContain('Losartán');
  const app = await boot();
  expect(JSON.stringify(app.useDb.getState().drafts)).toContain('Losartán');
  expect(app.useOpenFailure.getState().kind).toBeNull();
  expect(log).not.toHaveBeenCalled();
});

it('clave perdida: el error llega a la portada, reintentar no cambia nada y el registro solo dice el tipo', async () => {
  const before = mockFiles.get('buddy.db.enc');
  mockKeychain.items.delete('buddy.db.key');
  const app = await boot();
  expect(app.db.isReady()).toBe(false);
  expect(app.useOpenFailure.getState().kind).toBe('key_lost');
  await app.db.retryOpen();
  expect(app.useOpenFailure.getState().kind).toBe('key_lost');
  expect(mockFiles.get('buddy.db.enc')).toBe(before);
  expect(mockKeychain.items.has('buddy.db.key')).toBe(false);
  expect(new Set(log.mock.calls.flat())).toEqual(new Set(['[BUDDY] La base local no abrió bien: key_lost']));
});

it('datos alterados y llavero bloqueado se distinguen; al desbloquearse, reintentar abre', async () => {
  mockKeychain.locked = true;
  const app = await boot();
  expect(app.useOpenFailure.getState().kind).toBe('unavailable');
  mockKeychain.locked = false;
  await app.db.retryOpen();
  expect(app.db.isReady()).toBe(true);
  expect(app.useOpenFailure.getState().kind).toBeNull();

  const raw = Buffer.from(mockFiles.get('buddy.db.enc')!, 'base64');
  raw[20] ^= 0xff;
  mockFiles.set('buddy.db.enc', raw.toString('base64'));
  expect((await boot()).useOpenFailure.getState().kind).toBe('tampered');
});

it('empezar de nuevo: aparta el archivo idéntico, cierra la sesión y lo nuevo se guarda cifrado', async () => {
  const before = mockFiles.get('buddy.db.enc');
  mockKeychain.items.delete('buddy.db.key');
  const app = await boot();
  await app.startOver();
  expect(app.db.isReady()).toBe(true);
  expect(aside().map((k) => mockFiles.get(k))).toEqual([before]);
  await app.startSession();
  expect(app.useSession.getState().status).toBe('signedOut');
  const user = await signUp(app, 'eva@example.test');
  app.db.setDraft(user.id, 'nota', '[PRUEBA] Metformina');
  await settle();
  expect([...mockFiles.values()].join()).not.toContain('Metformina');
  expect(JSON.stringify((await boot()).useDb.getState().drafts)).toContain('Metformina');
  expect(aside()).toHaveLength(1);
});

it('datos alterados: empezar de nuevo aparta el archivo tal como estaba y lo nuevo se guarda cifrado', async () => {
  const raw = Buffer.from(mockFiles.get('buddy.db.enc')!, 'base64');
  raw[20] ^= 0xff;
  const altered = raw.toString('base64');
  mockFiles.set('buddy.db.enc', altered);
  const app = await boot();
  expect(app.useOpenFailure.getState().kind).toBe('tampered');
  await app.startOver();
  expect(app.db.isReady()).toBe(true);
  expect(aside().map((k) => mockFiles.get(k))).toEqual([altered]);
  await app.startSession();
  expect(app.useSession.getState().status).toBe('signedOut');
  const user = await signUp(app, 'eva@example.test');
  app.db.setDraft(user.id, 'nota', '[PRUEBA] Metformina');
  await settle();
  expect([...mockFiles.values()].join()).not.toContain('Metformina');
  expect(JSON.stringify((await boot()).useDb.getState().drafts)).toContain('Metformina');
});

describe('aunque la bandera de cifrado llegue apagada', () => {
  const runtime = globalThis as unknown as { __DEV__: boolean };
  const note = async () => {
    mockFiles.clear();
    mockKeychain.items.clear();
    const app = await boot();
    await app.startSession();
    const user = await signUp(app, 'leo@example.test');
    app.db.setDraft(user.id, 'nota', '[PRUEBA] Enalapril');
    expect(app.db.draft(user.id, 'nota')).toContain('Enalapril'); // de verdad se escribió
    await settle();
    return [...mockFiles.values()].join();
  };
  beforeEach(() => { mockFlag.encrypted = false; });
  afterEach(() => { mockFlag.encrypted = true; runtime.__DEV__ = true; });

  it('en producción la base se abre y se guarda cifrada, con su nombre de siempre', async () => {
    runtime.__DEV__ = false;
    expect(await note()).not.toContain('Enalapril');
    expect(mockFiles.has('buddy.db.enc')).toBe(true);
    expect(mockFiles.has('buddy.db.dev')).toBe(false);
  });

  it('control: en desarrollo sí la abre sin cifrar, en otra base', async () => {
    expect(await note()).toContain('Enalapril');
    expect([...mockFiles.keys()]).toEqual(['buddy.db.dev']);
  });
});

it('eliminar la cuenta borra también lo apartado; con la contraseña mal, no borra nada', async () => {
  mockKeychain.items.delete('buddy.db.key');
  const app = await boot();
  await app.startOver();
  await app.startSession();
  await signUp(app, 'eva@example.test');
  await expect(app.sessionActions.deleteAccount('Incorrecta9')).rejects.toBeTruthy();
  expect(aside()).toHaveLength(1);
  await app.sessionActions.deleteAccount(PASSWORD);
  expect(aside()).toEqual([]);
});

it('dos escrituras seguidas en un teléfono nuevo crean una sola clave', async () => {
  mockFiles.clear();
  mockKeychain.items.clear();
  mockKeychain.writes = [];
  const app = await boot();
  app.db.setHandoff(null);
  app.db.setHandoff({ userId: 'u', elderId: 'e', failedPins: 0, lockedUntil: null });
  app.db.setHandoff({ userId: 'u', elderId: 'e', failedPins: 2, lockedUntil: null });
  await settle();
  expect(mockKeychain.writes).toEqual(['buddy.db.key']);
  expect((await boot()).useDb.getState().handoff).toMatchObject({ failedPins: 2 });
});
