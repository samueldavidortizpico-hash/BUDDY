/**
 * Planes con su precio, mensual o anual. Todo número sale de `GET /app-config` (contrato 1.1.0, A): si el servidor aún no publica
 * precios, se dice. "Pagar" está siempre apagado: no hay proveedor de pagos.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { getAppConfig, type AppConfig, type Entitlements } from '@/api';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Segmented } from '@/components/forms';
import { Icon } from '@/components/icon';
import { Skeleton } from '@/components/states';
import { formatCOP } from '@/config/plans';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/provider';

type Period = 'monthly' | 'annual';
type Plan = AppConfig['plans'][number];
const money = (n: number, currency: string) => (currency === 'COP' ? formatCOP(n) : `${n} ${currency}`);
const months = (n: number) => `${n} ${n === 1 ? 'mes' : 'meses'}`;

export function PlanCatalog({ ent, planName, featureName }: { ent: Entitlements; planName: (p: Plan['plan']) => string; featureName: (key: string) => string }) {
  const t = useTheme();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [failed, setFailed] = useState(false);
  const [period, setPeriod] = useState<Period>('monthly');
  useEffect(() => {
    let alive = true;
    getAppConfig().then((c) => alive && setConfig(c), () => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);
  if (failed) return <AppText variant="secondaryStrong">No pude leer los planes. Revisa la conexión a internet.</AppText>;
  if (!config) return <Skeleton height={160} />;
  const priced = config.plans.some((p) => p.price);
  const { loyalty } = config;
  const billing = ent.billing;

  return (
    <View style={s.stack}>
      {loyalty ? (
        <Card variant="tint" tone="lavender" style={s.tight}>
          <AppText variant="bodyStrong">{`${months(loyalty.paidMonths)} seguidos = ${months(loyalty.freeMonths)} gratis. Cancela cuando quieras.`}</AppText>
          <AppText variant="secondary">
            {billing?.freeMonthsLeft
              ? `Sin cobro por ${months(billing.freeMonthsLeft)} más. Después se reanuda el cobro automático.`
              : `Es con el plan mensual, y después de los meses gratis se reanuda el cobro.${billing?.period === 'MONTHLY' ? ` Llevas ${billing.paidInRow} de ${loyalty.paidMonths}.` : ''}`}
          </AppText>
        </Card>
      ) : null}
      {priced ? (
        <Segmented label="Forma de pago" value={period} onChange={setPeriod} options={[{ key: 'monthly', label: 'Mensual' }, { key: 'annual', label: 'Anual' }]} />
      ) : (
        <AppText variant="secondaryStrong">El servidor de BUDDY todavía no publica los precios. Aquí ves lo que incluye cada plan.</AppText>
      )}
      {config.plans.map((p, i) => {
        // Solo lo que añade: el plan anterior ya viene incluido.
        const before = config.plans[i - 1]?.features ?? {};
        const adds = Object.entries(p.features).filter(([k, on]) => on && !before[k]).map(([k]) => k);
        const price = p.price;
        const saved = price ? price.monthly * 12 - price.annual : 0;
        return (
          <Card key={p.plan} style={s.tight}>
            <View style={s.row}>
              <AppText variant="h3" accessibilityRole="header" style={s.flex}>{planName(p.plan)}</AppText>
              {p.plan === ent.plan ? <AppText variant="captionStrong">Tu plan</AppText> : null}
            </View>
            {price ? <AppText variant="h2">{price.monthly === 0 ? 'Sin costo' : `${money(price[period], price.currency)} ${period === 'monthly' ? 'al mes' : 'al año'}`}</AppText> : null}
            {period === 'annual' && price && saved > 0 ? <AppText variant="secondary">{`Ahorras ${money(saved, price.currency)} frente a 12 meses.`}</AppText> : null}
            {i > 0 ? <AppText variant="secondaryStrong">{`Todo lo de ${planName(config.plans[i - 1].plan)}, y además:`}</AppText> : null}
            {adds.map((k) => (
              <View key={k} style={s.row}>
                <Icon name="check" size={18} color={t.c.text} />
                <AppText variant="body" style={s.flex}>{featureName(k)}</AppText>
              </View>
            ))}
            <AppText variant="secondary" color={t.c.muted}>{`Personas a cargo: ${p.limits.elders}. Por persona, familiares: ${p.limits.family}; enfermeras: ${p.limits.nurses}.`}</AppText>
            {price?.monthly && p.plan !== ent.plan ? <Button label={`Pagar ${planName(p.plan)}`} disabled onPress={() => undefined} /> : null}
          </Card>
        );
      })}
      <AppText variant="secondary" color={t.c.muted}>Todavía no se puede pagar: el botón está apagado y no se hace ningún cobro.</AppText>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: spacing.md },
  tight: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
