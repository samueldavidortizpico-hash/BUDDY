/**
 * Tu plan (modo servidor). Todo sale de `GET /me/entitlements`: el plan, hasta cuándo, qué incluye y sus topes. La app no
 * escribe precios ni promesas: solo nombres de funciones. Lo de seguridad (recordatorios, confirmar, ayuda y aviso de toma
 * sin confirmar) siempre está incluido y nunca se ofrece como plan.
 *
 * Los precios (`plan-catalog.tsx`) quedan detrás de `FEATURES.checkout` hasta elegir el proveedor de pagos.
 */
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { getElderLinks, getEntitlements, type ElderLink, type Entitlements, type PlanCode } from '@/api';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Icon } from '@/components/icon';
import { ScreenContainer } from '@/components/screen-container';
import { ScreenHeader } from '@/components/screen-header';
import { ErrorState, Skeleton } from '@/components/states';
import { FEATURES } from '@/config/features';
import { useActiveElder, useElders } from '@/state/data';

import { PlanCatalog } from './plan-catalog';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/provider';

export const ALWAYS_ON_MESSAGE = 'Tus recordatorios y avisos de ayuda siguen funcionando';

const PLAN_NAME: Record<PlanCode, string> = { GRATIS: 'Gratis', PLUS: 'Plus', SALUD: 'Salud', FAMILIAR: 'Familiar' };
/** Nombres de las funciones que manda el servidor. Una clave nueva se muestra con su nombre técnico, nunca se esconde. */
const FEATURE_NAME: Record<string, string> = {
  reminders: 'Recordatorios de cada toma',
  confirm: 'Confirmar cada toma',
  help_button: 'Botón de ayuda',
  unconfirmed_alert: 'Aviso si una toma queda sin confirmar',
  daily_checkin: 'Pregunta diaria de cómo está',
  stock_control: 'Control de existencias',
  appointments: 'Citas',
  summary: 'Resumen del día',
  nurse: 'Enfermera o cuidadora',
  multi_family: 'Varios familiares',
  multi_elder: 'Varias personas a cargo',
};
const SAFETY = ['reminders', 'confirm', 'help_button', 'unconfirmed_alert'];

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });

export function ServerPlans() {
  const t = useTheme();
  const elders = useElders().filter((e) => e.remote);
  const active = useActiveElder();
  /** `current`: la vigencia todavía no pasó (se calcula al leer, no al dibujar). */
  const [ent, setEnt] = useState<(Entitlements & { current: boolean }) | null>(null);
  const [links, setLinks] = useState<ElderLink[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);
  const activeId = active?.remote ? active.id : null;

  useEffect(() => {
    let alive = true;
    getEntitlements().then(
      (e) => alive && setEnt({ ...e, current: !!e.validUntil && Date.parse(e.validUntil) > Date.now() }),
      () => alive && setFailed(true),
    );
    // Familiares y enfermeras se cuentan por persona: los de la activa. Solo los ve su cuidador principal.
    if (activeId)
      getElderLinks(activeId).then(
        (l) => alive && setLinks(l),
        () => alive && setLinks(null),
      );
    return () => {
      alive = false;
    };
  }, [attempt, activeId]);

  const used = (role: 'FAMILY' | 'NURSE') => (links ? links.filter((l) => l.linkRole === role).length : null);

  return (
    <ScreenContainer header={<ScreenHeader title="Tu plan" fallback="/settings" />}>
      <Card variant="tint" tone="mint" style={s.row}>
        <Icon name="shield" size={22} color={t.c.text} />
        <AppText variant="bodyStrong" style={s.flex}>
          {ALWAYS_ON_MESSAGE}
        </AppText>
      </Card>

      {failed ? (
        <ErrorState title="No pude leer tu plan" text="Revisa la conexión a internet. Tus recordatorios no dependen de esto." onRetry={retry} />
      ) : !ent ? (
        <View style={s.stack}>
          <Skeleton height={28} />
          <Skeleton height={120} />
        </View>
      ) : (
        <>
          <Card style={s.stack}>
            <AppText variant="caption" color={t.c.muted}>
              Plan actual
            </AppText>
            <AppText variant="h2" accessibilityRole="header">
              {PLAN_NAME[ent.plan]}
            </AppText>
            {ent.validUntil && ent.current ? <AppText variant="secondary">Vigente hasta el {formatDate(ent.validUntil)}</AppText> : null}
          </Card>

          {/* 1.0.0: al bajar de plan nada se borra; lo que pasa del tope queda en pausa. */}
          {elders.filter((e) => ent.pausedElderIds?.includes(e.id)).map((e) => (
            <Card key={e.id} variant="tint" tone="yellow">
              <AppText variant="secondaryStrong">
                {e.firstName} pasa del tope de tu plan: sus funciones de plan están en pausa. Sus recordatorios, la confirmación de tomas, la ayuda y los avisos siguen igual, y no se borra nada.
              </AppText>
            </Card>
          ))}

          <Card style={s.stack}>
            <AppText variant="h3">Lo que usas</AppText>
            <Limit label="Personas a tu cargo" used={elders.length} max={ent.limits.elders} />
            <Limit label={active ? `Familiares de ${active.firstName}` : 'Familiares por persona'} used={used('FAMILY')} max={ent.limits.family} />
            <Limit label={active ? `Enfermeras de ${active.firstName}` : 'Enfermeras por persona'} used={used('NURSE')} max={ent.limits.nurses} />
          </Card>

          <Card style={s.stack}>
            <AppText variant="h3">Qué incluye tu plan</AppText>
            {Object.entries(ent.features)
              .sort(([a], [b]) => Number(SAFETY.includes(b)) - Number(SAFETY.includes(a)))
              .map(([key, on]) => (
                <View key={key} style={s.row} accessible accessibilityLabel={`${FEATURE_NAME[key] ?? key}: ${on ? 'incluido' : 'requiere otro plan'}`}>
                  <Icon name={on ? 'check' : 'lock'} size={18} color={on ? t.c.text : t.c.muted} />
                  <AppText variant="body" color={on ? t.c.text : t.c.muted} style={s.flex}>
                    {FEATURE_NAME[key] ?? key}
                  </AppText>
                  {on ? null : (
                    <AppText variant="caption" color={t.c.muted}>
                      Requiere otro plan
                    </AppText>
                  )}
                </View>
              ))}
          </Card>

          <AppText variant="secondary" color={t.c.muted}>
            Lo que incluye cada plan lo decide BUDDY en su servidor; aquí ves siempre lo vigente para tu cuenta.
          </AppText>
          {FEATURES.checkout ? (
            <>
              <Button label={open ? 'Ocultar beneficios y precios' : 'Ver beneficios y precios'} variant={open ? 'ghost' : undefined} onPress={() => setOpen((v) => !v)} />
              {open ? <PlanCatalog ent={ent} planName={(p) => PLAN_NAME[p]} featureName={(k) => FEATURE_NAME[k] ?? k} /> : null}
            </>
          ) : (
            <AppText variant="secondary" color={t.c.muted}>
              Por ahora no se puede cambiar de plan desde la app.
            </AppText>
          )}
        </>
      )}
    </ScreenContainer>
  );
}

function Limit({ label, used, max }: { label: string; used: number | null; max: number }) {
  return (
    <View style={s.row}>
      <AppText variant="body" style={s.flex}>
        {label}
      </AppText>
      <AppText variant="bodyStrong">{used === null ? `hasta ${max}` : `${used} de ${max}`}</AppText>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
});
