/**
 * Modo servidor, pantallas del cuidador (fases E y F): alertas del servidor, resumen del día y permiso de avisos de ESTE celular.
 *
 * Reglas (buddy-medical-safety): una alerta nunca es una emergencia; "sin confirmar" no es "no la tomó"; "el celular no se
 * comunica" nunca es "le pasó algo". Sin datos se dice "Aún no hay registros", nunca "Todo bien". Solo cuentas, sin conclusiones.
 */
import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { getAlerts, getSummary, isApiError, markAlert, registerDevice, type ApiErrorCode, type DaySummary, type ServerAlert } from '@/api';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Skeleton } from '@/components/states';
import { FEATURES } from '@/config/features';
import { notificationPermission, notificationsSupported, type PermissionState } from '@/infrastructure/notifications';
import { useElders, useRecords } from '@/state/data';
import { useSession } from '@/state/session';
import { useSyncStatus } from '@/sync';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/provider';
import { formatAgo, formatClock, toClock } from '@/utils/dates';

const clock = (iso: string) => formatClock(toClock(new Date(iso)));
const ago = (iso: string) => formatAgo(new Date(iso), new Date());

/** Título y detalle de una alerta, sin alarmismo. Pura: se prueba aparte. */
export function alertText(a: ServerAlert, medNames: (ids: string[]) => string[] = () => []): { title: string; detail: string } {
  switch (a.kind) {
    case 'UNCONFIRMED':
      return {
        title: `Toma sin confirmar${a.dueAt ? ` de las ${clock(a.dueAt)}` : ''}`,
        detail: `${a.pendingDoses ? `${a.pendingDoses === 1 ? 'Una toma sigue' : `${a.pendingDoses} tomas siguen`} sin respuesta. ` : ''}Puede que la haya tomado y no lo marcó: confírmalo con una llamada.`,
      };
    case 'HELP':
      return {
        title: 'Pidió ayuda',
        detail: `${a.presses && a.presses > 1 ? `Tocó el botón ${a.presses} veces. ` : ''}${a.lastPressAt ? `Última vez a las ${clock(a.lastPressAt)}. ` : ''}Llámalo para saber qué necesita.`,
      };
    case 'CALL':
      return { title: 'Pidió que lo llamen', detail: 'Lo respondió en la pregunta del día.' };
    case 'PERMISSION':
      return { title: 'Avisos apagados en su celular', detail: 'No suena ningún recordatorio hasta que vuelva a encenderlos en Opciones > Permisos.' };
    case 'SILENCE':
      return { title: 'No podemos verificar', detail: `Su celular no se comunica con BUDDY${a.lastSeenAt ? ` desde ${ago(a.lastSeenAt)}` : ''}. Puede estar apagado o sin internet.` };
    case 'SESSION_EXPIRING':
      return { title: 'Su sesión está por vencer', detail: 'Hay que volver a iniciar sesión en su celular para que sigan los recordatorios.' };
    case 'LOW_STOCK': {
      const names = medNames(a.medIds ?? []);
      return { title: 'Quedan pocas existencias', detail: `${names.length ? `${names.join(', ')}. ` : ''}Cuando compres, actualiza las existencias.` };
    }
    case 'DEVICE_LOST':
      return { title: 'Su celular ya no recibe recordatorios', detail: 'La app se desinstaló o se reinstaló. Abre BUDDY en su celular e inicia sesión.' };
    case 'CAREGIVER_NO_DEVICE':
      return { title: 'El cuidador principal no recibe avisos', detail: `${a.caregiver?.displayName ?? 'El cuidador principal'} no tiene BUDDY con avisos en ningún celular.` };
    default:
      return { title: 'Novedad de BUDDY', detail: 'Actualiza BUDDY para ver el detalle.' };
  }
}

/** Alertas del servidor de una persona, la más nueva primero. Marca como vistas las abiertas al mostrarlas. */
export function ServerAlerts({ elderId }: { elderId: string }) {
  const t = useTheme();
  const me = useSession((st) => st.user?.id);
  const meds = useRecords('medications');
  const router = useRouter();
  const elder = useElders().find((e) => e.id === elderId);
  const synced = useSyncStatus((st) => st.lastSyncAt);
  const [alerts, setAlerts] = useState<ServerAlert[] | null>(null);
  const [error, setError] = useState<ApiErrorCode | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    getAlerts(elderId).then(
      (list) => {
        setAlerts(list);
        setError(null);
        for (const a of list) if (a.state === 'OPEN' && !a.seenBy.some((p) => p.userId === me)) void markAlert(elderId, a.alertId, 'SEEN').catch(() => undefined);
      },
      (e: unknown) => setError(isApiError(e) ? e.code : 'UNKNOWN'),
    );
  }, [elderId, me]);
  useEffect(load, [load, synced]);

  const names = (ids: string[]) => meds.filter((m) => ids.includes(m.id)).map((m) => m.name);
  if (error === 'CONSENT_PENDING') return null; // lo dice SyncNotice
  if (!alerts) {
    return error ? (
      <Card variant="tint" tone="yellow" style={s.stack}>
        <AppText variant="secondaryStrong">No pude leer las alertas. Lo que ves puede no estar al día.</AppText>
        <Button label="Intentar de nuevo" size="sm" variant="tonal" tone="yellow" onPress={load} />
      </Card>
    ) : (
      <Skeleton height={72} />
    );
  }
  const open = alerts.filter((a) => a.state === 'OPEN');
  const past = alerts.filter((a) => a.state !== 'OPEN').slice(0, 10);
  return (
    <View style={s.stack}>
      {error ? <AppText variant="secondary">No pude actualizar las alertas. Lo que ves puede no estar al día.</AppText> : null}
      {!alerts.length ? (
        <AppText variant="secondary" color={t.c.muted}>
          Aún no hay alertas en los últimos 30 días.
        </AppText>
      ) : null}
      {open.map((a) => {
        const { title, detail } = alertText(a, names);
        return (
          <Card key={a.alertId} variant="tint" tone={a.kind === 'HELP' || a.kind === 'CALL' ? 'coral' : 'yellow'} style={s.stack}>
            <AppText variant="bodyStrong" accessibilityRole="header">
              {title}
            </AppText>
            <AppText variant="secondary">{detail}</AppText>
            <AppText variant="caption" color={t.c.muted}>
              {ago(a.openedAt)}
            </AppText>
            {a.kind === 'UNCONFIRMED' || a.kind === 'HELP' || a.kind === 'CALL' || a.kind === 'SILENCE' ? (
              <View style={s.row}>
                {elder?.phone ? <Button label={`Llamar a ${elder.firstName}`} icon="phone" size="md" variant="white" onPress={() => void Linking.openURL(`tel:${elder.phone!.replace(/[^\d+]/g, '')}`)} /> : null}
                {FEATURES.location ? <Button label="Ver dónde está" icon="location" size="md" variant="white" onPress={() => router.push('/location' as Href)} /> : null}
              </View>
            ) : null}
            <Button
              label="Me encargo"
              size="sm"
              loading={busy === a.alertId}
              onPress={async () => {
                setBusy(a.alertId);
                try {
                  const next = await markAlert(elderId, a.alertId, 'ACKED');
                  setAlerts((l) => l?.map((x) => (x.alertId === a.alertId ? next : x)) ?? null);
                } catch {
                  setError('NETWORK');
                } finally {
                  setBusy(null);
                }
              }}
            />
          </Card>
        );
      })}
      {past.map((a) => (
        <Card key={a.alertId} style={s.stack}>
          <AppText variant="secondaryStrong">{alertText(a, names).title}</AppText>
          <AppText variant="caption" color={t.c.muted}>
            {a.state === 'ACKED' ? `Atendida${a.ackedBy?.displayName ? ` por ${a.ackedBy.displayName}` : ''}` : 'Ya no hace falta'} · {ago(a.openedAt)}
          </AppText>
        </Card>
      ))}
    </View>
  );
}

/** Si ESTE celular no recibe avisos, lo dice y lo arregla en contexto. Nunca falla en silencio. */
export function PushPermissionCard() {
  const [state, setState] = useState<PermissionState | 'unavailable' | null>(null);
  useEffect(() => {
    if (!FEATURES.serverData || !notificationsSupported) return;
    notificationPermission(false).then(setState, () => setState('unsupported'));
  }, []);
  if (!state || state === 'granted' || state === 'unsupported') return null;

  const enable = async () => {
    const p = await notificationPermission(true).catch(() => 'denied' as const);
    if (p === 'denied') return void Linking.openSettings();
    if (p !== 'granted') return setState(p);
    try {
      await registerDevice();
      setState('granted');
    } catch {
      setState('unavailable');
    }
  };
  return (
    <Card variant="tint" tone="yellow" style={s.stack}>
      <AppText variant="bodyStrong">{state === 'unavailable' ? 'Este celular no pudo activar los avisos' : 'Activa los avisos en este celular'}</AppText>
      <AppText variant="secondary">
        {state === 'unavailable'
          ? 'Revisa la conexión a internet e inténtalo de nuevo. Mientras tanto, abre BUDDY para ver las alertas.'
          : 'Así te enteras a tiempo si una toma queda sin confirmar o si pide ayuda.'}
      </AppText>
      <Button label={state === 'denied' ? 'Abrir ajustes del celular' : 'Activar avisos'} size="sm" icon="bell" onPress={() => void enable()} />
    </Card>
  );
}

const FEELING = { GOOD: 'bien', FAIR: 'regular', BAD: 'mal' } as const;

/** Resumen de hoy del servidor (`GET /summary`, cuidador principal con plan Plus o más). Solo cuentas, sin conclusiones. */
export function ServerDaySummary({ elderId, name }: { elderId: string; name: string }) {
  const t = useTheme();
  const synced = useSyncStatus((st) => st.lastSyncAt);
  const [data, setData] = useState<DaySummary | null>(null);
  const [error, setError] = useState<ApiErrorCode | null>(null);
  useEffect(() => {
    let alive = true;
    getSummary(elderId).then(
      (d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      },
      (e: unknown) => alive && setError(isApiError(e) ? e.code : 'UNKNOWN'),
    );
    return () => {
      alive = false;
    };
  }, [elderId, synced]);

  // No es el principal (404), falta consentimiento (lo dice SyncNotice) o su plan no lo incluye (lo explica "Tu plan").
  if (error === 'NOT_FOUND' || error === 'CONSENT_PENDING' || error === 'PLAN_REQUIRED') return null;
  if (!data) return error ? <AppText variant="secondary">No pude leer el resumen de hoy. Lo que ves puede no estar al día.</AppText> : <Skeleton height={96} />;

  const d = data.doses;
  const c = data.checkin;
  return (
    <Card style={s.stack} accessibilityLabel={`Resumen de hoy de ${name}`}>
      <AppText variant="h3" accessibilityRole="header">
        Hoy, según BUDDY
      </AppText>
      {d.total === 0 ? (
        <AppText variant="body">Aún no hay tomas registradas para hoy.</AppText>
      ) : (
        <>
          <AppText variant="body">{`Confirmadas: ${d.taken} de ${d.total}`}</AppText>
          {d.unconfirmed ? <AppText variant="body">{`Sin confirmar: ${d.unconfirmed}. Puede que las haya tomado y no las marcó.`}</AppText> : null}
          {d.skipped ? <AppText variant="body">{`Marcadas como no tomadas: ${d.skipped}`}</AppText> : null}
          {d.upcoming ? <AppText variant="body">{`Por venir: ${d.upcoming}`}</AppText> : null}
        </>
      )}
      <AppText variant="body">
        {c
          ? `Pregunta del día: se siente ${FEELING[c.answers.q1]} · ${c.answers.q2 === 'YES' ? 'ya comió' : 'todavía no había comido'} · ${c.answers.q3 === 'YES' ? 'pidió que lo llamen' : 'no pidió llamada'}.`
          : 'Aún no responde la pregunta del día.'}
      </AppText>
      <AppText variant="caption" color={t.c.muted}>
        {data.lastSeenAt ? `Última señal de su celular: ${ago(data.lastSeenAt)}` : 'Su celular aún no se ha comunicado con BUDDY.'}
      </AppText>
    </Card>
  );
}

const s = StyleSheet.create({
  stack: { gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
