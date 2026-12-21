/**
 * app.json + lo que no puede ir en el repo. El archivo de Firebase (FCM, avisos en Android) llega en EAS como variable de tipo
 * archivo `GOOGLE_SERVICES_JSON` (visibilidad "secret"); en local, si no existe, la app compila igual y Android no recibe avisos
 * del servidor. scripts/check-eas-env.js hace fallar preview y producción de Android si falta.
 */
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
  },
});
