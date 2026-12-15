/**
 * V1 sin cobro (FEATURES.paidPlans apagado, decisión 2026-12-11): todo incluido y gratis, sin planes a la vista.
 * Aunque quede guardado un plan de prueba "free", nada se bloquea ni lleva a la pantalla de compra.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Buddy from '@/app/(caregiver)/buddy';
import Plus from '@/app/(caregiver)/plus';
import Health from '@/app/(caregiver)/(tabs)/health';
import InviteScreen from '@/app/(caregiver)/settings/invite';
import Settings from '@/app/(caregiver)/settings/index';
import { FEATURES } from '@/config/features';
import { db } from '@/infrastructure/local/db';
import { strings } from '@/i18n';
import { invites } from '@/state/invites';
import { RenderProviders, seedRenderData, testUser } from '@/testing/render-fixtures';

const mockPush = jest.fn();
jest.mock('react-native-purchases', () => ({ __esModule: true, default: {}, LOG_LEVEL: { WARN: 3 } }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    ...jest.requireActual('expo-router'),
    useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn(), canGoBack: () => false }),
    useLocalSearchParams: () => ({}),
    Redirect: ({ href }: { href: string }) => <Text>{`redirect:${href}`}</Text>,
  };
});

const ui = async (node: React.ReactElement) => await render(<RenderProviders>{node}</RenderProviders>);
let elderId: string;
beforeEach(async () => {
  mockPush.mockClear();
  elderId = (await seedRenderData()).id;
  db.setDraft(testUser.id, 'buddyPlan', 'free');
});

describe('V1: todo gratis, sin planes a la vista', () => {
  it('el interruptor está apagado', () => {
    expect(FEATURES.paidPlans).toBe(false);
  });

  it('la pantalla de planes redirige al inicio', async () => {
    await ui(<Plus />);
    expect(screen.getByText('redirect:/')).toBeTruthy();
  });

  it('el chat se abre sin candado', async () => {
    await ui(<Buddy />);
    expect(screen.queryByText(strings.buddy.lockedTitle)).toBeNull();
    expect(screen.queryByText('Ver planes')).toBeNull();
  });

  it('el historial de Salud se abre sin candado ni "Ver planes"', async () => {
    await ui(<Health />);
    await fireEvent.press(screen.getByRole('tab', { name: strings.health.periods.week }));
    expect(screen.queryByText(strings.health.historyLockedTitle)).toBeNull();
    expect(screen.queryByText('Ver planes')).toBeNull();
  });

  it('invitar a otro familiar crea el código, sin pasar por la compra', async () => {
    await render(<InviteScreen />, { wrapper: RenderProviders });
    expect(screen.queryByText('Agregar otro familiar · Incluido en Familiar')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: strings.invite.create }));
    await waitFor(() => expect(invites.list(elderId)).toHaveLength(1));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('Ajustes no muestra la sección Plan', async () => {
    await ui(<Settings />);
    expect(screen.queryByText(strings.settings.sections.plan)).toBeNull();
    expect(screen.getByText(strings.settings.sections.legal)).toBeTruthy();
  });
});
