// react-native-gesture-handler 3.x (SDK 58): mockea su módulo nativo para Jest (setup oficial de RNGH) y usa el mock de
// Worklets, cuyo getUIRuntimeHolder no lanza (la versión web lanza dentro de un setImmediate y tumba la suite).
require('react-native-gesture-handler/jestSetup');
jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'));

// Reanimated necesita módulos nativos: se usa su mock oficial, que no incluye useReducedMotion.
// Se completa el propio módulo del mock porque expo-router/testing-library también lo reutiliza.
const reanimatedMock = require('react-native-reanimated/mock');
reanimatedMock.useReducedMotion = () => false;
// Reanimated's default mock leaves interpolated native style values undefined.
// Identity interpolation preserves finite layout transforms in React component tests.
reanimatedMock.interpolate = (value: number) => value;

jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// expo-crypto con el módulo crypto de Node (mismos algoritmos, deterministas).
jest.mock('expo-crypto', () => {
  const nodeCrypto = require('crypto');
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    CryptoEncoding: { HEX: 'hex' },
    randomUUID: () => nodeCrypto.randomUUID(),
    getRandomValues: (a: Uint8Array) => nodeCrypto.webcrypto.getRandomValues(a),
    getRandomBytesAsync: async (n: number) => new Uint8Array(nodeCrypto.randomBytes(n)),
    digestStringAsync: async (_alg: string, data: string) => nodeCrypto.createHash('sha256').update(data).digest('hex'),
  };
});

// expo-secure-store en memoria.
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
    getItemAsync: async (k: string) => store.get(k) ?? null,
    setItemAsync: async (k: string, v: string) => {
      store.set(k, v);
    },
    deleteItemAsync: async (k: string) => {
      store.delete(k);
    },
    __store: store,
  };
});

// expo-notifications en memoria: registra lo programado para verificar el NotificationScheduler.
jest.mock('expo-notifications', () => {
  const scheduled: { identifier?: string; content: unknown; trigger: unknown }[] = [];
  return {
    __scheduled: scheduled,
    SchedulableTriggerInputTypes: { DATE: 'date', DAILY: 'daily', WEEKLY: 'weekly', TIME_INTERVAL: 'timeInterval' },
    AndroidImportance: { HIGH: 6, MAX: 7 },
    AndroidAudioUsage: { ALARM: 4 },
    AndroidAudioContentType: { SONIFICATION: 4 },
    AndroidNotificationVisibility: { PUBLIC: 1 },
    setNotificationHandler: jest.fn(),
    setNotificationChannelAsync: jest.fn(async () => null),
    getExpoPushTokenAsync: jest.fn(async () => ({ type: 'expo', data: 'ExponentPushToken[PRUEBA]' })),
    getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    cancelAllScheduledNotificationsAsync: jest.fn(async () => {
      scheduled.length = 0;
    }),
    getAllScheduledNotificationsAsync: jest.fn(async () => scheduled.map((n) => ({ ...n, identifier: n.identifier ?? '' }))),
    cancelScheduledNotificationAsync: jest.fn(async (id: string) => {
      for (let i = scheduled.length - 1; i >= 0; i--) if (scheduled[i].identifier === id) scheduled.splice(i, 1);
    }),
    scheduleNotificationAsync: jest.fn(async (req: { identifier?: string; content: unknown; trigger: unknown }) => {
      // Como en los dos sistemas: repetir el identificador reemplaza el aviso.
      const same = req.identifier === undefined ? -1 : scheduled.findIndex((n) => n.identifier === req.identifier);
      if (same >= 0) scheduled.splice(same, 1);
      scheduled.push(req);
      return req.identifier ?? String(scheduled.length);
    }),
  };
});

// Alarma de Android en memoria: lo programado, lo que está a la vista y cómo cancelarlo. Solo se usa con Platform.OS === 'android'.
jest.mock('react-native-notify-kit', () => {
  const triggers = new Map<string, unknown>();
  const shown = new Set<string>();
  return {
    __esModule: true,
    __triggers: triggers,
    __shown: shown,
    AndroidCategory: { ALARM: 'alarm' },
    AndroidVisibility: { PUBLIC: 1 },
    AndroidNotificationSetting: { NOT_SUPPORTED: -1, DISABLED: 0, ENABLED: 1 },
    TriggerType: { TIMESTAMP: 0 },
    AlarmType: { SET_ALARM_CLOCK: 4 },
    default: {
      createTriggerNotification: jest.fn(async (n: { id: string }, trigger: unknown) => void triggers.set(n.id, { ...n, trigger })),
      getTriggerNotificationIds: jest.fn(async () => [...triggers.keys()]),
      getDisplayedNotifications: jest.fn(async () => [...shown].map((id) => ({ id }))),
      cancelNotification: jest.fn(async (id: string) => { triggers.delete(id); shown.delete(id); }),
      getNotificationSettings: jest.fn(async () => ({ android: { fullScreenIntent: 1 } })),
      isBatteryOptimizationEnabled: jest.fn(async () => true),
      openBatteryOptimizationSettings: jest.fn(async () => undefined),
      getPowerManagerInfo: jest.fn(async () => ({ activity: null })),
      openPowerManagerSettings: jest.fn(async () => undefined),
      onBackgroundEvent: jest.fn(),
    },
  };
});

// Sin red real en las pruebas (buddy-testing): fetch falla salvo que una prueba lo simule con respuestas fijas.
globalThis.fetch = jest.fn(async () => {
  throw new Error('Sin red en las pruebas');
}) as unknown as typeof fetch;

// Ubicación y mapas simulados (sin GPS ni mapas nativos en pruebas). La ubicación devuelta es FICTICIA.
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 4.6, longitude: -74.08, accuracy: 25 } })),
}));
jest.mock('react-native-maps', () => {
  const { View } = jest.requireActual('react-native');
  const MapView = (p: object) => require('react').createElement(View, { ...p, testID: 'map' });
  return { __esModule: true, default: MapView, Marker: () => null, Circle: () => null };
});

// waitFor y findBy* esperan 1 s por defecto. Comprobar una contraseña calcula scrypt de verdad (16 MiB, en JS) y con la CPU
// ocupada por otra tarea tarda más: la prueba fallaba sin que hubiera un error (2026-12-12, pin-render). El límite real es
// testTimeout (60 s). Se usa `pure` para no registrar aquí la limpieza automática, que es de cada archivo de prueba.
require('@testing-library/react-native/pure').configure({ asyncUtilTimeout: 30_000 });
