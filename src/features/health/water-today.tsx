/**
 * "Vasos de agua hoy" (V4, Salud): un vaso por hora programada con chulo (registrado), X (sin registro) o reloj
 * (pendiente), sobre agua que se mueve. Cuenta registros reales; no confirma cuánto bebió.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { WaterFill } from '@/components/charts';
import { Icon } from '@/components/icon';
import { scheduledWaterStatus } from '@/domain/health';
import type { Elder } from '@/domain/types';
import { useNow } from '@/hooks/use-now';
import { useRecords } from '@/state/data';
import { radius, spacing } from '@/theme';
import { makeStyles, useTheme } from '@/theme/provider';
import { formatClock, toClock, toISODate } from '@/utils/dates';

export function WaterToday({ elder }: { elder: Elder }) {
  const t = useTheme();
  const s = useStyles();
  const now = useNow(60_000);
  const today = toISODate(now);
  const water = useRecords('water', { elderId: elder.id });
  const plan = useRecords('waterPlans', { elderId: elder.id })[0];
  const glasses = water.filter((w) => w.date === today).length;
  const waterStatuses = plan?.times ? scheduledWaterStatus(plan.times, water.filter((w) => w.date === today), now) : [];
  const drunkAt = water.filter((w) => w.date === today).map((w) => formatClock(toClock(new Date(w.at)))).sort();
  // El agua llena TODA la tarjeta según lo registrado (con un alto fijo, a cero vasos ya se veía llena).
  const [height, setHeight] = useState(0);
  return (
    <Card variant="gradient" domain="water" radius={radius.card} padding={0} style={s.waterHistory}>
      {height && glasses ? <WaterFill ratio={plan?.times.length ? glasses / plan.times.length : 1} height={height} /> : null}
      <View style={s.waterHistoryBody} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        <View style={s.waterHead}>
          <Icon name="drop" color={t.domains.water.text} />
          <AppText variant="h3" color={t.domains.water.text} style={s.flex}>Vasos de agua hoy</AppText>
          <AppText variant="secondaryStrong" color={t.domains.water.text}>{plan?.times.length ? `${Math.min(glasses, plan.times.length)} de ${plan.times.length}` : 'Sin horario'}</AppText>
        </View>
        {plan?.times.length ? <View style={s.waterGlasses}>
          {plan.times.map((time, i) => {
            const status = waterStatuses[i];
            const at = formatClock(time);
            const label = status === 'taken' ? `Vaso ${i + 1}, ${at}, registrado` : status === 'missed' ? `Vaso ${i + 1}, ${at}, sin registro` : `Vaso ${i + 1}, ${at}, pendiente`;
            return <View key={`${time}-${i}`} accessible accessibilityLabel={label} style={s.waterGlass}>
              <Glass full={status === 'taken'} index={i} />
              <Icon name={status === 'taken' ? 'check' : status === 'missed' ? 'close' : 'clock'} size={15} color={status === 'taken' ? t.c.success : status === 'missed' ? t.c.danger : t.domains.water.muted} />
              <AppText variant="caption" color={t.domains.water.text} style={s.tabular} maxScale={1.4}>{at}</AppText>
            </View>;
          })}
        </View> : <AppText variant="secondary" color={t.domains.water.muted}>Aún no hay tomas de agua programadas.</AppText>}
        {drunkAt.length ? <AppText variant="secondaryStrong" color={t.domains.water.text}>{`Registrados: ${drunkAt.join(', ')}`}</AppText> : null}
        <AppText variant="caption" color={t.domains.water.muted}>Cuenta los registros; no confirma cuánto bebió.</AppText>
      </View>
    </Card>
  );
}

/** Vaso que se llena al registrarse (solo transform). Decorativo: el estado va escrito y con icono al lado. */
function Glass({ full, index }: { full: boolean; index: number }) {
  const t = useTheme();
  const s = useStyles();
  const reduce = useReducedMotion();
  const level = useSharedValue(0);
  useEffect(() => {
    const to = full ? 1 : 0;
    level.set(reduce ? to : withDelay(Math.min(index, 8) * 60, withTiming(to, { duration: 600, easing: Easing.out(Easing.cubic) })));
  }, [full, index, reduce, level]);
  const fill = useAnimatedStyle(() => ({ transform: [{ translateY: GLASS_H * (1 - level.get() * 0.82) }] }));
  return (
    <View style={[s.glass, { borderColor: t.hc ? t.c.text : t.domains.water.accent }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: t.hc ? t.c.text : t.domains.water.accent }, fill]} />
    </View>
  );
}

const GLASS_H = 38;

const useStyles = makeStyles(() =>
  StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    tabular: { fontVariant: ['tabular-nums'] },
    waterHistory: { width: '100%', overflow: 'hidden' },
    waterHistoryBody: { padding: spacing.lg, gap: spacing.sm },
    waterHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
    waterGlasses: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    glass: { width: 28, height: GLASS_H, borderWidth: 2, borderTopWidth: 0, borderBottomLeftRadius: 9, borderBottomRightRadius: 9, overflow: 'hidden' },
    waterGlass: { minWidth: 72, alignItems: 'center', justifyContent: 'center', gap: 2, padding: spacing.xs, borderRadius: radius.md },
  }),
);
