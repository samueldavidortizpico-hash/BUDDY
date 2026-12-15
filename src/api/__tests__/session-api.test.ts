/** `@/auth` y `@/api` tal como los usan las pantallas, contra un Cognito y una API simulados. Datos ficticios [PRUEBA]. */
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { fakeCognito } from '@/testing/fake-cognito';

jest.mock('@/config/env', () => ({
  BACKEND_CONFIG: {
    backend: 'aws',
    problems: [],
    aws: { region: 'us-east-2', apiBaseUrl: 'https://api.prueba.invalid', userPoolId: 'us-east-2_PRUEBA', clientIds: { caregiver: 'cuidador', elder: 'mayor' } },
  },
}));

// Cada "instalación" recarga los módulos: comparten React (para los hooks) y el disco seguro.
const mockDisk = new Map<string, string>();
const mockReact = jest.requireActual<object>('react');
jest.mock('react', () => mockReact);
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  getItemAsync: async (k: string) => mockDisk.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockDisk.set(k, v),
  deleteItemAsync: async (k: string) => void mockDisk.delete(k),
}));

type Handler = (call: { route: string; token: string; body: unknown }) => Response | Promise<Response>;
const store = mockDisk;
const LOGIN_ID = 'abc0123xyz';
const PASSWORD = 'Prueba-123';
const EMAIL = 'persona.prueba@example.com';
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });

/** Una "instalación": módulos nuevos, mismo SecureStore. */
function openApp(cognito: ReturnType<typeof fakeCognito>, handler: Handler) {
  const calls: { route: string; token: string; body: unknown }[] = [];
  jest.mocked(fetch).mockImplementation(async (input, init) => {
    const mine = await cognito.respond(String(input), init);
    if (mine) return mine;
    const call = {
      route: `${init?.method} ${String(input).replace('https://api.prueba.invalid', '')}`,
      token: (new Headers(init?.headers).get('authorization') ?? '').replace('Bearer ', ''),
      body: init?.body ? (JSON.parse(String(init.body)) as unknown) : null,
    };
    calls.push(call);
    return handler(call);
  });
  jest.resetModules();
  const auth = jest.requireActual<typeof import('@/auth')>('@/auth');
  const api = jest.requireActual<typeof import('@/api')>('@/api');
  return { auth, api, calls, devices: () => calls.filter((c) => c.route.includes('/devices/')).map((c) => c.route.split(' ')[0]) };
}
function cognitoWithUsers() {
  const cognito = fakeCognito({ poolId: 'us-east-2_PRUEBA', refreshDays: { cuidador: 30, mayor: 365 } });
  cognito.addUser(`${LOGIN_ID}@elder.buddy.invalid`, 'mayor', PASSWORD);
  cognito.addUser(EMAIL, 'cuidador', PASSWORD);
  return cognito;
}
const asElder = { role: 'elder', loginId: LOGIN_ID, password: PASSWORD } as const;
const asCaregiver = { role: 'caregiver', email: EMAIL, password: PASSWORD } as const;
const me = { userId: 'u-1', role: 'CAREGIVER', displayName: '[PRUEBA] Ana', locale: 'es', timeZone: 'America/Bogota', links: [{ otherUserId: 'u-2', direction: 'CARES_FOR', status: 'ACTIVE', isPrimary: true, linkRole: 'ROL_FUTURO' }] };

beforeEach(() => store.clear());
afterEach(() => jest.restoreAllMocks());

it('dos peticiones a la vez con 401 rotan el refresh una sola vez y las dos terminan bien', async () => {
  const cognito = cognitoWithUsers();
  let rejected = '';
  const { auth, api, calls } = openApp(cognito, ({ token }) => {
    rejected ||= token;
    return token === rejected ? json(401, { message: 'Unauthorized' }) : json(200, me);
  });
  await auth.login(asCaregiver);
  const results = await Promise.all([api.getMe(), api.getMe()]);
  expect(results.map((r) => r.status)).toEqual(['ready', 'ready']);
  expect(cognito.count('GetTokensFromRefreshToken')).toBe(1);
  expect(calls).toHaveLength(4);
  await expect(auth.refreshSession()).resolves.toMatchObject({ status: 'signedIn' });
});

describe('getMe', () => {
  it('lee el perfil; un rol de vínculo que esta versión no conoce queda sin permisos', async () => {
    const { auth, api } = openApp(cognitoWithUsers(), () => json(200, me));
    await auth.login(asCaregiver);
    await expect(api.getMe()).resolves.toEqual({ status: 'ready', me: { ...me, links: [{ ...me.links[0], linkRole: null }] } });
  });

  it('activeDevice: distingue otro celular, ninguno y que el servidor no lo diga; mal formado no se adivina', async () => {
    let activeDevice: unknown = { deviceId: 'd-1', registeredAt: '2026-12-13T15:00:00.000Z' };
    const { auth, api } = openApp(cognitoWithUsers(), () => json(200, { ...me, role: 'ELDER', links: [], activeDevice }));
    await auth.login(asElder);
    const read = async () => {
      const result = await api.getMe();
      return result.status === 'ready' ? result.me.activeDevice : 'sin perfil';
    };
    await expect(read()).resolves.toEqual({ deviceId: 'd-1' });
    activeDevice = null;
    await expect(read()).resolves.toBeNull();
    activeDevice = undefined;
    await expect(read()).resolves.toBeUndefined();
    activeDevice = { deviceId: 7 };
    await expect(read()).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });

  it('el cuidador sin perfil no es un error: sigue a crearlo', async () => {
    let created = false;
    const { auth, api, calls } = openApp(cognitoWithUsers(), ({ route }) => {
      if (route === 'PUT /me') created = true;
      return created ? json(200, me) : json(403, { code: 'PROFILE_NOT_FOUND', message: '', requestId: 'r' });
    });
    await auth.login(asCaregiver);
    await expect(api.getMe()).resolves.toEqual({ status: 'no_profile' });
    await expect(api.putMe({ displayName: '[PRUEBA] Ana', timeZone: 'America/Bogota' })).resolves.not.toHaveProperty('links');
    expect(calls.at(-1)).toMatchObject({ route: 'PUT /me', body: { displayName: '[PRUEBA] Ana', timeZone: 'America/Bogota' } });
  });

  it('si la cuenta es del otro rol, cierra la sesión y lo dice', async () => {
    const { auth, api } = openApp(cognitoWithUsers(), () => json(403, { code: 'ROLE_NOT_ALLOWED', message: '', requestId: 'r' }));
    await auth.login(asCaregiver);
    const { result } = await renderHook(() => auth.useSession());
    await act(async () => {
      await expect(api.getMe()).rejects.toMatchObject({ code: 'ROLE_NOT_ALLOWED' });
    });
    expect(result.current).toEqual({ status: 'signedOut', role: 'caregiver', reason: 'wrong_role' });
  });
});

describe('este celular', () => {
  it('el cuidador lo actualiza en cada apertura, siempre con el mismo id', async () => {
    const { auth, api, calls, devices } = openApp(cognitoWithUsers(), () => json(204));
    await auth.login(asCaregiver);
    await Promise.all([api.registerDevice(), api.registerDevice()]);
    expect(devices()).toEqual(['PUT', 'PUT']);
    expect(calls[0].route).toBe(calls[1].route);
    expect(calls[0].route).toMatch(/^PUT \/devices\/[0-9a-f-]{36}$/);
    expect(calls[0].body).toMatchObject({ expoPushToken: 'ExponentPushToken[PRUEBA]', platform: 'ios' });
  });

  it('sin permiso de avisos no registra nada ni lo pide', async () => {
    const { auth, api, calls } = openApp(cognitoWithUsers(), () => json(204));
    await auth.login(asCaregiver);
    const notifications = jest.requireMock<{ getPermissionsAsync: jest.Mock; requestPermissionsAsync: jest.Mock }>('expo-notifications');
    notifications.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
    await expect(api.registerDevice()).resolves.toBe('no_permission');
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('un solo celular por adulto mayor: el desplazado no le quita los avisos al nuevo al volver a abrir la app', async () => {
    const cognito = cognitoWithUsers();
    let active = ''; // lo que hace el servidor: registrar uno borra el otro
    const server: Handler = ({ route }) => {
      const [method, path] = route.split(' ');
      if (method === 'PUT') active = path;
      return json(204);
    };
    const viejo = openApp(cognito, server);
    await viejo.auth.login(asElder);
    await expect(viejo.api.registerDevice()).resolves.toBe('registered');
    const diskViejo = [...store];
    const idViejo = active;

    store.clear();
    const nuevo = openApp(cognito, server);
    await nuevo.auth.login(asElder);
    await nuevo.api.registerDevice();
    const idNuevo = active;
    expect(idNuevo).not.toBe(idViejo);

    store.clear();
    diskViejo.forEach(([k, v]) => store.set(k, v));
    const reabierto = openApp(cognito, server);
    await expect(reabierto.api.registerDevice()).resolves.toBe('already_registered');
    expect(active).toBe(idNuevo);
    await expect(reabierto.api.registerDevice({ takeOver: true })).resolves.toBe('registered');
    expect(active).toBe(idViejo);
  });
});

it('avisa después de cada escritura, también si falla; leer o registrar el celular no cuenta', async () => {
  let online = true;
  const { auth, api } = openApp(cognitoWithUsers(), ({ route }) => (online ? json(route.startsWith('GET') ? 200 : 204, route.startsWith('GET') ? me : undefined) : Promise.reject(new TypeError('Network request failed'))));
  await auth.login(asCaregiver);
  const changed = jest.fn();
  const off = api.onWrite(changed);
  await api.getMe();
  await api.registerDevice();
  expect(changed).not.toHaveBeenCalled();
  await api.deleteMedication('e-1', 'm-1');
  expect(changed).toHaveBeenCalledTimes(1);
  online = false;
  await expect(api.deleteSchedule('e-1', 'm-1', 's-1')).rejects.toMatchObject({ code: 'NETWORK' });
  expect(changed).toHaveBeenCalledTimes(2);
  off();
  await api.deleteMedication('e-1', 'm-1').catch(() => undefined);
  expect(changed).toHaveBeenCalledTimes(2);
});

describe('logout', () => {
  it('desregistra el celular con el token todavía válido y después borra los tokens', async () => {
    const { auth, api, devices } = openApp(cognitoWithUsers(), () => json(204));
    await auth.login(asElder);
    await api.registerDevice();
    await expect(auth.logout()).resolves.toEqual({ deviceUnregistered: true });
    expect(devices()).toEqual(['PUT', 'DELETE']);
    expect([...store.keys()]).toEqual(['buddy.device.id']);
    await auth.login(asElder);
    await expect(api.registerDevice()).resolves.toBe('registered'); // sesión nueva: se registra otra vez
  });

  it('sin red cierra igual y avisa de que el celular quedó registrado', async () => {
    const cognito = cognitoWithUsers();
    const { auth, api } = openApp(cognito, () => Promise.reject(new TypeError('Network request failed')));
    await auth.login(asElder);
    cognito.setOffline(true);
    await expect(auth.logout()).resolves.toEqual({ deviceUnregistered: false });
    expect([...store.keys()].filter((k) => k.startsWith('buddy.auth'))).toEqual([]);
    await expect(api.getMe()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('sin sesión no hace nada', async () => {
    const { auth, calls } = openApp(cognitoWithUsers(), () => json(204));
    await expect(auth.logout()).resolves.toEqual({ deviceUnregistered: true });
    expect(calls).toHaveLength(0);
  });
});

it('useSession carga la sesión guardada sin proveedor', async () => {
  const cognito = cognitoWithUsers();
  await openApp(cognito, () => json(204)).auth.login(asElder);
  const { auth } = openApp(cognito, () => json(204));
  const { result } = await renderHook(() => auth.useSession());
  await waitFor(() => expect(result.current).toMatchObject({ status: 'signedIn', role: 'elder' }));
});

it('nada de la sesión ni de la API escribe en la consola', async () => {
  const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => jest.spyOn(console, m).mockImplementation(() => undefined));
  const { auth, api } = openApp(cognitoWithUsers(), () => json(500, { code: 'INTERNAL' }));
  await auth.login(asElder);
  await api.getMe().catch(() => undefined);
  await api.registerDevice().catch(() => undefined);
  await auth.refreshSession();
  await auth.logout();
  spies.forEach((s) => expect(s).not.toHaveBeenCalled());
});
