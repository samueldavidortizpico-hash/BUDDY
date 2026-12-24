/**
 * Actualización obligatoria. Al abrir, con servidor, lee `GET /app-config` (sin sesión, contrato 1.0.0). Si esta versión es más
 * vieja que `minAppVersion` de su plataforma, cubre la app con "Actualiza BUDDY" y el botón a la tienda.
 *
 * Nunca bloquea por una falla: sin red o con error, la app sigue. El contrato no trae el enlace a la tienda: el de Google Play se
 * arma con el paquete; en iPhone (sin id de App Store todavía) se dice que la busque en la tienda.
 */
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { BuddyRobot } from '@/components/robot';
import { getAppConfig, type AppConfig } from '@/api/app-config';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/provider';

/** -1, 0 o 1 comparando "1.2.10" con "1.10.0" por números. Lo que no sea número cuenta como 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/** Lo que hay que mostrar, o null. Pura para poder probarla. */
export function requiredUpdate(min: AppConfig['minAppVersion'], version: string, os: string, androidPackage?: string): { storeUrl: string | null } | null {
  const required = os === 'ios' || os === 'android' ? min[os] : undefined;
  if (!required || compareVersions(version, required) >= 0) return null;
  return { storeUrl: os === 'android' && androidPackage ? `https://play.google.com/store/apps/details?id=${encodeURIComponent(androidPackage)}` : null };
}

export function UpdateGate() {
  const t = useTheme();
  const [update, setUpdate] = useState<{ storeUrl: string | null } | null>(null);

  useEffect(() => {
    const version = Constants.expoConfig?.version;
    if (!version) return;
    let alive = true;
    getAppConfig().then(
      (c) => alive && setUpdate(requiredUpdate(c.minAppVersion, version, Platform.OS, Constants.expoConfig?.android?.package)),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);

  if (!update) return null;
  return (
    <View style={[StyleSheet.absoluteFill, s.wrap, { backgroundColor: t.c.bg }]} accessibilityViewIsModal>
      <BuddyRobot size={120} />
      <AppText variant="h1" accessibilityRole="header" style={s.center}>
        Actualiza BUDDY
      </AppText>
      <AppText variant="body" style={s.center}>
        Hay una versión nueva que necesitas para seguir usando BUDDY. Tus datos se conservan.
      </AppText>
      {update.storeUrl ? (
        <Button label="Actualizar ahora" size="elder" onPress={() => void Linking.openURL(update.storeUrl as string)} />
      ) : (
        <AppText variant="secondary" style={s.center}>
          Búscala en la tienda de aplicaciones de tu celular.
        </AppText>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
  center: { textAlign: 'center' },
});
