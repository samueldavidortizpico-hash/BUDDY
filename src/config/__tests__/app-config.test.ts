/** R8 y las reglas -keep que evitan el cierre al abrir en Android (app.config.js, 2026-12-22). */
import appConfig from '../../../app.config';

const before = process.env.EXPO_PUBLIC_BUILD_PROFILE;
afterEach(() => {
  if (before === undefined) delete process.env.EXPO_PUBLIC_BUILD_PROFILE;
  else process.env.EXPO_PUBLIC_BUILD_PROFILE = before;
});

it.each([['development', true], ['pruebas', false], ['preview', true], ['production', true]])('%s: R8 activo = %s, siempre con las reglas de Room y WorkManager', (profile, minify) => {
  process.env.EXPO_PUBLIC_BUILD_PROFILE = profile;
  const { plugins } = appConfig({ config: { plugins: ['expo-router'] } });
  expect(plugins[0]).toBe('expo-router');
  const [name, { android }] = plugins[1] as [string, { android: { enableMinifyInReleaseBuilds: boolean; extraProguardRules: string } }];
  expect(name).toBe('expo-build-properties');
  expect(android.enableMinifyInReleaseBuilds).toBe(minify);
  expect(android.extraProguardRules).toContain('extends androidx.room.RoomDatabase { <init>(); }');
  expect(android.extraProguardRules).toContain('extends androidx.work.InputMerger { <init>(); }');
});
