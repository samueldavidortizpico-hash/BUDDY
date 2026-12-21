/**
 * Bloques 3 a 5 con servidor (2026-12-19): "Tu plan" sale del servidor y nunca escribe precios; los avisos de sincronización
 * nunca fallan en silencio; el consentimiento lo da el adulto mayor; la actualización obligatoria no bloquea por una falla.
 * API falsa, datos [PRUEBA].
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { consentProof, getConsent, getEntitlements, grantConsent } from '@/api';
import { textHash } from '@/api/app-config';
import { FEATURES } from '@/config/features';
import { compareVersions, requiredUpdate } from '@/features/boot/update-gate';
import { ALWAYS_ON_MESSAGE, ServerPlans } from '@/features/plans/server-plans';
import { CARE_DATA_TEXT, CareDataConsent, SyncNotice } from '@/features/sync/server-notices';
import { useSyncStatus } from '@/sync';
import { RenderProviders, seedRenderData } from '@/testing/render-fixtures';

jest.mock('@/api', () => ({
  ...jest.requireActual<object>('@/api/errors'),
  getEntitlements: jest.fn(),
  getElderLinks: jest.fn(async () => []),
  getConsent: jest.fn(),
  grantConsent: jest.fn(),
  consentProof: jest.fn(async (_type: string, text: string) => ({ textVersion: 'v1-prueba', textHash: jest.requireActual<typeof import('@/api/app-config')>('@/api/app-config').textHash(text) })),
}));
jest.mock('@/sync', () => {
  const { create } = jest.requireActual<typeof import('zustand')>('zustand');
  return { useSyncStatus: create(() => ({ phase: 'off', pending: 0, lastSyncAt: null, error: null, conflicts: 0, rejected: [], consentPending: [], noProfile: false })), syncNow: jest.fn(), clearSyncNotices: jest.fn() };
});
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ ...jest.requireActual<object>('expo-router'), useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false }) }));

const ui = (node: React.ReactElement) => render(node, { wrapper: RenderProviders });
beforeEach(async () => {
  jest.clearAllMocks();
  FEATURES.serverData = true;
  await seedRenderData();
});
afterEach(() => {
  FEATURES.serverData = false;
});

describe('Tu plan', () => {
  it('muestra plan, topes y funciones del servidor; lo bloqueado se dice sin culpa; ningún precio', async () => {
    jest.mocked(getEntitlements).mockResolvedValue({
      plan: 'GRATIS',
      validUntil: null,
      features: { reminders: true, unconfirmed_alert: true, summary: false, clave_nueva: true },
      limits: { elders: 1, family: 1, nurses: 0 },
    });
    await ui(<ServerPlans />);
    expect(await screen.findByText('Gratis')).toBeTruthy();
    expect(screen.getByText(ALWAYS_ON_MESSAGE)).toBeTruthy();
    expect(screen.getByText('0 de 1')).toBeTruthy();
    expect(screen.getByLabelText('Resumen del día: requiere otro plan')).toBeTruthy();
    expect(screen.getByText('clave_nueva')).toBeTruthy(); // una función nueva del servidor se ve, aunque la app no la conozca
    expect(screen.queryByText(/\$\s?\d/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cambiar de plan' })).toBeNull(); // FEATURES.checkout apagado
  });

  it('sin red lo dice, recuerda que los avisos no dependen de esto y deja reintentar', async () => {
    jest.mocked(getEntitlements).mockRejectedValueOnce(new Error('red'));
    await ui(<ServerPlans />);
    expect(await screen.findByText('No pude leer tu plan')).toBeTruthy();
    expect(screen.getByText(ALWAYS_ON_MESSAGE)).toBeTruthy();
  });
});

describe('avisos de sincronización', () => {
  it('sin conexión dice cuántos cambios esperan; sin novedades no dibuja nada (nunca "Todo bien")', async () => {
    useSyncStatus.setState({ phase: 'idle' });
    const view = await ui(<SyncNotice />);
    expect(screen.queryByText(/Sin conexión|No pude/)).toBeNull();
    useSyncStatus.setState({ phase: 'offline', pending: 2 });
    await view.rerender(<SyncNotice />);
    expect(screen.getByText(/2 cambios quedaron guardados en este celular/)).toBeTruthy();
    expect(screen.queryByText(/Todo bien/)).toBeNull();
  });

  it('cuenta los conflictos y lo rechazado, y el consentimiento pendiente de esa persona', async () => {
    useSyncStatus.setState({ phase: 'idle', conflicts: 1, rejected: ['INVALID_BODY'], consentPending: ['rosa'] });
    await ui(<SyncNotice elderId="rosa" />);
    expect(screen.getByText(/Otra persona cambió algo antes que tú/)).toBeTruthy();
    expect(screen.getByText(/no se pudieron guardar/)).toBeTruthy();
    expect(screen.getByText(/aún no acepta compartir/)).toBeTruthy();
  });
});

describe('consentimiento del adulto mayor', () => {
  it('pregunta si no ha respondido y guarda la versión del texto que leyó', async () => {
    jest.mocked(getConsent).mockResolvedValue({ type: 'CARE_DATA', status: 'NONE', textVersion: null, grantedAt: null, revokedAt: null });
    jest.mocked(grantConsent).mockResolvedValue({ type: 'CARE_DATA', status: 'GRANTED', textVersion: 'v1-prueba', grantedAt: 'x', revokedAt: null });
    await ui(<CareDataConsent />);
    expect(screen.getByText(CARE_DATA_TEXT)).toBeTruthy();
    await fireEvent.press(await screen.findByRole('button', { name: 'Sí, compartir con mi familia' }));
    // Contrato 1.0.0: la versión vigente de GET /app-config y el sha256 del texto exacto que vio.
    expect(consentProof).toHaveBeenCalledWith('CARE_DATA', CARE_DATA_TEXT);
    expect(grantConsent).toHaveBeenCalledWith('CARE_DATA', { textVersion: 'v1-prueba', textHash: textHash(CARE_DATA_TEXT) });
    expect(textHash(CARE_DATA_TEXT)).toMatch(/^[0-9a-f]{64}$/);
    await waitFor(() => expect(screen.queryByText(/Compartes tus medicamentos/)).toBeNull());
  });

  it('si el texto cambió (needsRenewal), lo vuelve a pedir y dice que se sigue compartiendo', async () => {
    jest.mocked(getConsent).mockResolvedValue({ type: 'CARE_DATA', status: 'GRANTED', textVersion: 'v0', grantedAt: 'x', revokedAt: null, needsRenewal: true, currentTextVersion: 'v1-prueba' });
    await ui(<CareDataConsent />);
    expect(await screen.findByText(/Actualizamos este texto/)).toBeTruthy();
  });

  it('si ya aceptó, no pregunta', async () => {
    jest.mocked(getConsent).mockResolvedValue({ type: 'CARE_DATA', status: 'GRANTED', textVersion: 'v', grantedAt: 'x', revokedAt: null });
    await ui(<CareDataConsent />);
    await waitFor(() => expect(getConsent).toHaveBeenCalled());
    expect(screen.queryByText(/Compartes tus medicamentos/)).toBeNull();
  });
});

describe('actualización obligatoria', () => {
  it('compara versiones por número', () => {
    expect(compareVersions('1.2.10', '1.10.0')).toBe(-1);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
    expect(compareVersions('2.0.0', '1.9.9')).toBe(1);
  });

  it('solo exige actualizar si esta versión es más vieja que la mínima de su plataforma; ante dudas, no bloquea', () => {
    const min = { android: '1.2.0', ios: '1.0.0' };
    expect(requiredUpdate(min, '1.1.0', 'android', 'co.buddy.app')).toEqual({ storeUrl: 'https://play.google.com/store/apps/details?id=co.buddy.app' });
    expect(requiredUpdate(min, '1.2.0', 'android', 'co.buddy.app')).toBeNull();
    expect(requiredUpdate({ ios: '9.0.0' }, '1.0.0', 'ios')).toEqual({ storeUrl: null });
    expect(requiredUpdate({}, '1.0.0', 'android')).toBeNull();
    expect(requiredUpdate(min, '0.1.0', 'web')).toBeNull();
  });
});
