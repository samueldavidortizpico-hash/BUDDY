/** R8 y las reglas -keep que evitan el cierre al abrir en Android (app.config.js, 2026-12-22). */
import appConfig from '../../../app.config';
import base from '../../../app.json';

const before = process.env.EXPO_PUBLIC_BUILD_PROFILE;
afterEach(() => {
  if (before === undefined) delete process.env.EXPO_PUBLIC_BUILD_PROFILE;
  else process.env.EXPO_PUBLIC_BUILD_PROFILE = before;
});

it.each([['development', true], ['pruebas', false], ['preview', true], ['production', true]])('%s: R8 activo = %s, siempre con las reglas de Room y WorkManager', (profile, minify) => {
  process.env.EXPO_PUBLIC_BUILD_PROFILE = profile;
  const { plugins } = appConfig({ config: { android: { blockedPermissions: [] }, plugins: ['expo-router'] } });
  expect(plugins[0]).toBe('expo-router');
  const [name, { android }] = plugins[1] as [string, { android: { enableMinifyInReleaseBuilds: boolean; extraProguardRules: string } }];
  expect(name).toBe('expo-build-properties');
  expect(android.enableMinifyInReleaseBuilds).toBe(minify);
  expect(android.extraProguardRules).toContain('extends androidx.room.RoomDatabase { <init>(); }');
  expect(android.extraProguardRules).toContain('extends androidx.work.InputMerger { <init>(); }');
});

const FINE = 'android.permission.ACCESS_FINE_LOCATION';
const COARSE = 'android.permission.ACCESS_COARSE_LOCATION';

it.each([['pruebas', false], ['preview', true], ['production', true]])('%s: ubicación bloqueada = %s, y nunca en segundo plano', (profile, blocked) => {
  process.env.EXPO_PUBLIC_BUILD_PROFILE = profile;
  const { android } = appConfig({ config: base.expo });
  expect(android.blockedPermissions.includes(FINE)).toBe(blocked);
  expect(android.blockedPermissions.includes(COARSE)).toBe(blocked);
  expect(JSON.stringify(android.permissions)).not.toContain('LOCATION');
  expect(android.blockedPermissions).toContain('android.permission.SYSTEM_ALERT_WINDOW');
});

it('sin la clave de Google Maps la app lo sabe y no dibuja el mapa', () => {
  delete process.env.GOOGLE_MAPS_ANDROID_KEY;
  const config = appConfig({ config: base.expo });
  expect(config.extra.googleMaps).toBe(false);
  expect(JSON.stringify(config.plugins)).not.toContain('react-native-maps');
});

it('solo `pruebas` enciende lo que aún no está listo para la tienda', () => {
  const flags = (profile: string) => {
    process.env.EXPO_PUBLIC_BUILD_PROFILE = profile;
    let out = {} as typeof import('../features').FEATURES;
    jest.isolateModules(() => { out = jest.requireActual<typeof import('../features')>('../features').FEATURES; });
    return out;
  };
  const only = ['level2Review', 'watch', 'location', 'checkout'] as const; // `help` pide además su propia variable (eas-env.test.ts)
  expect(only.map((k) => flags('pruebas')[k])).toEqual(only.map(() => true));
  for (const profile of ['preview', 'production']) for (const k of ['level2Review', 'watch', 'location', 'checkout'] as const) expect(flags(profile)[k]).toBe(false);
});
