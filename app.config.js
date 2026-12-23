/**
 * app.json + lo que no puede ir ahí:
 *
 * - Firebase (FCM, avisos en Android): llega en EAS como variable de tipo archivo `GOOGLE_SERVICES_JSON` (visibilidad "secret");
 *   en local, si no existe, la app compila igual y Android no recibe avisos del servidor. scripts/check-eas-env.js hace fallar
 *   pruebas, preview y producción de Android si falta.
 * - R8 (minificación): SDK 58 lo activa en release. Room 2.5.0 (react-native-maps → work-runtime 2.9.1) conserva sus clases
 *   generadas pero no el constructor, y con AGP 9 la app se cerraba al abrir ("Failed to create an instance of class
 *   androidx.work.impl.WorkDatabase", 2026-12-22). Las reglas van en todos los perfiles; `pruebas` además va sin R8 hasta
 *   confirmarlo en un celular (docs/PUBLICACION.md).
 */
const KEEP_RULES = [
  '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
  '-keep class * extends androidx.work.InputMerger { <init>(); }',
].join('\n');

module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
  },
  plugins: [
    ...config.plugins,
    ['expo-build-properties', {
      android: {
        enableMinifyInReleaseBuilds: process.env.EXPO_PUBLIC_BUILD_PROFILE !== 'pruebas',
        extraProguardRules: KEEP_RULES,
      },
    }],
  ],
});
