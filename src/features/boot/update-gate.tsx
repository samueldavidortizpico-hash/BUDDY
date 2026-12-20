/**
 * Actualización obligatoria. Al abrir, con servidor, lee `GET /app-config` (sin sesión). Si esta versión es más vieja que
 * la mínima de su plataforma, cubre la app con "Actualiza BUDDY" y el botón a la tienda.
 *
 * Nunca bloquea por una falla: sin red, con error o sin la ruta (el servidor aún no la tiene, contrato 0.22.0), la app
 * sigue. Forma propuesta al servidor: `{ "minVersion": { "ios": "1.0.0", "android": "1.0.0" },
 * "storeUrl": { "ios": "https://…", "android": "https://…" } }`.
 */
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { BuddyRobot } from '@/components/robot';
import { BACKEND_CONFIG } from '@/config/env';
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
export function requiredUpdate(config: unknown, version: string, os: string): { storeUrl: string | null } | null {
  if (typeof config !== 'object' || config === null) return null;
  const c = config as { minVersion?: Record<string, unknown>; storeUrl?: Record<string, unknown> };
  const min = c.minVersion?.[os];
  if (typeof min !== 'string' || compareVersions(version, min) >= 0) return null;
  const url = c.storeUrl?.[os];
  return { storeUrl: typeof url === 'string' && url.startsWith('https://') ? url : null };
}

export function UpdateGate() {
  const t = useTheme();
  const [update, setUpdate] = useState<{ storeUrl: string | null } | null>(null);

  useEffect(() => {
    const base = BACKEND_CONFIG.aws?.apiBaseUrl;
    const version = Constants.expoConfig?.version;
    if (!base || !version) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    fetch(`${base}/app-config`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => setUpdate(requiredUpdate(c, version, Platform.OS)))
      .catch(() => undefined)
      .finally(() => clearTimeout(timer));
    return () => ctrl.abort();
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
