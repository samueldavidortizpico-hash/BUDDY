/**
 * Cómo suena la hora del medicamento en ESTE celular, y qué puede callarla: permiso de pantalla completa, ahorro de batería e
 * inicio automático (Samsung y Xiaomi). Va en Opciones > Permisos del adulto mayor y en Ajustes > Notificaciones del cuidador.
 */
import { useEffect, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { useToast } from '@/components/feedback';
import { Toggle } from '@/components/forms';
import { Icon } from '@/components/icon';
import { IconTile } from '@/components/icon-tile';
import { PressableScale } from '@/components/pressable-scale';
import { BACKEND_CONFIG } from '@/config/env';
import { updateElder } from '@/api';
import { NOTICE_MIN, type AlarmProfile } from '@/domain/alarm';
import type { Elder } from '@/domain/types';
import { openBatterySettings, openMakerSettings, phoneAlarmState, testAlarm, type PhoneAlarmState } from '@/infrastructure/alarm';
import { notificationPermission } from '@/infrastructure/notifications';
import { strings } from '@/i18n';
import { PRESET_OF, useAlarmStore } from '@/state/alarm';
import { syncNow } from '@/sync';
import { radius, spacing, touch } from '@/theme';
import { makeStyles, useTheme } from '@/theme/provider';

const A = strings.alarm;
const PROFILES: AlarmProfile[] = ['normal', 'soft', 'insistent'];

export type Maker = 'samsung' | 'xiaomi' | 'other';
/** Xiaomi vende también como Redmi y POCO, con los mismos ajustes. */
export const makerOf = (name: string | undefined): Maker => (/samsung/i.test(name ?? '') ? 'samsung' : /xiaomi|redmi|poco/i.test(name ?? '') ? 'xiaomi' : 'other');
const thisMaker = () => makerOf((Platform.constants as { Manufacturer?: string }).Manufacturer);

/**
 * `elder`: lo abre el cuidador en SU celular, con servidor. La alarma suena en el del adulto mayor: solo se puede elegir si el servidor
 * guarda el perfil (contrato 1.1.0); si no, se dice dónde. Sin `elder`: el celular que suena.
 */
export function AlarmSettings({ elder }: { elder?: Elder }) {
  return elder ? <RemoteAlarm elder={elder} /> : <LocalAlarm />;
}

function Options({ value, onChange, busy }: { value: AlarmProfile | null; onChange: (k: AlarmProfile) => void; busy?: boolean }) {
  const t = useTheme();
  const s = useStyles();
  return (
    <View accessibilityRole="radiogroup" style={s.stack}>
      {PROFILES.map((k) => {
        const on = value === k;
        return (
          <PressableScale key={k} disabled={busy} onPress={() => onChange(k)} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: busy }} accessibilityLabel={`${A.profiles[k].name}. ${A.profiles[k].body}`} style={[s.option, on && s.optionOn]}>
            <Icon name={on ? 'check' : 'bell'} size={24} color={on ? t.ink.mint : t.c.muted} />
            <View style={s.flex}>
              <AppText variant="bodyStrong">{A.profiles[k].name}</AppText>
              <AppText variant="secondary" color={t.c.muted}>{A.profiles[k].body}</AppText>
            </View>
          </PressableScale>
        );
      })}
    </View>
  );
}

const nameOf = (preset: string | null) => PROFILES.find((k) => PRESET_OF[k] === preset) ?? null;
const afterText = (min: number) => (BACKEND_CONFIG.stage === 'dev' ? `${A.after(min)} ${A.simulated}` : A.after(min));

function RemoteAlarm({ elder }: { elder: Elder }) {
  const t = useTheme();
  const s = useStyles();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const saved = elder.remote?.alarmProfile;
  const choose = async (k: AlarmProfile) => {
    setBusy(true);
    try {
      await updateElder(elder.id, { alarmProfile: { preset: PRESET_OF[k] } });
      await syncNow();
      toast({ message: A.saved(elder.firstName), icon: 'check' });
    } catch {
      toast({ message: A.saveError, icon: 'info' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={s.stack}>
      <View style={s.head}>
        <IconTile icon="clock" domain="medication" />
        <View style={s.flex}>
          <AppText variant="h3" accessibilityRole="header">{A.title}</AppText>
          <AppText variant="secondary" color={t.c.muted}>{saved ? A.forElder(elder.firstName) : A.chooseThere(elder.firstName)}</AppText>
        </View>
      </View>
      {saved ? <Options value={nameOf(saved.preset)} onChange={(k) => void choose(k)} busy={busy} /> : null}
      <AppText variant="secondary" color={t.c.muted}>{afterText(saved?.caregiverNoticeMin ?? NOTICE_MIN)}</AppText>
    </Card>
  );
}

function LocalAlarm() {
  const t = useTheme();
  const s = useStyles();
  const toast = useToast();
  const profile = useAlarmStore((x) => x.profile);
  const setProfile = useAlarmStore((x) => x.setProfile);
  const showMed = useAlarmStore((x) => x.showMed);
  const setShowMed = useAlarmStore((x) => x.setShowMed);
  const server = useAlarmStore((x) => x.server);
  const chosen = server ? nameOf(server.preset) : null;
  const android = Platform.OS === 'android';
  return (
    <Card style={s.stack}>
      <View style={s.head}>
        <IconTile icon="clock" domain="medication" />
        <View style={s.flex}>
          <AppText variant="h3" accessibilityRole="header">{A.title}</AppText>
          <AppText variant="secondary" color={t.c.muted}>{android ? A.body : A.bodyIos}</AppText>
        </View>
      </View>
      {android ? (
        <>
          {server ? <AppText variant="bodyStrong">{A.chosen(chosen ? A.profiles[chosen].name : A.custom)}</AppText> : <Options value={profile} onChange={setProfile} />}
          <View style={s.head}>
            <View style={s.flex}>
              <AppText variant="bodyStrong">{A.showMed}</AppText>
              <AppText variant="secondary" color={t.c.muted}>{A.showMedHint}</AppText>
            </View>
            <Toggle value={showMed} onChange={setShowMed} label={A.showMed} />
          </View>
          <AppText variant="secondary" color={t.c.muted}>{afterText(server?.caregiverNoticeMin ?? NOTICE_MIN)}</AppText>
          <Button
            label={A.test}
            icon="play"
            variant="tonal"
            onPress={async () => {
              const ok = (await notificationPermission(true)) === 'granted' && (await testAlarm().catch(() => false));
              toast({ message: ok ? A.testing : A.testFailed, icon: ok ? 'check' : 'info' });
            }}
          />
        </>
      ) : null}
    </Card>
  );
}

/** Lo que puede callar la alarma en este celular, con su estado real cuando Android lo dice. Solo Android. */
export function PhoneGuide() {
  const t = useTheme();
  const s = useStyles();
  const [state, setState] = useState<PhoneAlarmState>({ fullScreen: null, batterySaver: null });
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let alive = true;
    const read = () => void phoneAlarmState().then((x) => alive && setState(x));
    read();
    const sub = AppState.addEventListener('change', (x) => x === 'active' && read()); // al volver de los ajustes
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  if (Platform.OS !== 'android') return null;
  const maker = thisMaker();
  return (
    <Card style={s.stack}>
      <View style={s.head}>
        <IconTile icon="shield" domain="activity" />
        <View style={s.flex}>
          <AppText variant="h3" accessibilityRole="header">{A.guideTitle}</AppText>
          <AppText variant="secondary" color={t.c.muted}>{A.guideBody}</AppText>
        </View>
      </View>
      <Step done={state.fullScreen} title={A.fullTitle} body={state.fullScreen ? A.fullOn : A.fullOff} action={state.fullScreen ? undefined : A.openSettings} onPress={() => void Linking.openSettings()} />
      <Step done={state.batterySaver === null ? null : !state.batterySaver} title={A.batteryTitle} body={state.batterySaver === false ? A.batteryOn : A.battery[maker]} action={state.batterySaver === false ? undefined : A.openBattery} onPress={() => void openBatterySettings()} />
      {maker === 'other' ? null : <Step done={null} title={A.autoTitle[maker]} body={A.auto[maker]} action={A.openMaker} onPress={() => void openMakerSettings()} />}
    </Card>
  );
}

function Step({ done, title, body, action, onPress }: { done: boolean | null; title: string; body: string; action?: string; onPress: () => void }) {
  const t = useTheme();
  const s = useStyles();
  return (
    <View style={s.step}>
      <View style={s.head}>
        <Icon name={done ? 'check' : done === false ? 'warning' : 'info'} size={22} color={done ? t.ink.mint : done === false ? t.ink.yellow : t.c.muted} />
        <AppText variant="bodyStrong" style={s.flex}>{title}</AppText>
      </View>
      <AppText variant="secondary">{body}</AppText>
      {action ? <Button label={action} variant="ghost" size="md" onPress={onPress} accessibilityHint={title} /> : null}
    </View>
  );
}

const useStyles = makeStyles((t) =>
  StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    stack: { gap: spacing.md },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touch.elderMin, padding: spacing.md, borderRadius: radius.input, backgroundColor: t.c.surface, ...t.hairline },
    optionOn: { borderWidth: 2, borderColor: t.hc ? t.c.text : t.c.mint, backgroundColor: t.hc ? t.c.bg : t.c.mintPale },
    step: { gap: spacing.sm, paddingTop: spacing.md, borderTopWidth: t.borderWidth, borderTopColor: t.c.border },
  }),
);
