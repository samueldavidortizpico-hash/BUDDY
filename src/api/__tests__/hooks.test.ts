import { act, renderHook, waitFor } from '@testing-library/react-native';

import type { SessionState } from '@/auth';

import { ApiError } from '../errors';
import { useElder, useMedications, useOccurrences } from '../hooks';

let mockSession: SessionState = { status: 'loading' };
const mockGetElder = jest.fn();
const mockGetMedications = jest.fn();
const mockGetOccurrences = jest.fn();
jest.mock('@/auth', () => ({ useSession: () => mockSession }));
jest.mock('../index', () => ({
  getElder: (id: string) => mockGetElder(id) as unknown,
  getMedications: (id: string) => mockGetMedications(id) as unknown,
  getOccurrences: (...args: string[]) => mockGetOccurrences(...args) as unknown,
}));

const as = (userId: string): SessionState => ({ status: 'signedIn', role: 'caregiver', userId, startedAt: 1, expiresAt: 2 });
const rosa = { elderId: 'e-1', displayName: '[PRUEBA] Rosa' };

beforeEach(() => {
  mockGetElder.mockReset();
  mockSession = as('u-1');
});

it('carga, y si una recarga falla conserva lo último y dice que falló', async () => {
  mockGetElder.mockResolvedValueOnce(rosa);
  const { result } = await renderHook(() => useElder('e-1'));
  await waitFor(() => expect(result.current).toMatchObject({ data: rosa, error: null, loading: false }));
  mockGetElder.mockRejectedValueOnce(new ApiError('NETWORK'));
  await act(() => result.current.reload());
  await waitFor(() => expect(result.current).toMatchObject({ data: rosa, loading: false, error: { code: 'NETWORK' } }));
  expect(mockGetElder).toHaveBeenCalledTimes(2);
});

it('sin datos, el error se ve: nunca parece que todo está bien', async () => {
  mockGetElder.mockRejectedValueOnce(new ApiError('CONSENT_PENDING', 403));
  const { result } = await renderHook(() => useElder('e-1'));
  await waitFor(() => expect(result.current).toMatchObject({ data: null, loading: false, error: { code: 'CONSENT_PENDING' } }));
});

it('no pide nada sin sesión y no enseña datos de otra persona ni de otra cuenta', async () => {
  mockSession = { status: 'signedOut', role: null, reason: null };
  const { result, rerender } = await renderHook(({ id }: { id: string }) => useElder(id), { initialProps: { id: 'e-1' } });
  expect(result.current).toMatchObject({ data: null, error: null, loading: false });
  expect(mockGetElder).not.toHaveBeenCalled();

  mockSession = as('u-1');
  mockGetElder.mockResolvedValueOnce(rosa);
  await rerender({ id: 'e-1' });
  await waitFor(() => expect(result.current.data).toEqual(rosa));

  let finish: (v: unknown) => void = () => undefined;
  mockGetElder.mockImplementationOnce(() => new Promise((r) => (finish = r)));
  await rerender({ id: 'e-2' });
  expect(result.current).toMatchObject({ data: null, loading: true });

  mockSession = as('u-2');
  mockGetElder.mockImplementationOnce(() => new Promise(() => undefined));
  await rerender({ id: 'e-2' });
  await act(async () => finish({ elderId: 'e-2' })); // respuesta tardía de la cuenta anterior
  expect(result.current).toMatchObject({ data: null, loading: true });
});

it('useMedications: tras un VERSION_CONFLICT al guardar, reload() trae lo que hay ahora', async () => {
  mockGetMedications.mockResolvedValueOnce({ configVersion: 1 }).mockResolvedValueOnce({ configVersion: 2 });
  const { result } = await renderHook(() => useMedications('e-1'));
  await waitFor(() => expect(result.current).toMatchObject({ data: { configVersion: 1 }, error: null, loading: false }));
  await act(() => result.current.reload());
  await waitFor(() => expect(result.current).toMatchObject({ data: { configVersion: 2 }, loading: false }));
  expect(mockGetMedications.mock.calls).toEqual([['e-1'], ['e-1']]);
});

it('useOccurrences: cambiar de fechas pide las nuevas y no deja las de antes a la vista', async () => {
  mockGetOccurrences.mockResolvedValueOnce({ today: '2026-12-13' }).mockImplementationOnce(() => new Promise(() => undefined));
  const { result, rerender } = await renderHook(({ to }: { to: string }) => useOccurrences('e-1', '2026-12-13', to), { initialProps: { to: '2026-12-13' } });
  await waitFor(() => expect(result.current).toMatchObject({ data: { today: '2026-12-13' }, loading: false }));
  await rerender({ to: '2026-12-19' });
  expect(result.current).toMatchObject({ data: null, loading: true });
  expect(mockGetOccurrences.mock.calls).toEqual([['e-1', '2026-12-13', '2026-12-13'], ['e-1', '2026-12-13', '2026-12-19']]);
});
