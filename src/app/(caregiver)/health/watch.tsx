import { Redirect } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { IconTile } from '@/components/icon-tile';
import { ScreenContainer } from '@/components/screen-container';
import { ScreenHeader } from '@/components/screen-header';
import { FEATURES } from '@/config/features';
import { strings } from '@/i18n';
import { useActiveElder } from '@/state/data';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/provider';

const W = strings.watch;

/**
 * Conecta tu reloj: todavía no se conecta y lo dice. Qué falta y cuánto cuesta: docs/INFORME-RELOJ-Y-ACCESO.md. Antes mostraba los
 * pasos de ESTE celular, que es el del cuidador, como si fueran de su persona.
 */
export default function WatchRoute() {
  const t = useTheme();
  const elder = useActiveElder();
  if (!FEATURES.watch) return <Redirect href="/" />; // un enlace directo no la abre (auditoría 2026-12-11, S7)
  return (
    <ScreenContainer header={<ScreenHeader title={W.title} fallback="/(caregiver)/(tabs)/health" />}>
      <View style={s.stack}>
        <Card variant="gradient" domain="activity" style={s.stack}>
          <IconTile icon="watch" domain="activity" size={56} />
          <AppText variant="h2" color={t.domains.activity.text}>{W.notYet}</AppText>
          <AppText variant="body" color={t.domains.activity.text}>{W.body(elder?.firstName ?? strings.location.yourFamily)}</AppText>
        </Card>
        <Card style={s.stack}>
          <AppText variant="h3">{W.whatTitle}</AppText>
          {W.what.map((line) => <AppText key={line} variant="body">{line}</AppText>)}
        </Card>
        <AppText variant="caption" color={t.c.muted}>{strings.health.disclaimer}</AppText>
      </View>
    </ScreenContainer>
  );
}

const s = StyleSheet.create({ stack: { gap: spacing.md } });
