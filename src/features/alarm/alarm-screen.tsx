/**
 * Pantalla de alarma a pantalla completa, también con el celular bloqueado. Una idea: la hora, enorme, y qué hacer. Aquí NO se
 * confirma la toma: eso pasa dentro de BUDDY, donde se ve cuál es y cuánto. El nombre, la foto y la descripción solo aparecen si
 * el cuidador activó "Mostrar el nombre del medicamento" (buddy-medical-safety: sobre el bloqueo, apagado por defecto).
 */
import { Image } from 'expo-image';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, BackHandler, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { PulseRings } from '@/components/charts';
import { Icon } from '@/components/icon';
import { kit, shownIds, TEST_ALARM } from '@/infrastructure/alarm';
import { db, useDb } from '@/infrastructure/local/db';
import { silenceServerDose } from '@/infrastructure/notifications';
import { useAlarmStore } from '@/state/alarm';
import { radius, spacing } from '@/theme';
import { useTheme } from '@/theme/provider';
import { formatClock, toClock } from '@/utils/dates';

const INK = '#FFFFFF';
const SOFT = '#BFE9E0';

export function AlarmScreen() {
  const t = useTheme();
  const [ids, setIds] = useState<string[]>([]);
  const refresh = useCallback(() => {
    void shownIds().then((all) => setIds(all.filter((id) => id.startsWith('toma|') || id === TEST_ALARM)));
  }, []);
  // La actividad se reutiliza: el siguiente timbre vuelve a leer qué está sonando.
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  const doses = ids.filter((id) => id.startsWith('toma|')).map((id) => id.split('|'));
  const dueAt = doses[0]?.[2];
  const test = !doses.length && ids.includes(TEST_ALARM);

  const silence = async () => {
    await Promise.all(doses.map(([, , , occId]) => silenceServerDose(occId, false).catch(() => undefined)));
    await kit()?.default.cancelNotification(TEST_ALARM).catch(() => undefined);
  };
  const open = async () => {
    await silence();
    await Linking.openURL('buddy:///elder').catch(() => undefined);
  };

  const bg = t.hc ? t.c.bg : '#062639';
  const ink = t.hc ? t.c.text : INK;
  return (
    <SafeAreaView style={[s.root, { backgroundColor: bg }]}>
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.bell}>
          <PulseRings size={96} color={t.hc ? t.c.text : '#2BC4B4'} />
          <View style={[s.bellDot, { backgroundColor: t.hc ? t.c.bg : '#0B5F73' }]}>
            <Icon name="meds" color={ink} size={44} />
          </View>
        </View>
        <AppText variant="heroL" color={ink} align="center" style={s.time}>{formatClock(toClock(dueAt ? new Date(dueAt) : new Date()))}</AppText>
        <AppText variant="h1" color={ink} align="center" accessibilityRole="header">{test ? 'Prueba de alarma' : 'Hora de tu medicamento'}</AppText>
        {doses.map(([, , , occId]) => <DoseDetail key={occId} occId={occId} ink={ink} />)}
        <View style={s.actions}>
          {test ? null : <Button label="Abrir BUDDY y confirmar" icon="check" size="elder" onPress={() => void open()} />}
          <Button label={test ? 'Se ve y se oye bien' : 'Silenciar por ahora'} icon={test ? 'check' : 'bell'} size="elder" variant="white" onPress={() => void silence().then(() => BackHandler.exitApp())} />
        </View>
        {test ? null : <AppText variant="body" color={t.hc ? t.c.text : SOFT} align="center">Si está bloqueado, el celular te pedirá la clave. Vuelve a sonar en unos minutos si no confirmas.</AppText>}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Lo que dejó el cuidador para reconocerlo. Solo con su permiso de mostrar el nombre, y si los datos ya están en este celular. */
function DoseDetail({ occId, ink }: { occId: string; ink: string }) {
  const ready = useSyncExternalStore(db.onReady, db.isReady, db.isReady);
  const dose = useDb((x) => x.doses[occId]);
  const med = useDb((x) => (dose ? x.medications[dose.medicationId] : undefined));
  const here = useAlarmStore((x) => x.showMed);
  const byCaregiver = useDb((x) => (dose?.elderId ? x.elders[dose.elderId]?.screen.showMedName === true : false));
  const show = here || byCaregiver;
  if (!ready || !med || !show) return null;
  return (
    <View style={s.dose}>
      {med.photoUri ? <Image source={{ uri: med.photoUri }} style={s.photo} contentFit="cover" accessibilityLabel={`Foto de ${med.name}`} /> : null}
      <AppText variant="h2" color={ink} align="center">{med.name}</AppText>
      {med.description ? <AppText variant="body" color={ink} align="center">{med.description}</AppText> : null}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  body: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: spacing.lg, padding: spacing.xl },
  bell: { width: 200, height: 170, alignItems: 'center', justifyContent: 'center' },
  bellDot: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  time: { fontVariant: ['tabular-nums'] },
  dose: { alignItems: 'center', gap: spacing.sm, alignSelf: 'stretch' },
  photo: { width: '100%', height: 200, borderRadius: radius.card },
  actions: { alignSelf: 'stretch', gap: spacing.md, marginTop: spacing.md },
});
