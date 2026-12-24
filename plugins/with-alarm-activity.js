/**
 * Pantalla de alarma sobre el bloqueo (Android), sin tocar `android/` a mano: agrega `AlarmActivity` al generar el proyecto.
 *
 * Es una actividad aparte porque solo ELLA puede verse con el celular bloqueado: poner `showWhenLocked` en la principal dejaría
 * los datos de salud a la vista de cualquiera. Dibuja el componente `BuddyAlarma` (src/features/alarm/register.tsx).
 */
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const kotlin = (pkg) => `package ${pkg}

import android.os.Bundle

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

import expo.modules.ReactActivityDelegateWrapper

/** Generada por plugins/with-alarm-activity.js: no editar aquí. */
class AlarmActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }

  override fun getMainComponentName(): String = "BuddyAlarma"

  override fun createReactActivityDelegate(): ReactActivityDelegate {
    return ReactActivityDelegateWrapper(
          this,
          BuildConfig.IS_NEW_ARCHITECTURE_ENABLED,
          object : DefaultReactActivityDelegate(
              this,
              mainComponentName,
              fabricEnabled
          ){})
  }

  /** "Atrás" y "Silenciar" la cierran; la actividad principal sigue como estaba. */
  override fun invokeDefaultOnBackPressed() {
    finish()
  }
}
`;

module.exports = function withAlarmActivity(config) {
  config = withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    const name = '.AlarmActivity';
    app.activity = [
      ...(app.activity ?? []).filter((a) => a.$['android:name'] !== name),
      {
        $: {
          'android:name': name,
          'android:theme': '@style/AppTheme',
          'android:exported': 'false',
          'android:launchMode': 'singleTask',
          'android:taskAffinity': '',
          'android:excludeFromRecents': 'true',
          'android:showWhenLocked': 'true',
          'android:turnScreenOn': 'true',
          'android:screenOrientation': 'portrait',
          'android:configChanges': 'keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize',
        },
      },
    ];
    return c;
  });
  return withDangerousMod(config, ['android', (c) => {
    const dir = join(c.modRequest.platformProjectRoot, 'app/src/main/java', ...c.android.package.split('.'));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'AlarmActivity.kt'), kotlin(c.android.package));
    return c;
  }]);
};
