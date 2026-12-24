/**
 * Registra la pantalla de alarma (Android). La abre `AlarmActivity` (plugins/with-alarm-activity.js), también con BUDDY cerrado:
 * por eso va en `index.js`, antes de la app. En iPhone y en web no hace nada.
 */
import { AppRegistry, Platform } from 'react-native';

import { ThemeProvider } from '@/theme/provider';
import { kit } from '@/infrastructure/alarm';

import { AlarmScreen } from './alarm-screen';

function BuddyAlarma() {
  return (
    <ThemeProvider>
      <AlarmScreen />
    </ThemeProvider>
  );
}

if (Platform.OS === 'android') {
  AppRegistry.registerComponent('BuddyAlarma', () => BuddyAlarma);
  // El módulo exige un manejador en segundo plano. Tocar el aviso ya abre BUDDY: no hay nada más que hacer.
  kit()?.default.onBackgroundEvent(async () => undefined);
}
