/**
 * Contrato 1.1.0 en pantalla: posición a petición, interacciones, consentimientos, precios y resumen del mes. Lo que se vigila: nunca
 * "seguro" sin datos, nunca un precio que no mandó el servidor, y siempre decir qué falta. API falsa, datos [PRUEBA].
 */
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import Interactions from '@/app/(caregiver)/interactions';
import { photoSize } from '@/app/(caregiver)/medication/scan';
import Month from '@/app/(caregiver)/month';
import { ApiError, checkInteractions, consentProof, getAppConfig, getConsent, getLocation, grantConsent, markInteractionCheck, requestLocation, sendMyLocation, type AppConfig, type InteractionCheck } from '@/api';
import { FEATURES } from '@/config/features';
import { monthSummary } from '@/domain/health';
import type { Elder } from '@/domain/types';
import { LocationNotYet, ServerLocation } from '@/features/care/server-location';
import { CONSENT_TEXT, ServerConsent } from '@/features/elder/server-consents';
import { PlanCatalog } from '@/features/plans/plan-catalog';
import { currentFix } from '@/infrastructure/location';
import { db } from '@/infrastructure/local/db';
import { answerLocationRequest } from '@/state/my-location';
import { RenderProviders, forceRecord, seedMedication, seedRenderData, testUser } from '@/testing/render-fixtures';
import { toISODate } from '@/utils/dates';

jest.mock('@/api', () => ({
  ...jest.requireActual<object>('@/api/errors'),
  checkInteractions: jest.fn(), markInteractionCheck: jest.fn(async () => undefined), updateElder: jest.fn(),
  getLocation: jest.fn(), requestLocation: jest.fn(), sendMyLocation: jest.fn(async () => undefined),
  getConsent: jest.fn(), grantConsent: jest.fn(), revokeConsent: jest.fn(async () => undefined), consentProof: jest.fn(async () => ({ textVersion: 'v1', textHash: 'hash' })),
  getAppConfig: jest.fn(),
}));
jest.mock('@/sync', () => ({ syncNow: jest.fn(async () => undefined) }));
jest.mock('@/infrastructure/location', () => ({ currentFix: jest.fn() }));
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ ...jest.requireActual<object>('expo-router'), useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false }), Redirect: () => null }));

const ui = (node: React.ReactElement) => render(node, { wrapper: RenderProviders });
const press = async (name: string | RegExp) => userEvent.setup().press(screen.getByRole('button', { name }));
const inMin = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
let elder: Elder;
beforeEach(async () => {
  jest.clearAllMocks();
  FEATURES.serverData = true;
  FEATURES.location = true;
  elder = await seedRenderData();
});
afterEach(() => {
  FEATURES.serverData = false;
  FEATURES.location = false;
});

describe('última posición', () => {
  it('muestra antigüedad y margen, y avisa que puede no estar ahí', async () => {
    jest.mocked(getLocation).mockResolvedValue({ location: { lat: 4.6, lng: -74, accuracyM: 30, at: inMin(-12), ageMin: 12 }, pendingRequest: null });
    await ui(<ServerLocation elder={elder} height={200} />);
    expect(await screen.findByText('Última posición: hace 12 min, ±30 m')).toBeTruthy();
    expect(screen.getByText(/Puede que ya no esté ahí/)).toBeTruthy();
  });

  it('sin posición lo dice, y "enviado" no se cuenta como recibido', async () => {
    jest.mocked(getLocation).mockResolvedValue({ location: null, pendingRequest: null });
    jest.mocked(requestLocation).mockResolvedValue({ requestedAt: inMin(0), expiresAt: inMin(15), notice: 'SENT' });
    await ui(<ServerLocation elder={elder} height={200} />);
    expect(await screen.findByText(/^Sin posición de/)).toBeTruthy();
    await press('Pedir su posición');
    expect(await screen.findByText(/No sabemos si ya lo vio/)).toBeTruthy();
  });

  it('si todavía no aceptó, dice qué falta y dónde', async () => {
    jest.mocked(getLocation).mockRejectedValue(new ApiError('LOCATION_CONSENT_PENDING', 403));
    await ui(<ServerLocation elder={elder} height={200} />);
    expect(await screen.findByText(/todavía no acepta compartir su posición/)).toBeTruthy();
  });

  it('con el servidor anterior no ofrece pedirla', async () => {
    await ui(<LocationNotYet elder={elder} unknown={false} height={200} />);
    expect(screen.getByText('Pedir la posición todavía no está disponible')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pedir su posición' })).toBeNull();
  });

  it('el celular del adulto mayor responde una sola vez, y nunca sin petición, vencida o sin permiso', async () => {
    jest.mocked(currentFix).mockResolvedValue({ ok: true, lat: 4.6, lng: -74, accuracy: null });
    await answerLocationRequest(null);
    await answerLocationRequest({ requestedAt: inMin(-20), expiresAt: inMin(-5) });
    expect(currentFix).not.toHaveBeenCalled();
    const request = { requestedAt: inMin(-1), expiresAt: inMin(14) };
    jest.mocked(currentFix).mockResolvedValueOnce({ ok: false, reason: 'denied' });
    await answerLocationRequest(request);
    expect(sendMyLocation).not.toHaveBeenCalled();
    await answerLocationRequest(request);
    await answerLocationRequest(request);
    expect(sendMyLocation).toHaveBeenCalledTimes(1);
    expect(sendMyLocation).toHaveBeenCalledWith(expect.objectContaining({ lat: 4.6, lng: -74, accuracyM: 100_000 })); // sin margen conocido: el peor
  });
});

describe('interacciones', () => {
  const NOTICE = 'Que no aparezca nada no significa que sea seguro.';
  const base: InteractionCheck = { checkId: 'c1', status: 'COMPLETE', checkedAt: inMin(0), notice: NOTICE, checked: [{ medId: 'm', name: '[PRUEBA] Uno', coverage: 'LABEL' }], findings: [] };
  const openAi = () => forceRecord('elders', elder.id, { remote: { version: 1, ai: { available: true, enabled: true, consent: 'GRANTED' } } });

  it('sin el servidor listo lo dice y no ofrece revisar', async () => {
    await ui(<Interactions />);
    expect(screen.getByText('La revisión todavía no está disponible')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Revisar ahora' })).toBeNull();
  });

  it('una lista vacía muestra el aviso y nunca "seguro"; lo que no se pudo revisar se nombra', async () => {
    openAi();
    jest.mocked(checkInteractions).mockResolvedValue({ ...base, status: 'PARTIAL', checked: [...base.checked, { medId: null, name: '[PRUEBA] Dos', coverage: 'UNKNOWN' }, { medId: null, name: '[PRUEBA] Tres', coverage: 'FAILED' }] });
    await ui(<Interactions />);
    await press('Revisar ahora');
    expect(await screen.findByText(NOTICE)).toBeTruthy();
    expect(screen.getByText('No encontramos avisos en las fuentes consultadas.')).toBeTruthy();
    expect(screen.getByText('[PRUEBA] Dos: no hay información verificada disponible.')).toBeTruthy();
    expect(screen.getByText(/\[PRUEBA\] Tres: no se pudo consultar ahora. No está revisado/)).toBeTruthy();
    expect(screen.queryByText(/todo bien|sin riesgo|es seguro/i)).toBeNull();
    expect(markInteractionCheck).toHaveBeenCalledWith(elder.id, 'c1', 'SEEN');
  });

  it('un hallazgo va con cita, fuente, rótulo de IA y la severidad de la etiqueta', async () => {
    openAi();
    jest.mocked(checkInteractions).mockResolvedValue({ ...base, findings: [{ findingId: 'f', kind: 'INTERACTION', medicines: [{ medId: 'm', name: 'Uno' }, { medId: null, name: 'Dos' }], severity: 'NOT_STATED', quote: '[PRUEBA] quote', summary: { text: '[PRUEBA] resumen' }, source: { name: 'FDA', id: 'x1', version: '12', date: null, url: null, consultedAt: null } }] });
    await ui(<Interactions />);
    await press('Revisar ahora');
    expect(await screen.findByText('Uno + Dos')).toBeTruthy();
    expect(screen.getByText('Severidad no indicada por la fuente')).toBeTruthy();
    expect(screen.getByText(/Resumen hecho con IA/)).toBeTruthy();
    expect(screen.getByText('“[PRUEBA] quote”')).toBeTruthy();
    expect(screen.getByText('Fuente: FDA. Documento x1, versión 12.')).toBeTruthy();
    expect(screen.getByText(/No cambies ni suspendas nada por tu cuenta/)).toBeTruthy();
  });

  it('si el servicio falla lo dice y borra el resultado anterior', async () => {
    openAi();
    jest.mocked(checkInteractions).mockResolvedValueOnce(base).mockRejectedValueOnce(new ApiError('AI_UNAVAILABLE', 503));
    await ui(<Interactions />);
    await press('Revisar ahora');
    await screen.findByText(NOTICE);
    await press('Revisar ahora');
    expect(await screen.findByText('Ahora no se puede revisar. Consulta con tu médico o farmacéutico.')).toBeTruthy();
    expect(screen.queryByText('No encontramos avisos en las fuentes consultadas.')).toBeNull();
  });
});

it('el adulto mayor acepta exactamente el texto que ve, y el permiso del celular se pide después', async () => {
  const none = { type: 'LOCATION' as const, status: 'NONE' as const, textVersion: null, grantedAt: null, revokedAt: null };
  jest.mocked(getConsent).mockResolvedValue(none);
  jest.mocked(grantConsent).mockResolvedValue({ ...none, status: 'GRANTED' });
  jest.mocked(currentFix).mockResolvedValue({ ok: false, reason: 'denied' });
  await ui(<ServerConsent type="LOCATION" />);
  expect(await screen.findByText(CONSENT_TEXT.LOCATION)).toBeTruthy();
  expect(screen.getByText(/^Borrador: un abogado/)).toBeTruthy(); // aparte: no entra en lo que se firma
  expect(currentFix).not.toHaveBeenCalled();
  await press('Sí, acepto');
  expect(consentProof).toHaveBeenCalledWith('LOCATION', CONSENT_TEXT.LOCATION);
  expect(await screen.findByText(/no dio permiso de ubicación/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Dejar de aceptar' })).toBeTruthy();
});

describe('planes', () => {
  const limits = { elders: 1, family: 0, nurses: 0 };
  const config = (priced: boolean): AppConfig => ({
    apiVersion: priced ? '1.1.0' : '1.0.0', minAppVersion: {}, consents: {}, payments: { enabled: false },
    plans: [
      { plan: 'GRATIS' as const, features: { reminders: true }, limits, ...(priced ? { price: { currency: 'COP', monthly: 0, annual: 0 } } : {}) },
      { plan: 'PLUS' as const, features: { reminders: true, summary: true }, limits, ...(priced ? { price: { currency: 'COP', monthly: 5000, annual: 48000 } } : {}) },
    ],
    ...(priced ? { loyalty: { paidMonths: 7, freeMonths: 1 } } : {}),
  });
  const ent = { plan: 'GRATIS' as const, features: {}, limits, billing: null };
  const catalog = <PlanCatalog ent={ent} planName={(p) => p} featureName={(k) => k} />;

  it('los números salen del servidor, el ahorro se calcula y "Pagar" está apagado', async () => {
    jest.mocked(getAppConfig).mockResolvedValue(config(true));
    await ui(catalog);
    expect(await screen.findByText('$5.000 al mes')).toBeTruthy();
    expect(screen.getByText('7 meses seguidos = 1 mes gratis. Cancela cuando quieras.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pagar PLUS' })).toBeDisabled();
    await userEvent.setup().press(screen.getByText('Anual'));
    expect(await screen.findByText('$48.000 al año')).toBeTruthy();
    expect(screen.getByText('Ahorras $12.000 frente a 12 meses.')).toBeTruthy();
  });

  it('si el servidor no publica precios, lo dice y no inventa ninguno', async () => {
    jest.mocked(getAppConfig).mockResolvedValue(config(false));
    await ui(catalog);
    expect(await screen.findByText(/todavía no publica los precios/)).toBeTruthy();
    expect(screen.queryByText(/\$\s?\d/)).toBeNull();
  });
});

describe('resumen del mes', () => {
  const now = new Date(2026, 11, 23, 12);
  it('cuenta por semana solo lo que ya tocaba', () => {
    const dose = (date: string, status: string, time = '08:00') => ({ date, status, time }) as never;
    const weeks = monthSummary({ doses: [dose('2026-12-23', 'taken'), dose('2026-12-23', 'pending', '20:00'), dose('2026-12-22', 'pending'), dose('2026-11-20', 'taken')], water: [], checkins: [] }, '2026-12-23', now);
    expect(weeks.map((w) => [w.taken, w.due])).toEqual([[0, 0], [0, 0], [0, 0], [1, 2]]);
    expect([weeks[0].from, weeks[3].to]).toEqual(['2026-11-26', '2026-12-23']);
  });

  it('sin registros lo dice en cada tema; con registros escribe el número', async () => {
    FEATURES.serverData = false;
    await ui(<Month />);
    expect(screen.getAllByText('Aún no hay registros de este mes.')).toHaveLength(4);
    const med = seedMedication(elder.id);
    db.insert('doses', { medicationId: med.id, date: toISODate(new Date()), time: '00:00', status: 'taken', snoozedTo: null, snoozeCount: 0, respondedAt: null, answeredBy: null } as never, { userId: testUser.id, elderId: elder.id });
    await waitFor(() => expect(screen.getByText('1 de 1 tomas confirmadas')).toBeTruthy());
  });
});

it('la cámara elige una foto que quepa en 1 MB', () => {
  expect(photoSize(['4000x3000', '1920x1080', '1280x720', '640x480'])).toBe('1920x1080');
  expect(photoSize(['Photo', '4000x3000'])).toBeUndefined();
});
