import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/manrope';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { lazy, Suspense, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';

import { ToastProvider } from '@/components/feedback';
import { ErrorState } from '@/components/states';
import { BACKEND_CONFIG } from '@/config/env';
import { BootScreen } from '@/features/boot/boot-screen';
import { FEATURES } from '@/config/features';
import { notificationsSupported } from '@/infrastructure/notifications';
import { PushRouter } from '@/features/boot/push-router';
import { UpdateGate } from '@/features/boot/update-gate';
import { db, useOpenFailure } from '@/infrastructure/local/db';
import { startOver, startSession, useSession } from '@/state/session';
import { startServerSync } from '@/sync';
import { motion } from '@/theme';
import { ThemeProvider, useAppearanceStore, useTheme } from '@/theme/provider';

SplashScreen.preventAutoHideAsync();

// Avisos de las tomas del servidor. Aparte, para no cargar Cognito en el arranque de quien usa la app sin servidor.
const ReminderGate = lazy(() => import('@/reminders/reminder-gate'));

const subscribeAppearance = (cb: () => void) => useAppearanceStore.persist.onFinishHydration(cb);
const appearanceHydrated = () => useAppearanceStore.persist.hasHydrated();

/** Error inesperado en cualquier pantalla: mensaje claro y reintento (convención de Expo Router). */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <ThemeProvider>
      <ErrorState onRetry={retry} />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });
  const dbReady = useSyncExternalStore(db.onReady, db.isReady, db.isReady);
  const appearanceReady = useSyncExternalStore(subscribeAppearance, appearanceHydrated, appearanceHydrated);
  const session = useSession((s) => s.status);
  const failure = useOpenFailure((s) => s.kind);

  // La sesión se lee cuando la base local ya está hidratada (crea los ajustes de la cuenta si faltan).
  useEffect(() => {
    if (dbReady) startSession();
  }, [dbReady]);
  // Modo servidor: envía la cola y relee (src/sync). En modo local no hace nada.
  useEffect(() => (dbReady ? startServerSync() : undefined), [dbReady]);

  // Tareas REALES del arranque (la portada muestra su avance). Si la fuente falla, se sigue con la del sistema.
  const done = { appearance: appearanceReady, fonts: fontsLoaded || !!fontError, data: dbReady, session: session !== 'loading' };
  const ready = done.appearance && done.fonts && done.data && done.session;
  const [booting, setBooting] = useState(true);
  const finishBoot = useCallback(() => setBooting(false), []);
  // El tema no se vuelve a leer: la portada solo se dibuja cuando ya está, y al releerlo se desmontaba.
  const retryBoot = useCallback(() => void db.retryOpen(), []);

  // El splash nativo se quita en cuanto la portada puede dibujarse con el tema correcto.
  useEffect(() => {
    if (appearanceReady) SplashScreen.hideAsync();
  }, [appearanceReady]);

  if (!appearanceReady) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        <ToastProvider>
          {/* La app se monta detrás en cuanto está lista; la portada se desvanece encima y luego desaparece. */}
          {ready ? <ThemedStack /> : null}
          {ready && BACKEND_CONFIG.aws ? <Suspense fallback={null}><ReminderGate /></Suspense> : null}
          {ready && BACKEND_CONFIG.aws ? <UpdateGate /> : null}
          {booting ? <BootScreen done={done} failure={failure} onDone={finishBoot} onRetry={retryBoot} onStartOver={startOver} /> : null}
        </ToastProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

function ThemedStack() {
  const t = useTheme();
  const reduce = useReducedMotion();
  return (
    <>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      {/* V4.3: pantallas a 280 ms desde la derecha y modales desde abajo; con "reducir movimiento", fundido de 150 ms. */}
      <Stack screenOptions={{ headerShown: false, gestureEnabled: true, animation: reduce ? 'fade' : 'slide_from_right', animationDuration: reduce ? motion.reduced : motion.screen, contentStyle: { backgroundColor: t.c.bg } }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="legal/[doc]" options={{ presentation: 'modal', animation: reduce ? 'fade' : 'slide_from_bottom', animationDuration: reduce ? motion.reduced : motion.sheet }} />
      </Stack>
      {FEATURES.serverData && notificationsSupported ? <PushRouter /> : null}
    </>
  );
}
