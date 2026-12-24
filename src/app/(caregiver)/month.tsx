/**
 * Resumen del mes: cuatro semanas de lo registrado. Una medida por gráfico, en el color de su tema y con el número escrito al lado.
 * Solo cuenta y describe: una semana sin registros lo dice, y "sin confirmar" no es "no la tomó".
 */
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { Bars } from '@/components/charts';
import { LockedPreview } from '@/components/plus-lock';
import { ScreenContainer } from '@/components/screen-container';
import { ScreenHeader } from '@/components/screen-header';
import { monthSummary } from '@/domain/health';
import { strings } from '@/i18n';
import { useActiveElder, useRecords } from '@/state/data';
import { useHasFeature } from '@/state/entitlements';
import { spacing, type Domain } from '@/theme';
import { useTheme } from '@/theme/provider';
import { parseISODate, toISODate } from '@/utils/dates';

const M = strings.month;
const day = (iso: string) => parseISODate(iso)?.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) ?? iso;

export default function Month() {
  const elder = useActiveElder();
  const entitled = useHasFeature('health_history');
  if (!elder) return null;
  return (
    <ScreenContainer header={<ScreenHeader title={M.title} fallback="/routine" />}>
      {entitled ? <Summary /> : <LockedPreview feature="health_history" title={M.locked}><Summary /></LockedPreview>}
    </ScreenContainer>
  );
}

function Summary() {
  const t = useTheme();
  const doses = useRecords('doses');
  const water = useRecords('water');
  const checkins = useRecords('checkins');
  const now = new Date();
  const weeks = monthSummary({ doses, water, checkins }, toISODate(now), now);
  const labels = weeks.map((w) => day(w.from));
  const sum = (pick: (w: (typeof weeks)[number]) => number) => weeks.reduce((n, w) => n + pick(w), 0);
  const due = sum((w) => w.due);
  const answers = (field: 'mood' | 'sleep') => (['good', 'regular', 'bad'] as const).map((k) => sum((w) => w[field][k]));
  return (
    <View style={s.stack}>
      <AppText variant="secondary" color={t.c.muted}>{M.range(day(weeks[0].from), day(weeks[3].to))}</AppText>
      <Chart
        title={M.meds}
        domain="medication"
        headline={due ? M.taken(sum((w) => w.taken), due) : null}
        values={weeks.map((w) => (w.due ? w.taken / w.due : 0))}
        max={1}
        labels={labels}
        lines={weeks.map((w) => `${M.weekOf(day(w.from))}: ${w.due ? M.taken(w.taken, w.due) : M.none}`)}
        note={M.unconfirmed}
      />
      {(['mood', 'sleep'] as const).map((field) => {
        const n = answers(field);
        const total = n[0] + n[1] + n[2];
        return (
          <Chart key={field} title={M[field]} domain={field} headline={total ? M.answered(total) : null} values={n} labels={M.levels[field]} lines={n.map((v, i) => `${M.levels[field][i]}: ${M.days(v)}`)} note={M.checkinNote} />
        );
      })}
      <Chart
        title={M.water}
        domain="water"
        headline={sum((w) => w.glasses) ? M.glasses(sum((w) => w.glasses)) : null}
        values={weeks.map((w) => w.glasses)}
        labels={labels}
        lines={weeks.map((w) => `${M.weekOf(day(w.from))}: ${w.glasses ? M.glasses(w.glasses) : M.none}`)}
      />
      <AppText variant="caption" color={t.c.muted}>{strings.health.disclaimer}</AppText>
    </View>
  );
}

function Chart({ title, domain, headline, values, max, labels, lines, note }: { title: string; domain: Domain; headline: string | null; values: number[]; max?: number; labels: string[]; lines: string[]; note?: string }) {
  const t = useTheme();
  const d = t.domains[domain];
  return (
    <Card variant="gradient" domain={domain} style={s.card}>
      <AppText variant="h3" color={d.text} accessibilityRole="header">{title}</AppText>
      {headline ? (
        <>
          <AppText variant="h2" color={d.text}>{headline}</AppText>
          {/* Las líneas de abajo dicen lo mismo con palabras: el lector de pantalla lee esas. */}
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Bars values={values} max={max} color={d.accent} labels={labels} labelColor={d.text} track={t.hc ? undefined : t.dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.72)'} />
          </View>
          {lines.map((l) => <AppText key={l} variant="secondary" color={d.text}>{l}</AppText>)}
          {note ? <AppText variant="caption" color={d.muted}>{note}</AppText> : null}
        </>
      ) : (
        <AppText variant="secondary" color={d.text}>{M.empty}</AppText>
      )}
    </Card>
  );
}

const s = StyleSheet.create({ stack: { gap: spacing.md }, card: { gap: spacing.sm } });
