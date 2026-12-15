/** Mantiene al día los avisos locales mientras la app vive y, si suenan en otro celular, lo pregunta. No dibuja nada más. */
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ScreenContainer } from '@/components/screen-container';
import { spacing } from '@/theme';

import { continueWithoutReminders, startReminders, takeReminders, useReminders } from './index';

export default function ReminderGate() {
  const displaced = useReminders((r) => r.status === 'displaced');
  useEffect(startReminders, []);
  return displaced ? <DisplacedScreen /> : null;
}

function DisplacedScreen() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const take = async () => {
    setBusy(true);
    setProblem(null);
    const result = await takeReminders().catch(() => 'failed' as const);
    if (result === 'no_permission') setProblem('Este celular no tiene permiso para mostrar avisos. Actívalo en los ajustes del celular y vuelve a intentarlo.');
    if (result === 'failed') setProblem('No se pudo cambiar. Revisa la conexión a internet y vuelve a intentarlo.');
    setBusy(false);
  };

  return (
    // Sin cierre con "atrás": hay que elegir, para que nadie crea que aquí van a sonar.
    <Modal visible animationType="fade" onRequestClose={() => undefined}>
      <ScreenContainer contentStyle={s.content}>
        <AppText variant="h1">Los recordatorios suenan en otro celular</AppText>
        <AppText variant="h3">En este celular ya no van a sonar. Puedes seguir viendo y marcando tus medicamentos.</AppText>
        {problem ? <AppText variant="bodyStrong" accessibilityLiveRegion="assertive">{problem}</AppText> : null}
        <View style={s.actions}>
          <Button label="Usar este celular" size="elder" loading={busy} onPress={take} />
          <Button label="Seguir sin recordatorios" size="elder" variant="outline" disabled={busy} onPress={() => void continueWithoutReminders()} />
        </View>
      </ScreenContainer>
    </Modal>
  );
}

const s = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', gap: spacing.lg },
  actions: { gap: spacing.md },
});
