import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ScreenContainer } from '@/components/screen-container';
import { ScreenHeader } from '@/components/screen-header';
import { FEATURES } from '@/config/features';
import { heightText, weightText } from '@/domain/measure';
import { formatPhone } from '@/domain/validation';
import { strings } from '@/i18n';
import { useElders, useRecords } from '@/state/data';
import { useUnits } from '@/state/units';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/provider';
import { ageOn, formatLongDate, parseISODate } from '@/utils/dates';

const P = strings.profile;
const W = strings.setup.who;
const H = strings.setup.health;

/** Quién es la persona, en una página: para quien la acompaña y para mostrarle al médico. Solo lo que escribió su familia. */
export default function ElderProfile() {
  const router = useRouter();
  const t = useTheme();
  const { elderId } = useLocalSearchParams<{ elderId: string }>();
  const elder = useElders().find((e) => e.id === elderId);
  const contacts = useRecords('contacts', { elderId: elderId ?? null });
  const units = useUnits();
  if (!elder) return null;
  const birth = elder.birthDate ? parseISODate(elder.birthDate) : null;
  const age = elder.birthDate ? ageOn(elder.birthDate, new Date()) : elder.age;
  const edit = (step: 'who' | 'health') => router.push({ pathname: '/setup', params: { elderId: elder.id, step } } as unknown as Href);
  const list = (values: string[]) => values.join(', ');
  return (
    <ScreenContainer header={<ScreenHeader title={P.title(elder.firstName)} fallback="/settings/people" />}>
      <View style={s.stack}>
        <View>
          <AppText variant="h1">{`${elder.firstName} ${elder.lastName}`.trim()}</AppText>
          <AppText variant="body" color={t.c.muted}>{elder.relation === 'other' ? elder.relationOther || W.relations.other : W.relations[elder.relation]}</AppText>
        </View>
        <Card variant="gradient" domain="contact" style={s.card}>
          <AppText variant="h3" accessibilityRole="header" color={t.domains.contact.text}>{P.about(elder.firstName)}</AppText>
          <AppText variant="body" color={elder.bio ? t.domains.contact.text : t.domains.contact.muted}>{elder.bio || P.aboutEmpty}</AppText>
        </Card>
        <Card style={s.card}>
          <AppText variant="h3" accessibilityRole="header">{P.data}</AppText>
          <Fact label={P.age} value={age ? W.ageUnit(age) : ''} note={birth ? formatLongDate(birth) : ''} />
          <Fact label={W.weight} value={elder.weightKg ? weightText(elder.weightKg, units.weight) : ''} />
          <Fact label={W.height} value={elder.heightCm ? heightText(elder.heightCm, units.height) : ''} />
          <Fact label={W.phone} value={elder.phone ? formatPhone(elder.phone) : ''} />
          <Button label={P.edit} icon="pencil" variant="ghost" size="md" onPress={() => edit('who')} />
        </Card>
        <Card style={s.card}>
          <AppText variant="h3" accessibilityRole="header">{P.health}</AppText>
          <Fact label={H.allergies} value={list([...elder.allergies, ...elder.foodAllergies])} />
          <Fact label={H.conditions} value={list(elder.conditions)} />
          <Fact label={H.avoid} value={list(elder.avoid)} />
          <Fact label={H.surgeries} value={list(elder.surgeries)} />
          <Fact label={P.doctor} value={elder.doctor} />
          <Fact label={P.insurer} value={elder.insurer} />
          <Button label={P.editHealth} icon="pencil" variant="ghost" size="md" onPress={() => edit('health')} />
        </Card>
        <Card style={s.card}>
          <AppText variant="h3" accessibilityRole="header">{P.contacts}</AppText>
          {contacts.length ? (
            contacts.map((c) => (
              <View key={c.id} style={s.contact}>
                <Fact label={c.relation || strings.setup.contacts.name} value={c.name} note={formatPhone(c.phone)} />
                <Button label="Llamar" accessibilityHint={c.name} icon="phone" size="md" variant="tonal" onPress={() => void Linking.openURL(`tel:${c.phone.replace(/[^\d+]/g, '')}`)} />
              </View>
            ))
          ) : (
            <AppText variant="body" color={t.c.muted}>{P.empty}</AppText>
          )}
        </Card>
        {FEATURES.serverData ? <AppText variant="secondary" color={t.c.muted}>{P.local}</AppText> : null}
      </View>
    </ScreenContainer>
  );
}

/** Un dato que falta dice "Sin registrar": nunca se lee como "no tiene alergias". */
function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value || P.empty}${note ? `, ${note}` : ''}`} style={s.fact}>
      <AppText variant="secondary" color={t.c.muted}>{label}</AppText>
      <AppText variant="bodyStrong" color={value ? t.c.text : t.c.muted}>{value || P.empty}</AppText>
      {note ? <AppText variant="secondary" color={t.c.muted}>{note}</AppText> : null}
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: spacing.lg },
  card: { gap: spacing.md },
  fact: { flexShrink: 1 },
  contact: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});
