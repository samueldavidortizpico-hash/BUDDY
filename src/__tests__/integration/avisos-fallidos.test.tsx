/**
 * R4 (auditoría 2026-12-11): si el celular rechaza el plan de avisos, la pantalla del adulto mayor lo dice con un mensaje
 * propio y deja reintentar. Nunca falla en silencio y nunca habla de emergencia.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ElderScreen } from '@/features/elder/screen';
import { strings } from '@/i18n';
import { applyPlan } from '@/infrastructure/notifications';
import { db } from '@/infrastructure/local/db';
import { notifyLog } from '@/state/care';
import { RenderProviders, seedRenderData, testUser } from '@/testing/render-fixtures';
import { toISODate } from '@/utils/dates';

jest.mock('@/infrastructure/notifications', () => ({ ...jest.requireActual('@/infrastructure/notifications'), applyPlan: jest.fn() }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), canGoBack: () => false, replace: jest.fn() }),
  useIsFocused: () => true,
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({}),
  usePathname: () => '/elder',
  Redirect: () => null,
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

const E = strings.elder;
const apply = applyPlan as jest.Mock;
let elderId: string;
beforeEach(async () => {
  apply.mockReset();
  elderId = (await seedRenderData()).id;
});

describe('avisos que el celular no aceptó', () => {
  it('sin pendientes: el mensaje ocupa la tarjeta y "Intentar de nuevo" vuelve a programar', async () => {
    apply.mockRejectedValueOnce(new Error('sistema')).mockResolvedValue({ state: 'granted', scheduled: 0 });
    await render(<ElderScreen elderId={elderId} />, { wrapper: RenderProviders });
    expect(await screen.findByText(E.scheduleErrorTitle)).toBeTruthy();
    expect(screen.queryByText(E.doneBody)).toBeNull();
    expect(screen.queryByText(/emergencia/i)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: E.scheduleErrorAction }));
    await waitFor(() => expect(apply).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(E.scheduleErrorTitle)).toBeNull());
  });

  it('con una toma pendiente: el aviso va arriba y la toma se sigue confirmando', async () => {
    apply.mockRejectedValue(new Error('sistema'));
    db.insert('medications', { name: 'Losartán [PRUEBA]', activeIngredient: '', strength: '', form: 'tablet', doseAmount: 1, doseUnit: 'unit', schedule: { kind: 'times', times: [new Date().toTimeString().slice(0, 5)], days: [] }, startDate: toISODate(new Date()), endDate: null, instructions: '', purpose: '', description: '', unitsPerPackage: 30, unitsOnHand: 30, refillAlertDays: 3, photoUri: null, paused: false }, { userId: testUser.id, elderId });
    await render(<ElderScreen elderId={elderId} />, { wrapper: RenderProviders });
    expect(await screen.findByText(E.scheduleErrorTitle)).toBeTruthy();
    expect(screen.getByRole('button', { name: E.taken })).toBeTruthy();
  });

  it('la vista previa del administrador no programa ni muestra el aviso', async () => {
    db.setDraft(testUser.id, notifyLog.key(elderId), { at: new Date().toISOString(), state: 'error', keys: [] });
    await render(<ElderScreen elderId={elderId} preview />, { wrapper: RenderProviders });
    expect(apply).not.toHaveBeenCalled();
    expect(screen.queryByText(E.scheduleErrorTitle)).toBeNull();
  });
});
