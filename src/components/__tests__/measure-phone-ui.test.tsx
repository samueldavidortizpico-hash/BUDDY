/** Peso, estatura y teléfono con país. Datos ficticios [PRUEBA]. */
import { render, screen, userEvent } from '@testing-library/react-native';
import { useState } from 'react';

import { useUnits } from '@/state/units';
import { RenderProviders } from '@/testing/render-fixtures';

import { MeasureField } from '../measure-field';
import { PhoneField } from '../phone-field';

jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default);

const saved = jest.fn();
function Weight({ start }: { start: number | null }) {
  const [v, set] = useState(start);
  return <MeasureField kind="weight" label="Peso" value={v} onChange={(x) => { saved(x); set(x); }} />;
}
function Phone() {
  const [v, set] = useState('');
  return <PhoneField label="Teléfono" value={v} onChange={(x) => { saved(x); set(x); }} />;
}
beforeEach(() => {
  saved.mockClear();
  useUnits.setState({ weight: 'kg', height: 'cm' });
});

it('el peso no se inventa: abrir la rueda no guarda nada hasta tocar Guardar', async () => {
  const user = userEvent.setup();
  await render(<Weight start={null} />, { wrapper: RenderProviders });
  await user.press(screen.getByRole('button', { name: 'Peso: Sin registrar' }));
  expect(saved).not.toHaveBeenCalled();
  await user.press(screen.getByRole('button', { name: 'Subir uno' }));
  await user.press(screen.getByRole('button', { name: 'Guardar' }));
  expect(saved).toHaveBeenCalledWith(66);
  expect(await screen.findByRole('button', { name: 'Peso: 66 kg' })).toBeTruthy();
});

it('en libras se guarda en kilos y se sigue viendo en libras', async () => {
  const user = userEvent.setup();
  await render(<Weight start={68} />, { wrapper: RenderProviders });
  await user.press(screen.getByRole('button', { name: 'Peso: 68 kg' }));
  await user.press(screen.getByRole('tab', { name: 'Libras' }));
  await user.press(screen.getByRole('button', { name: 'Bajar uno' }));
  await user.press(screen.getByRole('button', { name: 'Guardar' }));
  expect(saved).toHaveBeenCalledWith(67.6);
  expect(await screen.findByRole('button', { name: 'Peso: 149 lb' })).toBeTruthy();
});

it('el teléfono de otro país se guarda con su código', async () => {
  const user = userEvent.setup();
  await render(<Phone />, { wrapper: RenderProviders });
  await user.press(screen.getByRole('button', { name: 'País del teléfono: Colombia, +57' }));
  await user.press(screen.getByRole('radio', { name: 'España, +34' }));
  await user.type(screen.getByLabelText('Teléfono'), '612345678');
  expect(saved).toHaveBeenLastCalledWith('+34612345678');
});
