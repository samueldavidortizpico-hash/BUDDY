import { BACKEND_CONFIG } from './env';

/**
 * Interruptores de funciones (V3.0, docs/PRODUCTO.md). Encendido: el Núcleo y el Valor añadido ya construido. Apagado y
 * fuera de la navegación principal: lo de Futuro. El código apagado se conserva (no se borra) para retomarlo.
 *
 * - `level2Review`: reglas de NIVEL 2 (coincidencias por clase farmacológica ATC) sin revisión de un profesional de
 *   salud. Es la "revisión farmacológica avanzada" (Futuro): APAGADA por defecto también en desarrollo; se enciende con
 *   EXPO_PUBLIC_LEVEL2_REVIEW=on (buddy-medical-safety: "feature flag desactivado por defecto"). Interacciones y
 *   contraindicaciones por condición (nivel 3) no existen hasta la Fase 7.
 * - `foodAnalysis`: evaluador de etiquetas nutricionales (nutrición, Futuro).
 * - `watch`: reloj y datos de salud del reloj (Futuro). Encendida solo en `pruebas`: la pantalla dice que aún no se conecta.
 * - `location`: pestaña Ubicación, permiso del teléfono y registro de posiciones. APAGADA en la V1 (decisión 2026-12-15)
 *   y encendida en `pruebas` (Samuel, 2026-12-23). `app.json` bloquea el permiso en Android y quita sus textos en iPhone;
 *   `app.config.js` los devuelve solo en `pruebas` (`src/__tests__/integration/sin-ubicacion.test.tsx` vigila las dos cosas).
 *   Para la tienda falta además la política de privacidad.
 * - `encryptedStorage` (V4 Fase 3): base local cifrada con AES-GCM y la clave en el SecureStore
 *   (docs/ALMACENAMIENTO_SEGURO.md). Encendida en desarrollo y en producción (auditoría 2026-12-11, S1: los datos de
 *   salud no pueden quedar en claro); apagada solo en Jest. La migración desde la base en claro es automática y sin
 *   pérdida, y con `android.allowBackup: false` la copia de Google ya no separa los datos de su clave.
 *   Solo en desarrollo, EXPO_PUBLIC_PLAIN_DEV_DB=1 abre OTRA base sin cifrar (`buddy.db.dev`) para datos [PRUEBA]. En un
 *   build de producción no tiene efecto: `__DEV__` es falso y ese código ni siquiera entra en el paquete
 *   (`npm run check:encryption`).
 * - `paidPlans`: planes a la vista. ENCENDIDA con servidor (producción, 2026-12-19): "Tu plan" lee `GET /me/entitlements`
 *   (plan, topes y funciones) y la app no escribe precios. Sin servidor sigue apagada: no hay de dónde leer el plan, y la
 *   pantalla vieja tiene precios escritos a mano. Lo de seguridad nunca depende del plan.
 * - `checkout`: precios, mensual o anual y "Pagar" (siempre desactivado: no hay proveedor de pagos). Solo en `pruebas`.
 * - `help`: botón "Pedir ayuda" del adulto mayor (`POST /me/help`). APAGADO en preview y producción hasta probar el aviso push
 *   real en celulares: un botón que no avisa a nadie sería peor que no tenerlo. Solo en desarrollo, con
 *   EXPO_PUBLIC_FEATURE_HELP=1 (`.env.development`; en dev el envío es simulado y la app lo dice). En otro build no tiene efecto
 *   y `scripts/check-eas-env.js` hace fallar preview y producción si la variable llega.
 * - `devTools` (V4.3): galería de componentes y selector de plan de prueba. Solo en desarrollo, o al exportar para las
 *   capturas con EXPO_PUBLIC_DEV_TOOLS=1. Nunca en una compilación de tienda.
 * - `displacedDevice`: si los avisos del adulto mayor pasaron a otro celular (`activeDevice` en `GET /me`, contrato 0.9.0),
 *   este los cancela y muestra "Los recordatorios suenan en otro celular". Apagada, suenan los dos.
 * - `serverData`: modo servidor (`EXPO_PUBLIC_BACKEND=aws`). El servidor manda; la base local cifrada es su caché y su cola de
 *   envíos (`src/sync`). Las tomas las genera el servidor, no el celular. Apagada (`local`): todo vive en este teléfono.
 * Zonas seguras e IA conversacional real no tienen código todavía.
 */
/**
 * APK interno `pruebas`, contra dev: muestra la app completa (Samuel, 2026-12-23). No hay forma de que llegue a la tienda:
 * scripts/check-eas-env.js exige que `EXPO_PUBLIC_BUILD_PROFILE` sea "preview" o "production" en esos perfiles.
 */
const PRUEBAS = process.env.EXPO_PUBLIC_BUILD_PROFILE === 'pruebas';

export const FEATURES = {
  serverData: BACKEND_CONFIG.backend === 'aws',
  level2Review: process.env.EXPO_PUBLIC_LEVEL2_REVIEW === 'on' || PRUEBAS,
  foodAnalysis: false,
  watch: PRUEBAS,
  location: PRUEBAS,
  paidPlans: BACKEND_CONFIG.backend === 'aws',
  checkout: PRUEBAS,
  // También en el APK `pruebas` (contra dev, envío simulado); scripts/check-eas-env.js no deja la variable llegar a preview ni a producción.
  help: process.env.EXPO_PUBLIC_FEATURE_HELP === '1' && (__DEV__ || PRUEBAS),
  displacedDevice: true,
  encryptedStorage: encryptsStorage({ dev: __DEV__, test: process.env.NODE_ENV === 'test', plainDevDb: process.env.EXPO_PUBLIC_PLAIN_DEV_DB }),
  devTools: __DEV__ || process.env.EXPO_PUBLIC_DEV_TOOLS === '1',
};

/** Regla del cifrado: fuera de desarrollo, siempre. En desarrollo, también por defecto. */
export function encryptsStorage(env: { dev: boolean; test: boolean; plainDevDb: string | undefined }): boolean {
  if (!env.dev) return true;
  return !env.test && env.plainDevDb !== '1';
}
