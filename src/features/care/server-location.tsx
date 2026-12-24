/**
 * Última posición a petición (contrato 1.1.0, D), en el celular del cuidador. Es la última conocida, no dónde está ahora: siempre con
 * su antigüedad y su margen. "Enviado" nunca se cuenta como recibido, y sin posición no se dibuja un mapa.
 */
import { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { ApiError, getLocation, requestLocation, type ApiErrorCode, type LocationNotice, type LocationRequest, type ServerPosition } from '@/api';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { LocationMap, MAP_ATTRIBUTION, mapsReady } from '@/components/location-map';
import { Skeleton } from '@/components/states';
import { BACKEND_CONFIG } from '@/config/env';
import type { Elder } from '@/domain/types';
import { useNow } from '@/hooks/use-now';
import { strings } from '@/i18n';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/provider';
import { formatAgo } from '@/utils/dates';
import { directionsUrl } from '@/utils/maps';

const L = strings.location;
const S = L.server;
const POLL_MS = 20_000;
/** Con la antigüedad que calculó el servidor: no depende de que los relojes de los dos celulares coincidan. */
type Known = { fix: ServerPosition | null; takenAt: number };

const errorText = (code: ApiErrorCode, name: string): string =>
  code === 'LOCATION_CONSENT_PENDING' ? S.consent(name)
  : code === 'PLAN_REQUIRED' ? S.plan
  : code === 'NOT_FOUND' || code === 'ROLE_NOT_ALLOWED' ? S.onlyMain
  : code === 'THROTTLED' ? S.tooMany
  : S.error;

export function CallButton({ elder, primary }: { elder: Elder; primary?: boolean }) {
  if (!elder.phone) return null;
  return <Button label={L.call(elder.firstName)} icon="phone" variant={primary ? undefined : 'tonal'} onPress={() => { void Linking.openURL(`tel:${elder.phone!.replace(/[^\d+]/g, '')}`); }} style={s.action} />;
}

export function ServerLocation({ elder, height }: { elder: Elder; height: number }) {
  const t = useTheme();
  const now = useNow(30_000);
  const name = elder.firstName;
  const [known, setKnown] = useState<Known | null>(null);
  const [pending, setPending] = useState<LocationRequest | null>(null);
  const [notice, setNotice] = useState<LocationNotice | null>(null);
  const [error, setError] = useState<ApiErrorCode | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await getLocation(elder.id);
      setKnown({ fix: r.location, takenAt: Date.now() - (r.location?.ageMin ?? 0) * 60_000 });
      setPending(r.pendingRequest);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'UNKNOWN');
    }
  }, [elder.id]);
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    return () => clearTimeout(first);
  }, [load]);

  const waiting = !!pending && Date.parse(pending.expiresAt) > now.getTime();
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(id);
  }, [waiting, load]);

  const ask = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await requestLocation(elder.id);
      setNotice(r.notice);
      setPending({ requestedAt: r.requestedAt, expiresAt: r.expiresAt });
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'UNKNOWN');
    } finally {
      setBusy(false);
    }
  };

  const fix = known?.fix ?? null;
  return (
    <View style={s.stack}>
      {fix && known ? (
        <>
          <LocationMap lat={fix.lat} lng={fix.lng} accuracy={fix.accuracyM} label={L.title(name)} height={height} />
          {mapsReady() ? <AppText variant="caption" color={t.c.muted}>{MAP_ATTRIBUTION}</AppText> : null}
          <Card style={s.stack}>
            <AppText variant="h3">{S.last(formatAgo(new Date(known.takenAt), now), Math.round(fix.accuracyM))}</AppText>
            <AppText variant="secondary" color={t.c.muted}>{S.notNow}</AppText>
            <Button label={L.directions} icon="location" variant="solid" tone="sky" onPress={() => { void Linking.openURL(directionsUrl(`${fix.lat},${fix.lng}`)); }} />
          </Card>
        </>
      ) : null}
      <Card style={s.stack}>
        {!known && !error ? <Skeleton height={28} /> : null}
        {known && !fix ? <AppText variant="h3">{S.none(name)}</AppText> : null}
        {waiting ? (
          <AppText variant="secondaryStrong" accessibilityLiveRegion="polite">
            {notice === 'NO_DEVICES' ? S.noDevices(name) : notice === 'PENDING' ? S.notSent(name) : S.sent(name)}
          </AppText>
        ) : pending ? (
          <AppText variant="secondaryStrong">{S.expired(name)}</AppText>
        ) : null}
        {error ? <AppText variant="secondaryStrong" accessibilityLiveRegion="assertive">{errorText(error, name)}</AppText> : null}
        <View style={s.actions}>
          <Button label={fix ? S.askAgain : S.ask} icon="location" loading={busy} disabled={waiting} onPress={() => void ask()} style={s.action} />
          <CallButton elder={elder} />
        </View>
        <AppText variant="caption" color={t.c.muted}>{S.how(name)}</AppText>
      </Card>
    </View>
  );
}

/** El servidor todavía no puede pedir la posición: se dice, sin un botón que no haría nada. */
export function LocationNotYet({ elder, unknown, height }: { elder: Elder; unknown: boolean; height: number }) {
  const [example, setExample] = useState(false);
  return (
    <Card style={s.stack}>
      <AppText variant="h3">{unknown ? S.cannotTell : S.notYet}</AppText>
      <AppText variant="secondary">{unknown ? S.cannotTellBody : S.notYetBody(elder.firstName)}</AppText>
      <CallButton elder={elder} primary />
      {/* Solo contra dev: sirve para comprobar la clave de Google Maps antes de que el servidor tenga la ruta. */}
      {BACKEND_CONFIG.stage === 'dev' ? <Button label={example ? S.hideExample : S.showExample} variant="ghost" onPress={() => setExample((v) => !v)} /> : null}
      {example ? (
        <>
          <AppText variant="bodyStrong">{S.example}</AppText>
          <LocationMap lat={4.5981} lng={-74.0758} accuracy={null} label={S.example} height={height} />
        </>
      ) : null}
    </Card>
  );
}

const s = StyleSheet.create({
  stack: { gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flexGrow: 1, flexBasis: 160 },
});
