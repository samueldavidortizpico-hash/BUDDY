/**
 * TEMPORAL, solo desarrollo: probar la sesión y la API reales en un teléfono, con cuentas y datos [PRUEBA]. Borrarla cuando las
 * pantallas definitivas usen `@/auth` y `@/api`.
 *
 * - Solo existe con `npx expo start` y EXPO_PUBLIC_DEV_SANDBOX=1. En producción `metro.config.js` deja este archivo fuera del
 *   paquete (`npm run check:encryption` lo comprueba) y, además, esta pantalla se cierra sola si falta cualquiera de las dos.
 * - No escribe en la consola. Las contraseñas viven solo en la memoria de la pantalla: no se guardan ni se copian. El registro
 *   de abajo lleva nombres de acciones, códigos y tiempos, nunca lo que se escribió ni lo que respondió el servidor.
 */
import { randomUUID } from 'expo-crypto';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  answerOccurrence,
  createElder,
  createTemporaryPassword,
  FUTURE_DAY_MESSAGE,
  getMe,
  grantConsent,
  isApiError,
  putMe,
  registerDevice,
  saveMedication,
  saveSchedule,
  type MeResult,
  type Occurrence,
} from '@/api';
import { useCareDataConsent, useMedications, useOccurrences } from '@/api/hooks';
import { completeNewPassword, isAuthFlowError, login, logout, refreshSession, useSession, type AuthRole, type SessionState } from '@/auth';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Chip, Field, Segmented } from '@/components/forms';
import { ScreenContainer } from '@/components/screen-container';
import { ScreenHeader } from '@/components/screen-header';
import { notificationPermission } from '@/infrastructure/notifications';
import { syncReminders, useReminders } from '@/reminders';
import { spacing } from '@/theme';
import { addDays, toISODate } from '@/utils/dates';

/** Ejecuta una acción y anota cuánto tardó y cómo terminó. Devuelve si salió bien. */
type Run = (name: string, work: () => Promise<string | void>) => Promise<boolean>;
type SignedIn = Extract<SessionState, { status: 'signedIn' }>;

const PRUEBA = { locale: 'es', timeZone: 'America/Bogota' } as const;
const secret = { secure: true, autoCapitalize: 'none', autoCorrect: false, autoComplete: 'off', textContentType: 'none' } as const;

/** Solo códigos: el texto de un error que no es nuestro podría traer cualquier cosa. */
function errorCode(e: unknown): string {
  if (isAuthFlowError(e)) return e.cause ? `${e.code} (${e.cause})` : e.code;
  if (isApiError(e, 'OCCURRENCE_FUTURE_DAY')) return `${FUTURE_DAY_MESSAGE} (${e.code})`;
  if (isApiError(e)) return [e.code, e.status, e.requestId].filter(Boolean).join(' · ');
  return 'error inesperado';
}

export default function SandboxRoute() {
  return __DEV__ && process.env.EXPO_PUBLIC_DEV_SANDBOX === '1' ? <Sandbox /> : <Redirect href="/" />;
}

function Sandbox() {
  const session = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const run: Run = async (name, work) => {
    const start = Date.now();
    let result: string;
    let ok = true;
    setBusy(name);
    try {
      result = (await work()) ?? 'bien';
    } catch (e) {
      ok = false;
      result = `ERROR ${errorCode(e)}`;
    }
    setBusy(null);
    setLog((l) => [`${name}: ${result} (${Date.now() - start} ms)`, ...l].slice(0, 15));
    return ok;
  };

  return (
    <ScreenContainer keyboard header={<ScreenHeader title="Pruebas del servidor" subtitle="Solo desarrollo. Usa únicamente cuentas [PRUEBA]." />}>
      <View style={s.stack}>
        <Card style={s.stack}>
          <AppText variant="h3">{`Sesión: ${session.status}`}</AppText>
          {session.status === 'signedIn' ? <AppText variant="secondary">{`${session.role === 'elder' ? 'Adulto mayor' : 'Cuidador'}. Vence el ${toISODate(new Date(session.expiresAt))}.`}</AppText> : null}
          {session.status === 'signedOut' && session.reason ? <AppText variant="secondary">{`Motivo: ${session.reason}`}</AppText> : null}
          {session.status === 'unavailable' ? <Button label="Leer otra vez" loading={busy !== null} onPress={() => run('refreshSession', async () => (await refreshSession()).status)} /> : null}
          {session.status === 'signedOut' ? <LoginForm run={run} busy={busy !== null} /> : null}
          {session.status === 'newPasswordRequired' ? <NewPasswordForm run={run} busy={busy !== null} deadline={session.deadline} /> : null}
          {session.status === 'signedIn' ? (
            <Button
              label="Cerrar sesión"
              variant="outline"
              disabled={busy !== null}
              onPress={() => run('logout', async () => ((await logout()).deviceUnregistered ? 'cerrada' : 'cerrada, pero este celular sigue registrado (sin red)'))}
            />
          ) : null}
        </Card>

        {session.status === 'signedIn' ? <Account key={`${session.userId} ${session.startedAt}`} session={session} run={run} busy={busy !== null} /> : null}

        <Card style={s.stack}>
          <AppText variant="h3">Registro</AppText>
          <AppText variant="secondary">{busy ? `En curso: ${busy}…` : log.length ? 'Lo más reciente primero:' : 'Aún no hay acciones.'}</AppText>
          {log.map((line, i) => <AppText key={log.length - i} variant="caption">{line}</AppText>)}
        </Card>
      </View>
    </ScreenContainer>
  );
}

function LoginForm({ run, busy }: { run: Run; busy: boolean }) {
  const [role, setRole] = useState<AuthRole>('caregiver');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const submit = async () => {
    const ok = await run('login', () => login(role === 'elder' ? { role, loginId: user, password } : { role, email: user, password }));
    if (ok) setPassword('');
  };
  return (
    <>
      <Segmented
        label="Rol"
        value={role}
        onChange={(r) => {
          setRole(r);
          setUser('');
          setPassword('');
        }}
        options={[{ key: 'caregiver', label: 'Cuidador' }, { key: 'elder', label: 'Adulto mayor' }]}
      />
      <Field
        label={role === 'elder' ? 'Código de acceso' : 'Correo'}
        value={user}
        onChangeText={setUser}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={role === 'elder' ? 'default' : 'email-address'}
      />
      <Field label="Contraseña" value={password} onChangeText={setPassword} {...secret} />
      <Button label="Entrar" loading={busy} onPress={submit} />
    </>
  );
}

function NewPasswordForm({ run, busy, deadline }: { run: Run; busy: boolean; deadline: number }) {
  const [password, setPassword] = useState('');
  return (
    <>
      <AppText variant="secondary">{`La contraseña era temporal. Crea otra antes de las ${new Date(deadline).toTimeString().slice(0, 5)}.`}</AppText>
      <Field label="Contraseña nueva" value={password} onChangeText={setPassword} {...secret} />
      <Button label="Guardar contraseña" loading={busy} onPress={() => run('completeNewPassword', () => completeNewPassword(password))} />
    </>
  );
}

function Account({ session, run, busy }: { session: SignedIn; run: Run; busy: boolean }) {
  const elder = session.role === 'elder';
  const [me, setMe] = useState<MeResult | null>(null);
  const [elderId, setElderId] = useState<string | null>(elder ? session.userId : null);
  const [access, setAccess] = useState<{ loginId: string | null; temporaryPassword: string | null } | null>(null);
  const ready = me?.status === 'ready' ? me.me : null;
  const elders = ready?.links.filter((l) => l.direction === 'CARES_FOR' && l.status === 'ACTIVE') ?? [];

  const readMe = () =>
    run('getMe', async () => {
      const result = await getMe();
      setMe(result);
      return result.status === 'ready' ? `${result.me.role}, ${result.me.links.length} vínculo(s)` : 'la cuenta aún no tiene perfil';
    });

  return (
    <>
      <Card style={s.stack}>
        <AppText variant="h3">Cuenta</AppText>
        {ready ? <AppText variant="secondary">{`${ready.displayName} · ${ready.timeZone}`}</AppText> : null}
        <Button label="Ver mi perfil (getMe)" variant="secondary" disabled={busy} onPress={readMe} />
        {me?.status === 'no_profile' ? (
          <Button
            label="Crear mi perfil [PRUEBA]"
            disabled={busy}
            onPress={async () => {
              if (await run('putMe', async () => void (await putMe({ displayName: '[PRUEBA] Cuidador', ...PRUEBA })))) await readMe();
            }}
          />
        ) : null}
        <Button
          label="Registrar este celular"
          variant="secondary"
          disabled={busy}
          onPress={() =>
            run('registerDevice', async () => {
              await notificationPermission(true);
              try {
                return await registerDevice();
              } finally {
                void syncReminders(); // después de registrar, para que vea cuál es el activo; y también si falla: basta el permiso
              }
            })
          }
        />
      </Card>

      {elder ? <LocalReminders run={run} busy={busy} /> : null}
      {elder ? <Consent run={run} busy={busy} /> : (
        <Card style={s.stack}>
          <AppText variant="h3">Adultos mayores</AppText>
          <Button
            label="Crear adulto mayor [PRUEBA]"
            disabled={busy}
            onPress={() =>
              run('createElder', async () => {
                const created = await createElder({ displayName: '[PRUEBA] Persona', ...PRUEBA });
                setAccess(created);
                setElderId(created.elderId);
                return created.temporaryPassword ? 'creado' : 'ya existía: pide otra contraseña temporal';
              })
            }
          />
          <View style={s.row}>
            {elders.map((l) => (
              <Chip
                key={l.otherUserId}
                label={`…${l.otherUserId.slice(-6)} (${l.linkRole ?? 'sin rol'})`}
                selected={l.otherUserId === elderId}
                onPress={() => {
                  setAccess(null);
                  setElderId(l.otherUserId);
                }}
              />
            ))}
          </View>
          {elderId ? (
            <Button
              label="Otra contraseña temporal"
              variant="secondary"
              disabled={busy}
              onPress={() =>
                run('createTemporaryPassword', async () => {
                  const temporaryPassword = await createTemporaryPassword(elderId);
                  setAccess((a) => ({ loginId: a?.loginId ?? null, temporaryPassword }));
                  return 'creada; su sesión anterior se cerró';
                })
              }
            />
          ) : null}
          {access ? (
            <>
              <AppText variant="secondary">Escríbelo en el otro celular. No se guarda en ninguna parte.</AppText>
              {access.loginId ? <AppText variant="bodyStrong">{`Código: ${access.loginId}`}</AppText> : null}
              {access.temporaryPassword ? <AppText variant="bodyStrong">{`Contraseña temporal: ${access.temporaryPassword}`}</AppText> : null}
              <Button label="Ocultar" variant="text" onPress={() => setAccess(null)} />
            </>
          ) : null}
        </Card>
      )}

      {elderId ? <Care key={elderId} elderId={elderId} canEdit={!elder} run={run} busy={busy} /> : null}
    </>
  );
}

/** Lo que este celular tiene programado. La app lo revisa sola; el botón es para no esperar. */
function LocalReminders({ run, busy }: { run: Run; busy: boolean }) {
  const r = useReminders();
  return (
    <Card style={s.stack}>
      <AppText variant="h3">Avisos en este celular</AppText>
      <AppText variant="secondary">{`Estado: ${r.status}. Programados: ${r.count}.`}</AppText>
      {r.until ? <AppText variant="secondary">{`El último: ${toISODate(new Date(r.until))} ${new Date(r.until).toTimeString().slice(0, 5)}`}</AppText> : null}
      {r.error ? <AppText variant="secondary">{`Pueden no estar al día: ${r.error}`}</AppText> : null}
      <Button label="Programar avisos ahora" variant="secondary" disabled={busy} onPress={() => run('avisos', async () => { await syncReminders(); return `${useReminders.getState().status}, ${useReminders.getState().count}`; })} />
    </Card>
  );
}

/** Sin el consentimiento del adulto mayor el servidor no genera tomas ni deja verlas. */
function Consent({ run, busy }: { run: Run; busy: boolean }) {
  const consent = useCareDataConsent();
  return (
    <Card style={s.stack}>
      <AppText variant="h3">Compartir mis datos</AppText>
      <AppText variant="secondary">{consent.error ? errorCode(consent.error) : consent.data ? `Estado: ${consent.data.status}` : 'Leyendo…'}</AppText>
      {consent.data && consent.data.status !== 'GRANTED' ? (
        <Button
          label="Aceptar [PRUEBA]"
          disabled={busy}
          onPress={async () => {
            if (await run('grantConsent', async () => (await grantConsent('CARE_DATA', { textVersion: 'prueba-1' })).status)) consent.reload();
          }}
        />
      ) : null}
    </Card>
  );
}

/** "14:05", en la zona de las personas [PRUEBA]. */
const inTenMinutes = () => new Date(Date.now() + 10 * 60_000).toLocaleTimeString('en-GB', { timeZone: PRUEBA.timeZone, hour: '2-digit', minute: '2-digit' });

const ANSWERS = [['TAKEN', 'Tomada'], ['SKIPPED', 'Omitida'], ['PENDING', 'Deshacer']] as const;

function statusText(o: Occurrence): string {
  if (o.status === 'TAKEN') return `Dijo que la tomó (${o.answeredRole ?? '?'})`;
  if (o.status === 'SKIPPED') return `Dijo que no la tomó (${o.answeredRole ?? '?'})`;
  return Date.parse(o.dueAt) < Date.now() ? 'Sin respuesta' : 'Pendiente';
}

function Care({ elderId, canEdit, run, busy }: { elderId: string; canEdit: boolean; run: Run; busy: boolean }) {
  const [start] = useState(() => toISODate(new Date()));
  // Un id por medicamento nuevo: si la red falla y se repite, no se crea otro.
  const [ids, setIds] = useState(() => ({ med: randomUUID(), sched: randomUUID() }));
  const meds = useMedications(elderId);
  const occs = useOccurrences(elderId, addDays(start, -1), addDays(start, 6));
  const reload = () => {
    meds.reload();
    occs.reload();
  };

  const addMedication = (times: string[]) =>
    run('medicamento y horario', async () => {
      await saveMedication(elderId, ids.med, { name: '[PRUEBA] Pastilla', form: 'TABLET', doseAmount: 1, doseUnit: 'UNIT', status: 'ACTIVE' });
      const { appliesFrom } = await saveSchedule(elderId, ids.med, ids.sched, { times, daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startDate: start });
      setIds({ med: randomUUID(), sched: randomUUID() });
      reload();
      return `rige desde ${appliesFrom}`;
    });

  const answer = (o: Occurrence, status: Occurrence['status']) =>
    run('marcar toma', async () => {
      try {
        return (await answerOccurrence(elderId, o.occId, { status, version: o.version })).status;
      } finally {
        occs.reload(); // también tras VERSION_CONFLICT: se vuelve a leer y la persona decide, nunca se reenvía sola
      }
    });

  return (
    <>
      <Card style={s.stack}>
        <AppText variant="h3">Medicamentos</AppText>
        {meds.error ? <AppText variant="secondary">{`No se pudo leer: ${errorCode(meds.error)}`}</AppText> : null}
        {!meds.data && meds.loading ? <AppText variant="secondary">Leyendo…</AppText> : null}
        {meds.data?.medications.length === 0 ? <AppText variant="secondary">Aún no hay medicamentos.</AppText> : null}
        {meds.data?.medications.map((m) => (
          <AppText key={m.medId} variant="body">{`${m.name} · ${m.status} · ${m.schedules.map((h) => h.times.join(', ')).join(' / ') || 'sin horario'}`}</AppText>
        ))}
        {canEdit ? <Button label="Agregar medicamento [PRUEBA]" disabled={busy} onPress={() => addMedication(['08:00', '23:55'])} /> : null}
        {canEdit ? <Button label="Agregar uno para dentro de 10 min [PRUEBA]" variant="secondary" disabled={busy} onPress={() => addMedication([inTenMinutes()])} /> : null}
        <Button label="Actualizar" variant="secondary" disabled={busy} onPress={reload} />
      </Card>

      <Card style={s.stack}>
        <AppText variant="h3">Tomas</AppText>
        {occs.error ? <AppText variant="secondary">{`No se pudo leer: ${errorCode(occs.error)}`}</AppText> : null}
        {!occs.data && occs.loading ? <AppText variant="secondary">Leyendo…</AppText> : null}
        {occs.data?.occurrences.length === 0 ? <AppText variant="secondary">Aún no hay tomas.</AppText> : null}
        {occs.data?.occurrences.map((o) => (
          <View key={o.occId} style={s.item}>
            <AppText variant="bodyStrong">{`${o.localDate} ${o.localTime} · ${o.name}`}</AppText>
            <AppText variant="secondary">{statusText(o)}</AppText>
            {o.localDate <= occs.data!.today ? (
              <View style={s.row}>
                {ANSWERS.filter(([status]) => status !== o.status).map(([status, label]) => (
                  <Button key={status} label={label} size="sm" variant="secondary" disabled={busy} onPress={() => answer(o, status)} />
                ))}
              </View>
            ) : (
              // Una pantalla de verdad no pone botones aquí. Este sirve para ver el rechazo del servidor y su mensaje.
              <Button label={`Probar rechazo ${o.localDate} ${o.localTime}`} size="sm" variant="outline" disabled={busy} onPress={() => answer(o, 'TAKEN')} />
            )}
          </View>
        ))}
      </Card>
    </>
  );
}

const s = StyleSheet.create({
  stack: { gap: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  item: { gap: spacing.xs },
});
