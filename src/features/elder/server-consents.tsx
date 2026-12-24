/**
 * Permisos que solo puede dar el adulto mayor, desde su cuenta (contrato 1.1.0, E): su última posición y la inteligencia artificial.
 * Cada uno se acepta y se retira por separado. El texto que se ve es el que se firma (`consentProof`): si cambia, avisar al abogado.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { consentProof, getConsent, grantConsent, revokeConsent, type Consent } from '@/api';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { IconTile } from '@/components/icon-tile';
import type { IconName } from '@/components/icon';
import { currentFix } from '@/infrastructure/location';
import { strings } from '@/i18n';
import { spacing, type Domain } from '@/theme';

type Kind = 'LOCATION' | 'AI';
export const CONSENT_TEXT: Record<Kind, string> = {
  LOCATION:
    'Si aceptas, tu familia podrá pedir tu última posición para cuidarte. BUDDY la toma una sola vez cada vez que la piden y solo con BUDDY abierto: no te sigue. Se guarda únicamente la última y se borra a los 7 días. Puedes retirar tu aceptación cuando quieras y se borra en ese momento.',
  AI: 'Si aceptas, BUDDY enviará los nombres de tus medicamentos y los datos mínimos de salud que hagan falta a un proveedor de inteligencia artificial, para buscar avisos de interacciones y resumirlos. La inteligencia artificial puede equivocarse: no receta, no diagnostica y no cambia tus dosis. Puedes retirar tu aceptación cuando quieras.',
};
const C = strings.elderConsents;
const LOOK: Record<Kind, { icon: IconName; domain: Domain }> = { LOCATION: { icon: 'location', domain: 'activity' }, AI: { icon: 'sparkle', domain: 'mood' } };

export function ServerConsent({ type }: { type: Kind }) {
  const [consent, setConsent] = useState<Consent | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getConsent(type).then(
      (c) => alive && setConsent(c),
      () => alive && setMessage(C.cannotRead),
    );
    return () => {
      alive = false;
    };
  }, [type]);

  const granted = consent?.status === 'GRANTED';
  const renew = granted && consent.needsRenewal === true;
  const answer = async (accept: boolean) => {
    setBusy(true);
    setMessage(null);
    try {
      if (accept) {
        setConsent(await grantConsent(type, await consentProof(type, CONSENT_TEXT[type])));
        // El permiso del celular se pide aquí, en contexto, después de que aceptó.
        if (type === 'LOCATION' && !(await currentFix(true)).ok) setMessage(strings.location.permissionDenied);
      } else {
        await revokeConsent(type);
        setConsent((c) => (c ? { ...c, status: 'REVOKED' } : c));
      }
    } catch {
      setMessage(C.saveError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={s.stack}>
      <View style={s.head}>
        <IconTile {...LOOK[type]} />
        <View style={s.flex}>
          <AppText variant="h3" accessibilityRole="header">{C.title[type]}</AppText>
          {consent ? <AppText variant="secondaryStrong" accessibilityLiveRegion="polite">{granted ? C.on : C.off}</AppText> : null}
        </View>
      </View>
      {renew ? <AppText variant="secondaryStrong">{C.renew}</AppText> : null}
      <AppText variant="body">{CONSENT_TEXT[type]}</AppText>
      <AppText variant="secondary">{strings.legal.draft}</AppText>
      {message ? <AppText variant="secondaryStrong" accessibilityLiveRegion="assertive">{message}</AppText> : null}
      {consent && (!granted || renew) ? <Button label={C.accept} size="elder" loading={busy} onPress={() => void answer(true)} /> : null}
      {granted ? <Button label={C.stop} size="elder" variant="white" disabled={busy} onPress={() => void answer(false)} /> : null}
    </Card>
  );
}

const s = StyleSheet.create({
  stack: { gap: spacing.md },
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
