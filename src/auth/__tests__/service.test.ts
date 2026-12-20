import { parseBackendConfig } from '@/config/env';
import { fakeCognito } from '@/testing/fake-cognito';

import { AuthFlowError } from '../errors';
import { BigInteger } from '../fast-srp';
import { createAuthService } from '../service';
import type { SecureKeys } from '../secure-store';

// Servidor y personas ficticios [PRUEBA].
const CAREGIVER = 'cliente0cuidador0prueba';
const ELDER = 'cliente0mayor0prueba';
const POOL = 'us-east-2_PRUEBA';
const config = parseBackendConfig({ backend: 'aws', region: 'us-east-2', apiBaseUrl: 'https://api.prueba.invalid', userPoolId: POOL, caregiverClientId: CAREGIVER, elderClientId: ELDER }).aws;
const EMAIL = 'persona.prueba@example.com';
const LOGIN_ID = 'abc0123xyz';
const USERNAME = `${LOGIN_ID}@elder.buddy.invalid`;
const PASSWORD = 'Prueba-123';
const DAY = 86_400_000;

let offset = 0;
const realNow = Date.now.bind(Date);

function setup() {
  const cognito = fakeCognito({ poolId: POOL, refreshDays: { [CAREGIVER]: 30, [ELDER]: 365 } });
  jest.mocked(fetch).mockImplementation(async (url, init) => {
    const res = await cognito.respond(String(url), init);
    if (!res) throw new Error('petición inesperada');
    return res;
  });
  const disk = new Map<string, string>();
  const broken = { read: false, write: false };
  /** Milisegundos que tarda una lectura: el llavero real no responde al instante ni siempre igual. */
  const slow = { read: (_key: string): number => 0 };
  const guard = (bad: boolean) => {
    if (bad) throw new AuthFlowError('storage');
  };
  const keys: SecureKeys = {
    getItem: async (k) => {
      guard(broken.read);
      const value = disk.get(k) ?? null;
      const ms = slow.read(k);
      if (ms) await new Promise((done) => setTimeout(done, ms));
      return value;
    },
    setItem: async (k, v) => (guard(broken.write), void disk.set(k, v)),
    removeItem: async (k) => void disk.delete(k),
  };
  return { cognito, disk, broken, slow, open: () => createAuthService({ config, keys }) };
}
async function signedInElder() {
  const s = setup();
  s.cognito.addUser(USERNAME, ELDER, PASSWORD);
  const auth = s.open();
  await auth.login({ role: 'elder', loginId: LOGIN_ID, password: PASSWORD });
  return { ...s, auth };
}
const tokenKeys = (disk: Map<string, string>) => [...disk.keys()].filter((k) => /token/i.test(k));

beforeEach(() => {
  offset = 0;
  jest.spyOn(Date, 'now').mockImplementation(() => realNow() + offset);
});
afterEach(() => jest.restoreAllMocks());

describe('login', () => {
  it('el cuidador entra por su cliente; la contraseña no viaja ni se guarda', async () => {
    const { cognito, disk, open } = setup();
    const user = cognito.addUser(EMAIL, CAREGIVER, PASSWORD);
    const auth = open();
    await expect(auth.login({ role: 'caregiver', email: ` ${EMAIL.toUpperCase()} `, password: PASSWORD })).resolves.toBe('signedIn');
    const s = auth.getState();
    expect(s).toMatchObject({ status: 'signedIn', role: 'caregiver', userId: user.sub });
    if (s.status === 'signedIn') expect(s.expiresAt - s.startedAt).toBe(30 * DAY);
    expect(cognito.calls.every((c) => c.body.ClientId === CAREGIVER)).toBe(true);
    expect(JSON.stringify([cognito.calls, [...disk]])).not.toContain(PASSWORD);
  });

  it('el adulto mayor escribe su código como sea y la app arma el usuario', async () => {
    const { cognito, open } = setup();
    cognito.addUser(USERNAME, ELDER, PASSWORD);
    const auth = open();
    await auth.login({ role: 'elder', loginId: ' ABCO-I23 XYZ', password: PASSWORD });
    expect(auth.getState()).toMatchObject({ status: 'signedIn', role: 'elder' });
    expect(cognito.calls[0].body).toMatchObject({ ClientId: ELDER, AuthParameters: { USERNAME } });
  });

  it('la librería usa las potencias rápidas (con las suyas, el teléfono se congela)', async () => {
    const { cognito, open } = setup();
    cognito.addUser(EMAIL, CAREGIVER, PASSWORD);
    const modPow = jest.spyOn(BigInteger.prototype, 'modPow');
    await open().login({ role: 'caregiver', email: EMAIL, password: PASSWORD });
    expect(modPow).toHaveBeenCalledTimes(4);
    const big = (n: number) => new BigInteger(n < 0 ? `-${(-n).toString(16)}` : n.toString(16), 16);
    expect((await BigInteger.prototype.modPow.call(big(-5), big(3), big(7))).toString(16)).toBe('1'); // (-5)³ = -125 ≡ 1 (mod 7)
  });

  it('un código imposible no llega al servidor', async () => {
    const { cognito, open } = setup();
    await expect(open().login({ role: 'elder', loginId: 'abc', password: PASSWORD })).rejects.toMatchObject({ code: 'invalid_login_id' });
    expect(cognito.calls).toHaveLength(0);
  });

  it('contraseña equivocada, rol equivocado y sin red dan errores distintos y sin datos personales', async () => {
    const { cognito, disk, open } = setup();
    cognito.addUser(EMAIL, CAREGIVER, PASSWORD);
    const auth = open();
    const wrong = await auth.login({ role: 'caregiver', email: EMAIL, password: 'Otra-Clave-9' }).catch((e: unknown) => e);
    expect(wrong).toMatchObject({ code: 'invalid_credentials' });
    expect(`${String(wrong)}${JSON.stringify(wrong)}`).not.toMatch(/example\.com|Otra-Clave|detalle del servidor/);
    cognito.setOffline(true);
    await expect(auth.login({ role: 'caregiver', email: EMAIL, password: PASSWORD })).rejects.toMatchObject({ code: 'network' });
    expect(auth.getState()).toMatchObject({ status: 'signedOut', reason: null });
    expect(tokenKeys(disk)).toEqual([]);
  });

  it('con una sesión abierta pide cerrar antes', async () => {
    const { auth } = await signedInElder();
    await expect(auth.login({ role: 'caregiver', email: EMAIL, password: PASSWORD })).rejects.toMatchObject({ code: 'already_signed_in' });
    expect(auth.getState()).toMatchObject({ role: 'elder' });
  });

  it('sin servidor configurado lo dice', async () => {
    const { disk } = setup();
    const auth = createAuthService({ config: null, keys: { getItem: async (k) => disk.get(k) ?? null, setItem: async () => undefined, removeItem: async () => undefined } });
    await expect(auth.login({ role: 'caregiver', email: EMAIL, password: PASSWORD })).rejects.toMatchObject({ code: 'not_configured' });
  });
});

describe('primer inicio del adulto mayor (NEW_PASSWORD_REQUIRED)', () => {
  async function pending() {
    const s = setup();
    s.cognito.addUser(USERNAME, ELDER, PASSWORD, true);
    const auth = s.open();
    await expect(auth.login({ role: 'elder', loginId: LOGIN_ID, password: PASSWORD })).resolves.toBe('newPasswordRequired');
    return { ...s, auth };
  }

  it('crea la contraseña y queda dentro', async () => {
    const { auth, disk } = await pending();
    expect(auth.getState()).toMatchObject({ status: 'newPasswordRequired', role: 'elder' });
    expect(disk.size).toBe(0);
    await auth.completeNewPassword('Nueva-Clave-1');
    expect(auth.getState()).toMatchObject({ status: 'signedIn', role: 'elder' });
    expect(JSON.stringify([...disk])).not.toContain('Nueva-Clave-1');
  });

  it('una contraseña débil deja intentar otra sin volver a entrar', async () => {
    const { auth } = await pending();
    await expect(auth.completeNewPassword('corta')).rejects.toMatchObject({ code: 'invalid_new_password' });
    await auth.completeNewPassword('Nueva-Clave-1');
    expect(auth.getState().status).toBe('signedIn');
  });

  it('pasados los 3 minutos hay que entrar de nuevo', async () => {
    const { auth } = await pending();
    offset = 3 * 60_000 + 1;
    await expect(auth.completeNewPassword('Nueva-Clave-1')).rejects.toMatchObject({ code: 'challenge_expired' });
    expect(auth.getState()).toEqual({ status: 'signedOut', role: 'elder', reason: null });
  });

  it('sin red, el reto sigue pendiente', async () => {
    const { auth, cognito } = await pending();
    cognito.setOffline(true);
    await expect(auth.completeNewPassword('Nueva-Clave-1')).rejects.toMatchObject({ code: 'network' });
    cognito.setOffline(false);
    await auth.completeNewPassword('Nueva-Clave-1');
    expect(auth.getState().status).toBe('signedIn');
  });
});

describe('renovación con rotación', () => {
  it('renueva con GetTokensFromRefreshToken y guarda el refresh nuevo', async () => {
    const { auth, cognito, disk } = await signedInElder();
    const before = disk.get('buddy.auth.elder.refreshToken');
    await expect(auth.refreshSession()).resolves.toMatchObject({ status: 'signedIn' });
    expect(disk.get('buddy.auth.elder.refreshToken')).not.toBe(before);
    expect(cognito.count('GetTokensFromRefreshToken')).toBe(1);
    expect(cognito.calls.some((c) => c.body.AuthFlow === 'REFRESH_TOKEN_AUTH')).toBe(false);
  });

  it('muchas peticiones a la vez con el token vencido rotan una sola vez', async () => {
    const { auth, cognito } = await signedInElder();
    offset = 61 * 60_000;
    const all = await Promise.all([auth.getAccessToken(), auth.getAccessToken(), auth.refreshSession(), auth.getAccessToken()]);
    expect(all[0]).toBe(all[1]);
    // `refreshSession` fuerza una renovación propia, pero nunca a la vez: cada una parte del último refresh emitido.
    const used = cognito.calls.filter((c) => c.operation === 'GetTokensFromRefreshToken').map((c) => c.body.RefreshToken);
    expect(new Set(used).size).toBe(used.length);
    expect(used.length).toBeLessThanOrEqual(2);
  });

  // La carrera que justifica la cola: una lectura ya tiene el refresh viejo y se queda esperando al llavero mientras otra
  // termina de rotar. Sin la cola, la primera manda el viejo, Cognito anula el nuevo y la sesión muere en la siguiente.
  it('una lectura lenta que se cruza con una renovación no reutiliza el refresh viejo', async () => {
    const { auth, cognito, slow } = await signedInElder();
    const token = await auth.getAccessToken();
    let pending = true;
    slow.read = (key) => {
      if (!pending || !key.endsWith('.clockDrift')) return 0;
      pending = false;
      return 300;
    };
    await Promise.all([auth.getAccessToken(token), auth.getAccessToken(token)]);
    const used = cognito.calls.filter((c) => c.operation === 'GetTokensFromRefreshToken').map((c) => c.body.RefreshToken);
    expect(used).toHaveLength(1);
    offset = 2 * 60_000; // pasada la gracia, la sesión sigue viva
    await expect(auth.refreshSession()).resolves.toMatchObject({ status: 'signedIn' });
  });

  it('un token rechazado que ya fue cambiado no rota otra vez', async () => {
    const { auth, cognito } = await signedInElder();
    const old = await auth.getAccessToken();
    const [a, b] = await Promise.all([auth.getAccessToken(old), auth.getAccessToken(old)]);
    expect(a).not.toBe(old);
    expect(b).toBe(a);
    expect(cognito.count('GetTokensFromRefreshToken')).toBe(1);
  });

  it('si se pierde la respuesta de una rotación, el reintento dentro de la gracia recupera la sesión', async () => {
    const { auth, cognito, disk } = await signedInElder();
    const before = disk.get('buddy.auth.elder.refreshToken');
    const serve = jest.mocked(fetch).getMockImplementation()!;
    jest.mocked(fetch).mockImplementationOnce(async (url, init) => {
      await serve(url, init);
      throw new TypeError('Network request failed');
    });
    await auth.refreshSession();
    expect(cognito.calls.filter((c) => c.body.RefreshToken === before)).toHaveLength(2);
    await expect(auth.refreshSession()).resolves.toMatchObject({ status: 'signedIn' });
  });

  it('sin red o con el teléfono bloqueado la sesión no se pierde', async () => {
    const { auth, cognito, disk, broken } = await signedInElder();
    const saved = [...disk];
    cognito.setOffline(true);
    await expect(auth.refreshSession()).rejects.toMatchObject({ code: 'network' });
    cognito.setOffline(false);
    broken.read = true;
    await expect(auth.getAccessToken()).rejects.toMatchObject({ code: 'storage' });
    broken.read = false;
    expect([...disk]).toEqual(saved);
    expect(auth.getState().status).toBe('signedIn');
    broken.write = true;
    await expect(auth.refreshSession()).rejects.toMatchObject({ code: 'storage' });
    broken.write = false;
    await expect(auth.refreshSession()).resolves.toMatchObject({ status: 'signedIn' });
  });
});

describe('fin de la sesión', () => {
  it('a los 365 días termina con "expired", aunque se haya renovado a menudo', async () => {
    const { auth, disk } = await signedInElder();
    for (const days of [100, 200, 300, 364]) {
      offset = days * DAY;
      await expect(auth.refreshSession()).resolves.toMatchObject({ status: 'signedIn' });
    }
    offset = 365 * DAY;
    await expect(auth.getAccessToken()).rejects.toMatchObject({ code: 'no_session' });
    expect(auth.getState()).toEqual({ status: 'signedOut', role: 'elder', reason: 'expired' });
    expect(disk.size).toBe(0);
  });

  it('el reloj adelantado del teléfono no cierra la sesión por sí solo: decide el servidor', async () => {
    const { auth, open } = await signedInElder();
    offset = 400 * DAY;
    const reopened = open();
    await reopened.ready();
    expect(reopened.getState()).toMatchObject({ status: 'signedIn' });
    expect(auth.getState().status).toBe('signedIn');
  });

  it('si el cuidador genera otra contraseña temporal, termina con "revoked"', async () => {
    const { auth, cognito, disk } = await signedInElder();
    cognito.revokeAll();
    await expect(auth.refreshSession()).resolves.toEqual({ status: 'signedOut', role: 'elder', reason: 'revoked' });
    expect(disk.size).toBe(0);
  });

  it('cerrar sesión borra todo y anula el refresh; sin red también cierra', async () => {
    const a = await signedInElder();
    const refresh = a.disk.get('buddy.auth.elder.refreshToken');
    await a.auth.signOut();
    expect(a.auth.getState()).toEqual({ status: 'signedOut', role: 'elder', reason: 'logout' });
    expect(a.disk.size).toBe(0);
    expect(a.cognito.calls.at(-1)).toMatchObject({ operation: 'RevokeToken', body: { Token: refresh } });

    const b = await signedInElder();
    b.cognito.setOffline(true);
    await b.auth.signOut();
    expect(b.disk.size).toBe(0);
    expect(b.auth.getState().status).toBe('signedOut');
  });
});

describe('recuperar la contraseña', () => {
  async function signedInCaregiver() {
    const s = setup();
    s.cognito.addUser(EMAIL, CAREGIVER, PASSWORD);
    const auth = s.open();
    await auth.login({ role: 'caregiver', email: EMAIL, password: PASSWORD });
    return { ...s, auth };
  }

  it('no delata si el correo existe', async () => {
    const { open } = setup();
    await expect(open().forgotPassword('nadie@example.com')).resolves.toBeUndefined();
  });

  it('con un código equivocado no cambia nada', async () => {
    const { auth } = await signedInCaregiver();
    await expect(auth.confirmForgotPassword(EMAIL, '000000', 'Nueva-Clave-9')).rejects.toMatchObject({ code: 'invalid_code' });
    expect(auth.getState().status).toBe('signedIn');
  });

  it('con la contraseña nueva cierra TODAS las sesiones, también la de otro celular, y termina sin sesión', async () => {
    const { auth, cognito, disk, open } = await signedInCaregiver();
    // Otro celular con la misma cuenta: su propio llavero, el mismo servidor.
    const otherDisk = new Map<string, string>();
    const other = createAuthService({ config, keys: { getItem: async (k) => otherDisk.get(k) ?? null, setItem: async (k, v) => void otherDisk.set(k, v), removeItem: async (k) => void otherDisk.delete(k) } });
    await other.login({ role: 'caregiver', email: EMAIL, password: PASSWORD });
    await auth.confirmForgotPassword(EMAIL, '123456', 'Nueva-Clave-9');
    expect(cognito.count('GlobalSignOut')).toBe(1);
    expect(auth.getState()).toMatchObject({ status: 'signedOut' });
    expect(tokenKeys(disk)).toEqual([]);
    await expect(other.refreshSession()).resolves.toMatchObject({ status: 'signedOut' });
    // La nueva sirve; la vieja ya no.
    await expect(open().login({ role: 'caregiver', email: EMAIL, password: 'Nueva-Clave-9' })).resolves.toBe('signedIn');
  });
});

describe('al abrir la app', () => {
  it('recupera la sesión sin usar la red', async () => {
    const { cognito, open } = await signedInElder();
    const before = cognito.calls.length;
    const auth = open();
    expect(auth.getState()).toEqual({ status: 'loading' });
    await auth.ready();
    expect(auth.getState()).toMatchObject({ status: 'signedIn', role: 'elder' });
    expect(cognito.calls).toHaveLength(before);
  });

  it('si el almacenamiento falla dice "unavailable", no "sin sesión", y se recupera al reintentar', async () => {
    const { broken, open } = await signedInElder();
    const auth = open();
    broken.read = true;
    await auth.ready();
    expect(auth.getState()).toEqual({ status: 'unavailable' });
    await expect(auth.login({ role: 'elder', loginId: LOGIN_ID, password: PASSWORD })).rejects.toMatchObject({ code: 'storage' });
    broken.read = false;
    await expect(auth.refreshSession()).resolves.toMatchObject({ status: 'signedIn' });
  });
});
