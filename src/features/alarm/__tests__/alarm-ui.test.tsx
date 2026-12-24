/** Pantalla de alarma y ajustes de la alarma. Datos ficticios [PRUEBA]. */
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { BackHandler, Linking, Platform } from 'react-native';
import * as Kit from 'react-native-notify-kit';

import { db } from '@/infrastructure/local/db';
import * as Api from '@/api';
import { alarmRings, useAlarmStore } from '@/state/alarm';
import { RenderProviders, forceRecord, seedMedication, seedRenderData, testUser } from '@/testing/render-fixtures';

import { AlarmScreen } from '../alarm-screen';
import { AlarmSettings, makerOf, PhoneGuide } from '../alarm-settings';

jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default);

const shown = (Kit as unknown as { __shown: Set<string> }).__shown;
const os = Platform.OS;
beforeEach(() => {
  Platform.OS = 'android';
  shown.clear();
});
afterEach(() => {
  Platform.OS = os;
  jest.restoreAllMocks();
});

const DUE = '2026-12-24T13:00:00.000Z';
async function ringing(showMedName: boolean) {
  const elder = await seedRenderData();
  const med = seedMedication(elder.id);
  db.update('medications', med.id, { description: '[PRUEBA] Redonda y blanca' });
  const dose = db.insert('doses', { medicationId: med.id, date: '2026-12-24', time: '08:00', status: 'pending', snoozedTo: null, snoozeCount: 0, respondedAt: null, answeredBy: null } as never, { userId: testUser.id, elderId: elder.id });
  forceRecord('elders', elder.id, { screen: { ...elder.screen, showMedName } });
  shown.add(`toma|${elder.id}|${DUE}|${dose.id}`);
  await render(<AlarmScreen />, { wrapper: RenderProviders });
  await screen.findByRole('button', { name: 'Abrir BUDDY y confirmar' });
  expect(screen.getByText('Hora de tu medicamento')).toBeTruthy();
  return med;
}

it('por privacidad no dice cuál es; "Abrir BUDDY" la calla y lleva a confirmar', async () => {
  const med = await ringing(false);
  expect(screen.queryByText(med.name)).toBeNull();
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
  await userEvent.setup().press(screen.getByRole('button', { name: 'Abrir BUDDY y confirmar' }));
  await waitFor(() => expect(open).toHaveBeenCalledWith('buddy:///elder'));
  expect(shown.size).toBe(0);
});

it('con el permiso del cuidador muestra nombre y descripción; "Silenciar" la calla y cierra', async () => {
  const med = await ringing(true);
  expect(await screen.findByText(med.name)).toBeTruthy();
  expect(screen.getByText('[PRUEBA] Redonda y blanca')).toBeTruthy();
  const exit = jest.spyOn(BackHandler, 'exitApp').mockImplementation(() => undefined as never);
  await userEvent.setup().press(screen.getByRole('button', { name: 'Silenciar por ahora' }));
  await waitFor(() => expect(exit).toHaveBeenCalled());
  expect(shown.size).toBe(0);
});

it('se elige en lenguaje simple y queda guardado; en iPhone lo dice en vez de ofrecer algo que no hace', async () => {
  const ui = await render(<AlarmSettings />, { wrapper: RenderProviders });
  await userEvent.setup().press(screen.getByRole('radio', { name: /^Suave/ }));
  expect(useAlarmStore.getState().profile).toBe('soft');
  expect(screen.getByRole('radio', { name: /^Suave/ })).toBeChecked();
  useAlarmStore.setState({ profile: 'normal' });
  await ui.unmount();
  Platform.OS = 'ios';
  await render(<AlarmSettings />, { wrapper: RenderProviders });
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.getByText(/solo existe en Android/)).toBeTruthy();
});

it('el cuidador la elige desde su celular solo si el servidor la guarda; si no, le dice dónde', async () => {
  const elder = await seedRenderData();
  const ui = await render(<AlarmSettings elder={elder} />, { wrapper: RenderProviders });
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.getByText(/Por ahora se elige en el celular de/)).toBeTruthy();
  await ui.unmount();
  const patch = jest.spyOn(Api, 'updateElder').mockRejectedValueOnce(new Error('sin red')).mockResolvedValueOnce({} as never);
  await render(<AlarmSettings elder={{ ...elder, remote: { version: 1, alarmProfile: { preset: 'NORMAL', rings: [], caregiverNoticeMin: 28 } } }} />, { wrapper: RenderProviders });
  expect(screen.getByText(/avisa a la familia a los 28 minutos/)).toBeTruthy();
  await userEvent.setup().press(screen.getByRole('radio', { name: /^Suave/ }));
  expect(patch).toHaveBeenCalledWith(elder.id, { alarmProfile: { preset: 'SUAVE' } });
  expect(await screen.findByText(/No se pudo cambiar. Sigue sonando como antes/)).toBeTruthy();
});

it('si la eligió el cuidador, el celular que suena la usa y no deja cambiarla aquí', async () => {
  useAlarmStore.setState({ profile: 'soft', server: { preset: 'INSISTENTE', rings: [{ ringMin: 10, pauseMin: 2 }, { ringMin: 8, pauseMin: 0 }], caregiverNoticeMin: 30 } });
  expect(alarmRings().map((r) => r.at)).toEqual([0, 12, 20]);
  await render(<AlarmSettings />, { wrapper: RenderProviders });
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.getByText(/Así suena en este celular: Insistente/)).toBeTruthy();
  useAlarmStore.setState({ profile: 'normal', server: null });
});

it('la guía dice qué falta y reconoce Samsung y Xiaomi', async () => {
  expect(['samsung', 'Redmi', 'POCO', 'motorola', undefined].map(makerOf)).toEqual(['samsung', 'xiaomi', 'xiaomi', 'other', 'other']);
  jest.mocked(Kit.default.getNotificationSettings).mockResolvedValueOnce({ android: { fullScreenIntent: 0 } } as never);
  await render(<PhoneGuide />, { wrapper: RenderProviders });
  expect(await screen.findByText(/Sin este permiso la alarma suena igual/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Abrir ajustes de batería' })).toBeTruthy();
});
