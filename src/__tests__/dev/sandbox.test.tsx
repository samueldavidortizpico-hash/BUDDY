/**
 * Pantalla temporal de pruebas (src/app/dev/sandbox.tsx): el recorrido completo contra un Cognito y una API simulados, y nada
 * secreto fuera de SecureStore. Que el paquete de producción no la trae lo comprueba `npm run check:encryption`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';

import Sandbox from '@/app/dev/sandbox';
import { fakeCognito } from '@/testing/fake-cognito';
import { RenderProviders } from '@/testing/render-fixtures';

jest.mock('@/config/env', () => ({
  BACKEND_CONFIG: {
    backend: 'aws',
    problems: [],
    aws: { region: 'us-east-2', apiBaseUrl: 'https://api.prueba.invalid', userPoolId: 'us-east-2_PRUEBA', clientIds: { caregiver: 'cuidador', elder: 'mayor' } },
  },
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), canGoBack: () => false, replace: jest.fn() }),
  Redirect: ({ href }: { href: string }) => jest.requireActual<typeof import('react')>('react').createElement(jest.requireActual<typeof import('react-native')>('react-native').Text, null, `redirige a ${href}`),
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default);

const EMAIL = 'persona.prueba@example.com';
const CAREGIVER_PASSWORD = 'Clave-cuidador-1';
const LOGIN_ID = 'abc0123xyz';
const TEMPORARY = 'Temporal-secreta-1';
const NEW_PASSWORD = 'Nueva-secreta-2';
const TODAY = '2026-12-13';
const TOMORROW = '2026-12-14';

const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
const error = (status: number, code: string) => json(status, { code, message: 'texto del servidor', requestId: 'r-1' });
const secureStore = (SecureStore as unknown as { __store: Map<string, string> }).__store;

/** Lo justo del servidor para este recorrido. */
function server() {
  const cognito = fakeCognito({ poolId: 'us-east-2_PRUEBA', refreshDays: { cuidador: 30, mayor: 365 } });
  cognito.addUser(EMAIL, 'cuidador', CAREGIVER_PASSWORD);
  const tokens = new Set<string>();
  const routes: string[] = [];
  let profile = false;
  let elderId = '';
  let consent = false;
  let med: object | null = null;
  let sched: { times: string[] } | null = null;
  let status = 'PENDING';
  let conflict = false;

  const occurrence = (localDate: string) => ({
    occId: `${localDate}-o`, medId: 'm', schedId: 's', localDate, localTime: '23:55', dueAt: `${localDate}T23:55:00.000Z`, timeZone: 'America/Bogota',
    name: '[PRUEBA] Pastilla', form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', status: localDate === TODAY ? status : 'PENDING', version: 1, updatedAt: 'x',
    ...(status !== 'PENDING' && localDate === TODAY ? { answeredRole: 'SELF' } : {}),
  });
  function api(method: string, path: string, body: Record<string, unknown>, isElder: boolean): Response {
    if (path === '/me') {
      if (method === 'PUT') profile = true;
      if (!isElder && !profile) return error(403, 'PROFILE_NOT_FOUND');
      const links = elderId && !isElder ? [{ otherUserId: elderId, direction: 'CARES_FOR', status: 'ACTIVE', isPrimary: true, linkRole: 'ADMIN' }] : [];
      return json(200, { userId: 'u', role: isElder ? 'ELDER' : 'CAREGIVER', displayName: isElder ? '[PRUEBA] Persona' : '[PRUEBA] Cuidador', locale: 'es', timeZone: 'America/Bogota', links, ...(isElder ? { activeDevice: null } : {}) });
    }
    if (path === '/elders') {
      elderId = cognito.addUser(`${LOGIN_ID}@elder.buddy.invalid`, 'mayor', TEMPORARY, true).sub;
      return json(201, { elderId, loginId: LOGIN_ID, temporaryPassword: TEMPORARY });
    }
    if (path === '/me/consents/CARE_DATA') {
      if (method === 'PUT') consent = true;
      return json(200, { type: 'CARE_DATA', status: consent ? 'GRANTED' : 'NONE', textVersion: null, grantedAt: null, revokedAt: null });
    }
    if (path.startsWith('/devices/')) return json(204);
    if (path.includes('/schedules/')) {
      sched = { medId: 'm', schedId: 's', version: 1, updatedAt: 'x', ...body } as unknown as { times: string[] };
      return json(200, { ...sched, appliesFrom: TODAY });
    }
    if (path.includes('/medications/')) return json(200, (med = { medId: 'm', version: 1, updatedAt: 'x', ...body }));
    if (path.endsWith('/medications')) return json(200, { configVersion: 1, timeZone: 'America/Bogota', medications: med ? [{ ...med, schedules: sched ? [sched] : [] }] : [] });
    if (path.includes('/occurrences?')) return consent ? json(200, { timeZone: 'America/Bogota', today: TODAY, occurrences: [occurrence(TODAY), occurrence(TOMORROW)] }) : error(403, 'CONSENT_PENDING');
    if (path.includes('/occurrences/')) {
      if (path.includes(TOMORROW)) return error(400, 'OCCURRENCE_FUTURE_DAY');
      if (conflict) {
        status = 'SKIPPED';
        return error(409, 'VERSION_CONFLICT');
      }
      status = String(body.status);
      return json(200, occurrence(TODAY));
    }
    return error(404, 'NOT_FOUND');
  }

  jest.mocked(fetch).mockImplementation(async (input, init) => {
    const mine = await cognito.respond(String(input), init);
    if (mine) {
      for (const t of Object.values(((await mine.clone().json()) as { AuthenticationResult?: object }).AuthenticationResult ?? {})) if (typeof t === 'string' && t.length > 10) tokens.add(t);
      return mine;
    }
    const token = (new Headers(init?.headers).get('authorization') ?? '').replace('Bearer ', '');
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as { client_id: string };
    const path = String(input).replace('https://api.prueba.invalid', '');
    routes.push(`${init?.method} ${path}`);
    return api(init?.method ?? '', path, init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}, claims.client_id === 'mayor');
  });
  return { tokens, routes, setConflict: () => void (conflict = true) };
}

const press = async (label: string) => {
  await waitFor(() => expect(screen.getByRole('button', { name: label })).toBeEnabled());
  await fireEvent.press(screen.getByRole('button', { name: label }));
};
const write = (label: string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);
const see = (text: string | RegExp) => screen.findByText(text);

const env = process.env.EXPO_PUBLIC_DEV_SANDBOX;
const dev = __DEV__;
beforeEach(() => {
  process.env.EXPO_PUBLIC_DEV_SANDBOX = '1';
});
afterEach(() => {
  if (env === undefined) delete process.env.EXPO_PUBLIC_DEV_SANDBOX;
  else process.env.EXPO_PUBLIC_DEV_SANDBOX = env;
  (globalThis as { __DEV__?: boolean }).__DEV__ = dev;
  jest.restoreAllMocks();
});

it('fuera de desarrollo, o sin la variable, se cierra sola', async () => {
  (globalThis as { __DEV__?: boolean }).__DEV__ = false;
  const { unmount } = await render(<Sandbox />, { wrapper: RenderProviders });
  expect(screen.getByText('redirige a /')).toBeTruthy();
  await unmount();
  (globalThis as { __DEV__?: boolean }).__DEV__ = true;
  delete process.env.EXPO_PUBLIC_DEV_SANDBOX;
  await render(<Sandbox />, { wrapper: RenderProviders });
  expect(screen.getByText('redirige a /')).toBeTruthy();
});

it('recorrido completo, sin contraseñas ni tokens en la consola, en el registro ni fuera de SecureStore', async () => {
  const written: string[] = [];
  for (const m of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const) jest.spyOn(console, m).mockImplementation((...args: unknown[]) => void written.push(args.map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')));
  const { tokens, routes, setConflict } = server();
  await render(<Sandbox />, { wrapper: RenderProviders });

  // Cuidador: un intento fallido dice el código y no repite lo escrito; después entra y crea su perfil.
  await see('Sesión: signedOut');
  await write('Correo', EMAIL);
  await write('Contraseña', 'Equivocada-9');
  await press('Entrar');
  await see(/^login: ERROR invalid_credentials/);
  await write('Contraseña', CAREGIVER_PASSWORD);
  await press('Entrar');
  await see('Sesión: signedIn');
  await press('Ver mi perfil (getMe)');
  await press('Crear mi perfil [PRUEBA]');
  await see(/^getMe: CAREGIVER/);

  // Alta del adulto mayor y su medicamento. Las tomas esperan su consentimiento.
  await press('Crear adulto mayor [PRUEBA]');
  await see(`Contraseña temporal: ${TEMPORARY}`);
  await see('Aún no hay medicamentos.');
  await see(/CONSENT_PENDING/);
  await press('Agregar medicamento [PRUEBA]');
  await see('[PRUEBA] Pastilla · ACTIVE · 08:00, 23:55');
  await press('Cerrar sesión');
  await see(/^Sesión: signedOut/);
  expect(screen.queryByText(new RegExp(TEMPORARY))).toBeNull();

  // Adulto mayor: contraseña temporal, contraseña nueva, consentimiento y toma.
  await fireEvent.press(screen.getByRole('tab', { name: 'Adulto mayor' }));
  await write('Código de acceso', LOGIN_ID);
  await write('Contraseña', TEMPORARY);
  await press('Entrar');
  await see('Sesión: newPasswordRequired');
  await write('Contraseña nueva', NEW_PASSWORD);
  await press('Guardar contraseña');
  await see('Sesión: signedIn');
  await press('Aceptar [PRUEBA]');
  await see('Estado: GRANTED');
  await press('Actualizar');
  await see(`${TOMORROW} 23:55 · [PRUEBA] Pastilla`);
  expect(screen.getAllByRole('button', { name: 'Tomada' })).toHaveLength(1); // solo la de hoy; la de mañana no se marca
  await press('Tomada');
  await see('Dijo que la tomó (SELF)');

  // Si aun así se intenta la de mañana, el servidor la rechaza, la pantalla lo explica y nada cambia.
  await press(`Probar rechazo ${TOMORROW} 23:55`);
  await see(/^marcar toma: ERROR Esta toma es de mañana o después/);
  expect(screen.getAllByText(/^Dijo que/)).toHaveLength(1); // solo la de hoy sigue marcada

  // Otra persona respondió antes: se vuelve a leer y se muestra lo actual, sin reenviar.
  setConflict();
  const before = routes.filter((r) => r.startsWith('PUT') && r.includes('/occurrences/')).length;
  await press('Deshacer');
  await see(/^marcar toma: ERROR VERSION_CONFLICT/);
  await see('Dijo que no la tomó (SELF)');
  expect(routes.filter((r) => r.startsWith('PUT') && r.includes('/occurrences/'))).toHaveLength(before + 1);

  // Con la sesión abierta: los tokens están solo en SecureStore, y las contraseñas en ninguna parte.
  const secrets = [CAREGIVER_PASSWORD, 'Equivocada-9', TEMPORARY, NEW_PASSWORD, ...tokens];
  const leaks = (text: string) => secrets.filter((x) => text.includes(x));
  const saved = [...secureStore.values()].join('\n');
  expect(tokens.size).toBeGreaterThanOrEqual(6);
  expect(leaks(saved).length).toBeGreaterThan(0); // control: la búsqueda encuentra los tokens donde sí deben estar
  expect([CAREGIVER_PASSWORD, TEMPORARY, NEW_PASSWORD].filter((x) => saved.includes(x))).toEqual([]);
  expect(leaks(JSON.stringify(screen.toJSON()))).toEqual([]);

  await press('Cerrar sesión');
  await see('Motivo: logout');
  expect([...secureStore.keys()].filter((k) => k.startsWith('buddy.auth'))).toEqual([]);
  const plain = await AsyncStorage.multiGet(await AsyncStorage.getAllKeys());
  expect(leaks(JSON.stringify(plain))).toEqual([]);
  expect(leaks(written.join('\n'))).toEqual([]);
});
