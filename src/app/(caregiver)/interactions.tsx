/**
 * Revisión de interacciones (contrato 1.1.0, G). Reglas de buddy-medical-safety: cada aviso va con su cita y su fuente, la severidad es
 * la sección de la etiqueta, el aviso del servidor se ve siempre, y ni una lista vacía ni una falla se muestran como "seguro".
 */
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { ApiError, checkInteractions, markInteractionCheck, updateElder, type ApiErrorCode, type InteractionCheck } from '@/api';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { useToast } from '@/components/feedback';
import { YesNoSwitch } from '@/components/forms';
import { ScreenContainer } from '@/components/screen-container';
import { ScreenHeader } from '@/components/screen-header';
import { FEATURES } from '@/config/features';
import { strings } from '@/i18n';
import { useActiveElder } from '@/state/data';
import { syncNow } from '@/sync';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/provider';

const I = strings.interactions;
const errorText = (code: ApiErrorCode, name: string): string =>
  code === 'AI_CONSENT_PENDING' ? I.consent(name)
  : code === 'AI_DISABLED' ? I.disabled
  : code === 'PLAN_REQUIRED' ? I.plan
  : code === 'THROTTLED' ? I.tooMany
  : I.unavailable;

export default function InteractionsRoute() {
  const elder = useActiveElder();
  const t = useTheme();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<InteractionCheck | null>(null);
  if (!FEATURES.serverData || !elder) return <Redirect href="/" />;
  const ai = elder.remote?.ai;
  const name = elder.firstName;

  const turn = async (on: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await updateElder(elder.id, { aiEnabled: on });
      if (!on) setCheck(null);
      await syncNow();
    } catch {
      setError(I.saveError);
    } finally {
      setBusy(false);
    }
  };
  const review = async () => {
    setBusy(true);
    setError(null);
    setCheck(null); // un resultado viejo no puede quedarse en pantalla si esta revisión falla
    try {
      const r = await checkInteractions(elder.id);
      setCheck(r);
      void markInteractionCheck(elder.id, r.checkId, 'SEEN').catch(() => undefined);
    } catch (e) {
      setError(errorText(e instanceof ApiError ? e.code : 'UNKNOWN', name));
    } finally {
      setBusy(false);
    }
  };
  const consult = async (checkId: string) => {
    try {
      await markInteractionCheck(elder.id, checkId, 'WILL_CONSULT');
      toast({ message: I.consultSaved, icon: 'check' });
    } catch {
      toast({ message: I.saveError, icon: 'info' });
    }
  };

  return (
    <ScreenContainer header={<ScreenHeader title={I.title} fallback="/routine" />}>
      <View style={s.stack}>
        <AppText variant="body">{I.intro}</AppText>
        {!ai?.available ? (
          <Card variant="tint" tone="yellow" style={s.stack}>
            <AppText variant="h3">{I.notYet}</AppText>
            <AppText variant="secondary">{I.notYetBody}</AppText>
          </Card>
        ) : (
          <Card style={s.stack}>
            <YesNoSwitch label={I.use} value={ai.enabled} onChange={(v) => { if (!busy) void turn(v); }} />
            <AppText variant="secondary" color={t.c.muted}>{I.sends}</AppText>
            {ai.enabled && ai.consent !== 'GRANTED' ? <AppText variant="secondaryStrong">{I.consent(name)}</AppText> : null}
            <Button label={I.review} icon="search" loading={busy} disabled={!ai.enabled || ai.consent !== 'GRANTED'} onPress={() => void review()} />
          </Card>
        )}
        {error ? (
          <Card variant="tint" tone="yellow">
            <AppText variant="bodyStrong" accessibilityLiveRegion="assertive">{error}</AppText>
          </Card>
        ) : null}
        {check ? <Result check={check} onConsult={() => void consult(check.checkId)} /> : null}
        {FEATURES.level2Review ? <AppText variant="caption" color={t.c.muted}>{I.classRules}</AppText> : null}
      </View>
    </ScreenContainer>
  );
}

function Result({ check, onConsult }: { check: InteractionCheck; onConsult: () => void }) {
  const t = useTheme();
  // Un valor que esta versión no conoce cuenta como sin información: nunca se da por revisado.
  const missing = check.checked.filter((c) => c.coverage !== 'LABEL');
  return (
    <View style={s.stack} accessibilityLiveRegion="polite">
      <Card variant="tint" tone="yellow"><AppText variant="bodyStrong">{check.notice}</AppText></Card>
      {missing.length || check.status !== 'COMPLETE' ? (
        <Card style={s.tight}>
          <AppText variant="h3">{I.incomplete}</AppText>
          {missing.map((m, i) => <AppText key={`${m.name}-${i}`} variant="secondary">{m.coverage === 'FAILED' ? I.notConsulted(m.name) : I.noInfo(m.name)}</AppText>)}
        </Card>
      ) : null}
      {!check.findings.length ? <AppText variant="bodyStrong">{check.status === 'UNAVAILABLE' ? I.nothingChecked : I.empty}</AppText> : null}
      {check.findings.map((f) => (
        <Card key={f.findingId} style={s.tight}>
          <AppText variant="h3" accessibilityRole="header">{f.medicines.map((m) => m.name).join(' + ')}</AppText>
          <AppText variant="secondaryStrong">{f.kind === 'SAME_INGREDIENT' ? I.same : I.severity[f.severity ?? 'NOT_STATED']}</AppText>
          {f.summary ? (
            <>
              <AppText variant="captionStrong">{I.byAi}</AppText>
              <AppText variant="body">{f.summary.text}</AppText>
            </>
          ) : null}
          {f.quote ? (
            <>
              <AppText variant="captionStrong">{I.quote}</AppText>
              <AppText variant="secondary">{`“${f.quote}”`}</AppText>
            </>
          ) : null}
          <AppText variant="caption" color={t.c.muted}>{I.source(f.source.name, f.source.id, f.source.version ?? f.source.date)}</AppText>
          {f.source.url?.startsWith('https://') ? <Button label={I.openSource} size="sm" variant="ghost" onPress={() => { void Linking.openURL(f.source.url!); }} /> : null}
        </Card>
      ))}
      <AppText variant="bodyStrong">{I.askDoctor}</AppText>
      {check.findings.length ? <Button label={I.willConsult} variant="tonal" onPress={onConsult} /> : null}
    </View>
  );
}

const s = StyleSheet.create({ stack: { gap: spacing.md }, tight: { gap: spacing.sm } });
