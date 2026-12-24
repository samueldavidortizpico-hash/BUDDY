/**
 * Avisos del modo servidor dentro de las pantallas (no dibujan nada en modo local):
 * - `SyncNotice`: qué pasa con los datos. Nunca falla en silencio: sin conexión, cambios sin enviar, cambios de otra persona,
 *   algo que el servidor no aceptó o falta de consentimiento.
 * - `CareDataConsent`: el adulto mayor decide si su familia ve sus medicamentos y sus tomas. Solo él; revocable.
 */
import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { consentProof, getConsent, grantConsent, type Consent } from '@/api';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Icon } from '@/components/icon';
import { FEATURES } from '@/config/features';
import { strings } from '@/i18n';
import { useDb } from '@/infrastructure/local/db';
import { clearSyncNotices, syncNow, useSyncStatus } from '@/sync';
import { spacing } from '@/theme';

/**
 * Texto exacto que acepta el adulto mayor. Se envía su sha256 con la versión vigente de `GET /app-config` (contrato 1.0.0): si el
 * texto cambia, el backend debe fijar el hash nuevo (docs/backend/README.md) y a quien ya aceptó se le vuelve a pedir.
 */
export const CARE_DATA_TEXT =
  'Si aceptas, tu familia podrá ver tus medicamentos, tus horarios y si confirmaste cada toma, para estar pendiente de ti. BUDDY empieza a recordarte tus medicamentos cuando aceptas: si no aceptas, no te avisa. Puedes dejar de compartir cuando quieras.';

const T = {
  offline: (n: number) =>
    n ? `Sin conexión. ${n === 1 ? 'Un cambio quedó guardado en este celular y se enviará' : `${n} cambios quedaron guardados en este celular y se enviarán`} al volver internet.` : 'Sin conexión. Lo que ves puede no estar al día.',
  error: 'No pude comunicarme con BUDDY. Lo intento de nuevo en unos minutos.',
  conflicts: 'Otra persona cambió algo antes que tú. Te mostramos lo más reciente: revísalo.',
  rejected: 'Algunos cambios no se pudieron guardar en BUDDY. Revísalos y vuelve a intentarlo.',
  blocked: (n: string) =>
    `Tu plan no tiene cupo para ${n}. Todo quedó guardado solo en este celular y BUDDY no le avisa todavía. Revisa "Mis personas": si sobra alguien, quítalo y ${n} se envía sola.`,
  noProfile: 'Falta terminar tu registro. Revisa la conexión: lo completamos en cuanto se pueda.',
  retry: 'Intentar ahora',
  ok: 'Entendido',
};

export function SyncNotice({ elderId }: { elderId?: string | null }) {
  const s = useSyncStatus();
  const router = useRouter();
  const name = useDb((x) => (elderId ? x.elders[elderId]?.firstName : undefined)) ?? 'tu familiar';
  if (!FEATURES.serverData || s.phase === 'off') return null;
  const lines: string[] = [];
  if (s.phase === 'offline') lines.push(T.offline(s.pending));
  if (s.phase === 'error') lines.push(T.error);
  if (s.noProfile) lines.push(T.noProfile);
  if (elderId && s.blocked.includes(elderId)) lines.push(T.blocked(name));
  const consent = !!elderId && s.consentPending.includes(elderId);
  const notices = [s.conflicts ? T.conflicts : null, s.rejected.length ? T.rejected : null].filter((x): x is string => !!x);
  if (!lines.length && !notices.length) return consent ? <ConsentMissing elderId={elderId!} name={name} /> : null;
  return (
    <View style={styles.card}>
    <Card variant="tint" tone="yellow" style={styles.card}>
      <View accessibilityLiveRegion="polite" style={styles.stack}>
        {[...lines, ...notices].map((l) => (
          <AppText key={l} variant="secondaryStrong">
            {l}
          </AppText>
        ))}
      </View>
      <View style={styles.row}>
        {s.phase === 'offline' || s.phase === 'error' ? <Button label={T.retry} size="sm" variant="tonal" tone="yellow" onPress={() => void syncNow()} /> : null}
        {elderId && s.blocked.includes(elderId) ? <Button label="Ver mis personas" size="sm" variant="tonal" tone="yellow" onPress={() => router.push('/settings/people' as Href)} /> : null}
        {notices.length ? <Button label={T.ok} size="sm" variant="ghost" onPress={clearSyncNotices} /> : null}
      </View>
    </Card>
    {consent ? <ConsentMissing elderId={elderId!} name={name} /> : null}
    </View>
  );
}

/** ¿Falta que esta persona acepte compartir? Mientras tanto no hay tomas ni recordatorios. */
export const useConsentPending = (elderId?: string | null) => useSyncStatus((s) => !!elderId && s.consentPending.includes(elderId));

/** Lo que falta para que empiecen los recordatorios, en orden y con el botón que lo destraba. */
function ConsentMissing({ elderId, name }: { elderId: string; name: string }) {
  const router = useRouter();
  const meds = useDb((x) => Object.values(x.medications).filter((m) => m.elderId === elderId && !m.deletedAt).length);
  const steps = [
    { done: meds > 0, text: meds ? `${meds === 1 ? 'Un medicamento guardado' : `${meds} medicamentos guardados`}` : `Agregar los medicamentos de ${name}` },
    { done: false, text: `${name} abre BUDDY en su celular, elige "Adulto mayor" y entra con su código` },
    { done: false, text: `${name} toca "Sí, compartir con mi familia"` },
  ];
  return (
    <Card variant="tint" tone="yellow" style={styles.card}>
      <AppText variant="h3" accessibilityRole="header">
        {meds ? `Guardado, falta que ${name} acepte` : `Falta que ${name} acepte`}
      </AppText>
      <AppText variant="secondary">{`Hasta entonces BUDDY no le recuerda sus medicamentos y aquí no verás sus tomas.`}</AppText>
      {steps.map((x) => (
        <View key={x.text} style={styles.step} accessible accessibilityLabel={`${x.done ? 'Listo' : 'Falta'}: ${x.text}`}>
          <Icon name={x.done ? 'check' : 'clock'} size={20} />
          <AppText variant="secondaryStrong" style={styles.flex}>
            {x.text}
          </AppText>
        </View>
      ))}
      <Button label={`Ver el código de ${name}`} icon="lock" size="md" onPress={() => router.push({ pathname: '/settings/access/[elderId]', params: { elderId } } as unknown as Href)} />
    </Card>
  );
}

/** Solo en la sesión del adulto mayor, con servidor. Si ya aceptó (o dijo "Ahora no" en esta apertura), no dibuja nada. */
export function CareDataConsent() {
  const [consent, setConsent] = useState<Consent | null>(null);
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);

  useEffect(() => {
    if (!FEATURES.serverData) return;
    let alive = true;
    getConsent('CARE_DATA').then(
      (c) => alive && setConsent(c),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);

  const renewal = consent?.status === 'GRANTED' && consent.needsRenewal === true;
  if (!FEATURES.serverData || !consent || (consent.status === 'GRANTED' && !renewal)) return null;
  // "Ahora no" no puede dejarlo creyendo que BUDDY ya le avisa.
  if (later) {
    if (renewal) return null;
    return (
      <Card variant="tint" tone="yellow" style={styles.card}>
        <AppText variant="bodyStrong">BUDDY todavía no te recuerda tus medicamentos.</AppText>
        <Button label="Ver qué falta" size="elder" variant="tonal" tone="yellow" onPress={() => setLater(false)} />
      </Card>
    );
  }

  const accept = async () => {
    setBusy(true);
    setProblem(false);
    try {
      setConsent(await grantConsent('CARE_DATA', await consentProof('CARE_DATA', CARE_DATA_TEXT)));
      void syncNow();
    } catch {
      setProblem(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={styles.card}>
      <AppText variant="h3" accessibilityRole="header">
        ¿Compartes tus medicamentos con tu familia?
      </AppText>
      {renewal ? <AppText variant="secondaryStrong">Actualizamos este texto. Léelo y confírmalo; mientras tanto se sigue compartiendo como antes.</AppText> : null}
      <AppText variant="body">{CARE_DATA_TEXT}</AppText>
      <AppText variant="secondary">{strings.legal.draft}</AppText>
      {problem ? (
        <AppText variant="secondaryStrong" accessibilityLiveRegion="assertive">
          No se pudo guardar. Revisa la conexión e inténtalo de nuevo.
        </AppText>
      ) : null}
      <Button label="Sí, compartir con mi familia" size="elder" loading={busy} onPress={accept} />
      <Button label="Ahora no" size="elder" variant="ghost" disabled={busy} onPress={() => setLater(true)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  stack: { gap: spacing.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1, minWidth: 0 },
});
