/** Bloque 0 (23-dic-2026): con servidor no quedan botones que solo sirven en local y nada promete lo que no pasa. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import AccountSwitch from '@/app/(caregiver)/account-switch';
import MedicationForm from '@/app/(caregiver)/medication/new';
import Settings from '@/app/(caregiver)/settings';
import SettingsSection from '@/app/(caregiver)/settings/[section]';
import Unlock from '@/app/elder/unlock';
import { FEATURES } from '@/config/features';
import { pushTarget } from '@/features/boot/push-router';
import { db } from '@/infrastructure/local/db';
import { strings } from '@/i18n';
import { enableDemo } from '@/state/demo';
import { sessionActions } from '@/state/session';
import { RenderProviders, seedRenderData, testUser } from '@/testing/render-fixtures';

const mockReplace = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: jest.fn(), replace: mockReplace, back: jest.fn(), canGoBack: () => false }),
  useLocalSearchParams: () => mockParams,
}));

const ui = (node: React.ReactElement) => render(node, { wrapper: RenderProviders });
beforeEach(async () => {
  jest.clearAllMocks();
  mockParams = {};
  FEATURES.serverData = true;
  await seedRenderData();
});
afterEach(() => {
  FEATURES.serverData = false;
});

it.each([
  ['elder', <AccountSwitch key="a" />, 'Cerrar sesión y entrar con su código', /no le llegan tus alertas/],
  ['admin', <Unlock key="b" />, 'Cerrar sesión y entrar con mi correo', /no suenan los recordatorios/],
])('cambiar a %s cierra la sesión, avisa qué deja de llegar y abre su entrada', async (role, node, button, warning) => {
  const signOut = jest.spyOn(sessionActions, 'signOut').mockResolvedValue(undefined);
  await ui(node);
  expect(screen.getByText(warning)).toBeTruthy();
  expect(screen.queryByText(/backend compatible/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: button }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/sign-in', params: { role } }));
  expect(signOut).toHaveBeenCalled();
  signOut.mockRestore();
});

it('con servidor no hay demostración, ni código de recuperación, y nunca se crea una persona de ejemplo', async () => {
  const before = db.list('elders', testUser.id).length;
  enableDemo();
  expect(db.list('elders', testUser.id)).toHaveLength(before);
  mockParams = { section: 'advanced' };
  const view = await ui(<SettingsSection />);
  expect(screen.queryByText(strings.settings.demo)).toBeNull();
  await view.unmount();
  mockParams = { section: 'account' };
  await ui(<SettingsSection />);
  expect(screen.queryByText('Código de recuperación')).toBeNull();
});

it('Cerrar sesión está a la vista en Ajustes', async () => {
  await ui(<Settings />);
  expect(screen.getByRole('button', { name: strings.settings.signOut })).toBeTruthy();
});

it('si falta un dato del medicamento, el error queda junto a Guardar', async () => {
  await ui(<MedicationForm />);
  await fireEvent.press(screen.getByRole('button', { name: strings.meds.save }));
  expect(screen.getAllByText(strings.meds.errors.name).length).toBeGreaterThanOrEqual(2);
  expect(db.list('medications', testUser.id)).toHaveLength(0);
});

it('un aviso de cita abre las citas', () => {
  expect(pushTarget({ type: 'APPOINTMENT', elderId: 'e1' }, 'caregiver')).toEqual({ href: '/routine?seg=appointments', elderId: 'e1' });
  expect(pushTarget({ type: 'APPOINTMENT' }, 'elder')).toEqual({ href: '/elder', elderId: null });
});
