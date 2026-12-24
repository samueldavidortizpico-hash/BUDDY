/** V2.4 · Problema 11: portada con progreso REAL, aviso si tarda, reintento si falla y revelado al terminar. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { RenderProviders } from '@/testing/render-fixtures';

import { BootScreen } from '../boot-screen';
import { FAIL_TEXT, STAGE_LABEL, START_OVER } from '../stages';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

const none = { appearance: true, fonts: false, data: false, session: false };
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
const ui = async (done: typeof none, onDone = jest.fn(), onRetry = jest.fn()) => await render(<RenderProviders><BootScreen done={done} onDone={onDone} onRetry={onRetry} onStartOver={jest.fn()} /></RenderProviders>);

it('muestra BUDDY, el lema y la tarea real que se está haciendo, con su progreso', async () => {
  await ui(none);
  expect(screen.getByText('BUDDY')).toBeTruthy();
  expect(screen.getByText('Siempre contigo')).toBeTruthy();
  expect(screen.getByText(STAGE_LABEL.fonts)).toBeTruthy();
  expect(screen.getByRole('progressbar').props.accessibilityValue).toMatchObject({ now: 25 });
});

it('avisa si tarda y, si falla, ofrece reintentar', async () => {
  const onRetry = jest.fn();
  await ui(none, jest.fn(), onRetry);
  await act(() => { jest.advanceTimersByTime(4500); });
  expect(screen.getByText(/tardando un poco más/)).toBeTruthy();
  await act(() => { jest.advanceTimersByTime(12_000); });
  await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
  expect(onRetry).toHaveBeenCalled();
});

describe('la base no abre: cada causa con su mensaje y su salida, sin esperar 15 s', () => {
  const open = async (failure: 'key_lost' | 'tampered' | 'unavailable', onStartOver = jest.fn(async () => undefined), onRetry = jest.fn()) => {
    await render(<RenderProviders><BootScreen done={none} failure={failure} onDone={jest.fn()} onRetry={onRetry} onStartOver={onStartOver} /></RenderProviders>);
    return { onStartOver, onRetry };
  };

  it('unavailable: explica y deja reintentar, sin ofrecer empezar de nuevo', async () => {
    const { onRetry } = await open('unavailable');
    expect(screen.getByText(FAIL_TEXT.unavailable)).toBeTruthy();
    expect(screen.queryByRole('button', { name: START_OVER.action })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('datos alterados: deja reintentar y también empezar de nuevo, con la misma confirmación', async () => {
    const { onRetry, onStartOver } = await open('tampered');
    expect(screen.getByText(FAIL_TEXT.tampered)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: START_OVER.action }));
    for (const line of START_OVER.body) expect(screen.getByText(line)).toBeTruthy();
    expect(onStartOver).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: START_OVER.confirm }));
    expect(onStartOver).toHaveBeenCalledTimes(1);
  });

  it('clave perdida: no ofrece reintentar; empezar de nuevo pide confirmación y se puede volver', async () => {
    const { onStartOver } = await open('key_lost');
    expect(screen.getByText(FAIL_TEXT.key_lost)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: START_OVER.action }));
    for (const line of START_OVER.body) expect(screen.getByText(line)).toBeTruthy();
    expect(onStartOver).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: START_OVER.back }));
    expect(screen.getByText(FAIL_TEXT.key_lost)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: START_OVER.action }));
    await fireEvent.press(screen.getByRole('button', { name: START_OVER.confirm }));
    expect(onStartOver).toHaveBeenCalledTimes(1);
  });

  it('si empezar de nuevo falla, lo dice y deja intentarlo otra vez', async () => {
    const { onStartOver } = await open('key_lost', jest.fn(async () => { throw new Error('[PRUEBA]'); }));
    await fireEvent.press(screen.getByRole('button', { name: START_OVER.action }));
    await fireEvent.press(screen.getByRole('button', { name: START_OVER.confirm }));
    expect(screen.getByText(START_OVER.error)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: START_OVER.confirm }));
    expect(onStartOver).toHaveBeenCalledTimes(2);
  });
});

it('al terminar todas las tareas se desvanece y avisa que puede mostrarse la app', async () => {
  const onDone = jest.fn();
  await ui({ appearance: true, fonts: true, data: true, session: true }, onDone);
  await act(() => { jest.advanceTimersByTime(1500); });
  expect(onDone).toHaveBeenCalledTimes(1);
});
