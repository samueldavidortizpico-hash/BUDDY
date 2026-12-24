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
 * - Ubicación: `app.json` bloquea el permiso; solo `pruebas` lo devuelve, y solo con la app abierta (`FEATURES.location`).
 * - Google Maps (Android): la clave llega en EAS como `GOOGLE_MAPS_ANDROID_KEY` (visibilidad "secret"), nunca en el repo. Sin
 *   ella `extra.googleMaps` es falso y la app no dibuja el mapa, porque se cerraría (docs/MAPAS.md).
 */
const LOCATION = ['android.permission.ACCESS_COARSE_LOCATION', 'android.permission.ACCESS_FINE_LOCATION'];
const LOCATION_TEXT = 'BUDDY usa tu ubicación solo si tú aceptas compartirla con tu familia, y solo con la app abierta.';

const KEEP_RULES = [
  '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
  '-keep class * extends androidx.work.InputMerger { <init>(); }',
].join('\n');

module.exports = ({ config }) => {
  const PRUEBAS = process.env.EXPO_PUBLIC_BUILD_PROFILE === 'pruebas';
  const MAPS_KEY = process.env.GOOGLE_MAPS_ANDROID_KEY;
  return {
    ...config,
    android: {
      ...config.android,
      ...(PRUEBAS ? { blockedPermissions: config.android.blockedPermissions.filter((p) => !LOCATION.includes(p)) } : {}),
      ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
    },
    extra: { ...config.extra, googleMaps: !!MAPS_KEY },
    plugins: [
      ...config.plugins.map((p) => (PRUEBAS && p[0] === 'expo-location' ? [p[0], { ...p[1], locationWhenInUsePermission: LOCATION_TEXT }] : p)),
      ...(MAPS_KEY ? [['react-native-maps', { androidGoogleMapsApiKey: MAPS_KEY }]] : []),
      ['expo-build-properties', {
        android: {
          enableMinifyInReleaseBuilds: !PRUEBAS,
          extraProguardRules: KEEP_RULES,
        },
      }],
    ],
  };
};
