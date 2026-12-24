/**
 * V1 sin ubicación (FEATURES.location apagada, decisión 2026-12-15): el permiso no puede llegar a un build y en la app no hay
 * pestaña, tarjeta ni forma de pedirlo. Las pantallas encendidas se siguen probando en v24/location.test.tsx. Datos [PRUEBA].
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import * as Location from 'expo-location';
import { Stack } from 'expo-router';
import { renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Text } from 'react-native';

import CaregiverTabs from '@/app/(caregiver)/(tabs)/_layout';
import ElderPermissionsScreen from '@/app/elder/permissions';
import { FEATURES } from '@/config/features';
import { currentFix } from '@/infrastructure/location';
import { strings } from '@/i18n';
import { RenderProviders, forceRecord, handPhoneTo, seedRenderData } from '@/testing/render-fixtures';

const ROOT = join(__dirname, '../../..');
const LOCATION = ['android.permission.ACCESS_COARSE_LOCATION', 'android.permission.ACCESS_FINE_LOCATION', 'android.permission.ACCESS_BACKGROUND_LOCATION'];

it('un build de producción no incluye el permiso de ubicación, ni por app.json ni por una librería', () => {
  // La configuración nativa real, con los plugins que Expo aplica solo por tener instalados expo-location y react-native-maps.
  const out = execFileSync(process.execPath, [join(ROOT, 'node_modules/expo/bin/cli'), 'config', '--type', 'introspect', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, NODE_ENV: 'production', EXPO_PUBLIC_BUILD_PROFILE: 'production' },
  });
  const native = JSON.parse(out.slice(out.indexOf('{')))._internal.modResults;
  const permissions = (native.android.manifest.manifest['uses-permission'] as { $: Record<string, string> }[]).map((p) => p.$);
  const requested = permissions.filter((p) => p['tools:node'] !== 'remove').map((p) => p['android:name']);
  expect(requested).toContain('android.permission.CAMERA'); // control: se está leyendo el manifiesto
  expect(requested.filter((p) => LOCATION.includes(p))).toEqual([]);
  // Las librerías traen el permiso en su propio manifiesto: no basta con no pedirlo, hay que quitarlo.
  const removed = permissions.filter((p) => p['tools:node'] === 'remove').map((p) => p['android:name']);
  expect(removed).toEqual(expect.arrayContaining(LOCATION.slice(0, 2)));

  const texts = Object.keys(native.ios.infoPlist);
  expect(texts).toContain('NSCameraUsageDescription'); // control
  expect(texts.filter((k) => k.startsWith('NSLocation'))).toEqual([]);
});

describe('en la app', () => {
  let elderId: string;
  beforeEach(async () => { elderId = (await seedRenderData()).id; });

  it('la bandera está apagada y, aunque algo lo intente, ni se pregunta ni se lee la posición', async () => {
    expect(FEATURES.location).toBe(false);
    expect(await currentFix(true)).toEqual({ ok: false, reason: 'unavailable' });
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it('no hay pestaña, y un enlace directo no abre la pantalla', async () => {
    const page = (text: string) => function Page() { return <Text>{text}</Text>; };
    const routes = {
      _layout: () => <RenderProviders><Stack screenOptions={{ headerShown: false }} /></RenderProviders>,
      '(tabs)/_layout': CaregiverTabs,
      '(tabs)/summary': page('[PRUEBA] inicio'),
      '(tabs)/health': page('[PRUEBA] salud'),
      '(tabs)/location': page('[PRUEBA] mapa'),
      '(tabs)/routine': page('[PRUEBA] rutina'),
    };
    const ui = await renderRouter(routes, { initialUrl: '/summary' });
    await waitFor(() => expect(screen.getByText('[PRUEBA] inicio')).toBeTruthy());
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(screen.queryByRole('tab', { name: strings.tabs.location })).toBeNull();
    await ui.unmount();
    await renderRouter(routes, { initialUrl: '/location' });
    expect(screen.queryByText('[PRUEBA] mapa')).toBeNull();
  });

  it('el adulto mayor no ve la tarjeta, aunque antes hubiera aceptado', async () => {
    forceRecord('elders', elderId, { locationConsent: 'granted' });
    handPhoneTo(elderId);
    await renderRouter({ _layout: () => <RenderProviders><Stack /></RenderProviders>, index: ElderPermissionsScreen }, { initialUrl: '/' });
    expect(screen.getByText(strings.elderPermissions.camera)).toBeTruthy(); // control
    expect(screen.queryByText(strings.elderPermissions.locationHint)).toBeNull();
    expect(screen.queryByText(/ubicación/i)).toBeNull();
  });
});
