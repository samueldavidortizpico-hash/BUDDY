/**
 * Modo servidor, fase F: invitaciones y vínculos del círculo de cuidado, canje de un código y contacto de confianza.
 *
 * Los permisos los decide el servidor: invitar, ver vínculos y el contacto de confianza son del cuidador principal (otro recibe
 * `NOT_FOUND`); el contacto lo acepta el adulto mayor desde su celular. Al contacto de confianza BUDDY todavía no le avisa: la app
 * no lo promete (docs/backend/api-dev.md).
 */
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import {
  consentProof,
  createInvite,
  deleteTrustedContact,
  getElderLinks,
  getInvites,
  getTrustedContact,
  grantConsent,
  isApiError,
  redeemInvite,
  revokeConsent,
  revokeInvite,
  revokeLink,
  saveTrustedContact,
  transferPrimary,
  type ApiErrorCode,
  type ElderLink,
  type Invite,
  type InviteCreated,
  type InviteKind,
  type TrustedContact,
} from '@/api';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ConfirmDialog } from '@/components/feedback';
import { Field, Segmented } from '@/components/forms';
import { PhoneField } from '@/components/phone-field';
import { splitPhone, toE164 } from '@/domain/validation';
import { Skeleton } from '@/components/states';
import { FEATURES } from '@/config/features';
import { strings } from '@/i18n';
import { syncNow } from '@/sync';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/provider';

const ROLE: Record<string, string> = { ADMIN: 'Cuidador principal', FAMILY: 'Familiar', NURSE: 'Enfermera o cuidadora' };

/** Qué decir ante un rechazo del servidor. Nunca "no tienes permiso" (regla 2 del contrato). */
export function circleError(code: ApiErrorCode | null): string | null {
  switch (code) {
    case null:
      return null;
    case 'PLAN_REQUIRED':
      return 'Tu plan no incluye esta invitación: un familiar viene con el plan Familiar y una enfermera con el plan Salud. Revísalo en "Tu plan".';
    case 'PLAN_LIMIT_REACHED':
    case 'INVITE_LIMIT_REACHED':
    case 'CARE_LIMIT_REACHED':
      return 'Llegaste al tope de personas para este plan. Quita a alguien o revisa "Tu plan".';
    case 'NOT_FOUND':
      return 'Solo el cuidador principal puede ver y cambiar esto.';
    case 'INVITE_INVALID':
      return 'Ese código no sirve: puede estar mal escrito, vencido o ya usado. Pide uno nuevo.';
    case 'CONFLICT':
      return 'Ya estás en el círculo de cuidado de esta persona.';
    case 'VERSION_CONFLICT':
      return 'Otra persona lo cambió antes. Te mostramos lo más reciente.';
    case 'THROTTLED':
      return 'Demasiados intentos seguidos. Espera un momento y vuelve a intentarlo.';
    case 'INVALID_BODY':
      return 'Revisa los datos: el teléfono va con el indicativo del país, por ejemplo +57 300 123 4567.';
    default:
      return 'No se pudo completar. Revisa la conexión e inténtalo de nuevo.';
  }
}
const codeOf = (e: unknown): ApiErrorCode => (isApiError(e) ? e.code : 'UNKNOWN');

/** Invitar, ver quién está y quitar (cuidador principal). */
export function ServerCircle({ elderId, name }: { elderId: string; name: string }) {
  const t = useTheme();
  const [kind, setKind] = useState<InviteKind>('FAMILY');
  const [created, setCreated] = useState<InviteCreated | null>(null);
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [links, setLinks] = useState<ElderLink[] | null>(null);
  const [error, setError] = useState<ApiErrorCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [heir, setHeir] = useState<ElderLink | null>(null);

  const load = useCallback(() => {
    Promise.all([getInvites(elderId), getElderLinks(elderId)]).then(
      ([i, l]) => {
        setInvites(i);
        setLinks(l);
      },
      (e: unknown) => setError(codeOf(e)),
    );
  }, [elderId]);
  useEffect(load, [load]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      load();
    } catch (e) {
      setError(codeOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.stack}>
      <Card style={s.stack}>
        <AppText variant="h3" accessibilityRole="header">
          Invitar al círculo de {name}
        </AppText>
        <Segmented
          label="¿A quién invitas?"
          value={kind}
          onChange={setKind}
          options={[
            { key: 'FAMILY', label: 'Familiar' },
            { key: 'NURSE', label: 'Enfermera' },
          ]}
        />
        <AppText variant="secondary" color={t.c.muted}>
          El código sirve una sola vez y vence en 30 minutos. Verá los datos de {name} solo si {name} aceptó compartirlos.
        </AppText>
        <Button label="Crear código" icon="users" loading={busy} onPress={() => run(async () => setCreated(await createInvite(elderId, kind)))} />
        {created ? (
          <Card variant="tint" tone="mint" style={s.stack}>
            <AppText variant="heroL" selectable accessibilityLabel={created.code.split('').join(' ')}>
              {created.code}
            </AppText>
            <Button
              label="Compartir"
              icon="send"
              variant="tonal"
              tone="mint"
              onPress={() => Share.share({ message: `Te invito a cuidar a ${name} en BUDDY. Instala BUDDY, crea tu cuenta y escribe este código: ${created.code}` }).catch(() => undefined)}
            />
            <Button label="Copiar código" icon="copy" variant="ghost" size="md" onPress={() => void Clipboard.setStringAsync(created.code)} />
          </Card>
        ) : null}
      </Card>

      {error ? (
        <AppText variant="secondaryStrong" accessibilityLiveRegion="assertive">
          {circleError(error)}
        </AppText>
      ) : null}

      <Card style={s.stack}>
        <AppText variant="h3">Quién está</AppText>
        {!links ? (
          error ? null : <Skeleton height={48} />
        ) : (
          links.map((l) => (
            <View key={l.caregiverId} style={s.stack}>
              <AppText variant="bodyStrong">
                {l.displayName ?? 'Sin nombre'} · {l.isPrimary ? ROLE.ADMIN : (ROLE[l.linkRole ?? ''] ?? 'Cuidador')}
              </AppText>
              {l.status === 'PENDING' ? <AppText variant="secondary">Aún no termina de unirse.</AppText> : null}
              {l.hasDevice === false ? <AppText variant="secondary">No tiene BUDDY con avisos en su celular: no le llegan las alertas.</AppText> : null}
              {l.paused ? <AppText variant="secondary">En pausa por el tope de tu plan. Sigue recibiendo alertas y avisos de ayuda.</AppText> : null}
              {l.isPrimary || l.status !== 'ACTIVE' ? null : <Button label="Hacer cuidador principal" size="sm" variant="tonal" tone="mint" disabled={busy} onPress={() => setHeir(l)} />}
              {l.isPrimary ? null : <Button label="Quitar del círculo" size="sm" variant="ghost" disabled={busy} onPress={() => run(() => revokeLink(elderId, l.caregiverId))} />}
            </View>
          ))
        )}
        {invites?.length ? <AppText variant="h3">Códigos sin usar</AppText> : null}
        {invites?.map((i) => (
          <View key={i.inviteId} style={s.row}>
            <AppText variant="body" style={s.flex}>
              {i.kind === 'NURSE' ? 'Enfermera' : 'Familiar'} · vence a las {new Date(i.expiresAt).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}
            </AppText>
            <Button label="Anular" size="sm" variant="ghost" disabled={busy} onPress={() => run(() => revokeInvite(elderId, i.inviteId))} />
          </View>
        ))}
      </Card>

      <TrustedContactEditor elderId={elderId} name={name} />
      <ConfirmDialog
        visible={!!heir}
        title={`¿${heir?.displayName ?? 'Esta persona'} será el cuidador principal?`}
        body={`Solo el principal agrega medicamentos, invita y ve el resumen de ${name}. Tú quedarás como familiar. Para volver, tendrá que pasártelo.`}
        confirmLabel="Pasar el papel"
        loading={busy}
        onCancel={() => setHeir(null)}
        onConfirm={() => void run(() => transferPrimary(elderId, heir!.caregiverId)).then(() => { setHeir(null); void syncNow(); })}
      />
    </View>
  );
}

const CONSENT_STATE: Record<string, string> = {
  PENDING: 'Esperando a que lo acepte en su celular.',
  GRANTED: 'Lo aceptó.',
  REVOKED: 'No lo aceptó o retiró su aceptación.',
};

/** Contacto de confianza (cuidador principal). Al cambiarlo, el adulto mayor lo vuelve a aceptar. */
function TrustedContactEditor({ elderId, name }: { elderId: string; name: string }) {
  const t = useTheme();
  const [contact, setContact] = useState<TrustedContact | null | undefined>(undefined);
  const [form, setForm] = useState({ name: '', phone: '' });
  const [error, setError] = useState<ApiErrorCode | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getTrustedContact(elderId).then(
      (c) => {
        setContact(c);
        setForm({ name: c?.name ?? '', phone: c?.phone ?? '' });
      },
      (e: unknown) => setError(codeOf(e)),
    );
  }, [elderId]);
  useEffect(load, [load]);
  if (contact === undefined && error === 'NOT_FOUND') return null;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const phone = toE164(form.phone) ?? form.phone.trim(); // si no vale, lo dice el servidor
      setContact(await saveTrustedContact(elderId, { name: form.name.trim(), phone, ...(contact ? { version: contact.version } : {}) }));
    } catch (e) {
      setError(codeOf(e));
      if (isApiError(e, 'VERSION_CONFLICT')) load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={s.stack}>
      <AppText variant="h3" accessibilityRole="header">
        Contacto de confianza
      </AppText>
      <AppText variant="secondary" color={t.c.muted}>
        Alguien de fuera de la app (un vecino, por ejemplo). {name} debe aceptarlo desde su celular. Por ahora BUDDY no le envía avisos.
      </AppText>
      {contact === undefined && !error ? <Skeleton height={48} /> : null}
      {contact ? <AppText variant="secondaryStrong">{CONSENT_STATE[contact.consent ?? ''] ?? ''}</AppText> : null}
      <Field label="Nombre" value={form.name} onChangeText={(v) => setForm((f) => ({ ...f, name: v }))} maxLength={80} />
      <PhoneField label="Teléfono" hint="Celular de 10 dígitos o fijo con indicativo (601…)" value={form.phone} onChange={(phone) => setForm((f) => ({ ...f, phone }))} />
      {error ? <AppText variant="secondaryStrong">{circleError(error)}</AppText> : null}
      <Button label="Guardar contacto" loading={busy} disabled={!form.name.trim() || !splitPhone(form.phone).number.trim()} onPress={() => void save()} />
      {contact ? (
        <Button
          label="Quitar contacto"
          size="sm"
          variant="ghost"
          disabled={busy}
          onPress={() =>
            deleteTrustedContact(elderId).then(
              () => {
                setContact(null);
                setForm({ name: '', phone: '' });
              },
              (e: unknown) => setError(codeOf(e)),
            )
          }
        />
      ) : null}
    </Card>
  );
}

/** "¿Te invitaron?": un cuidador escribe el código que recibió y entra al círculo. */
export function RedeemInviteCard() {
  const [code, setCode] = useState('');
  const [error, setError] = useState<ApiErrorCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (!FEATURES.serverData) return null;
  return (
    <Card style={s.stack}>
      <AppText variant="h3" accessibilityRole="header">
        ¿Te invitaron?
      </AppText>
      {done ? (
        <AppText variant="body">Listo, ya estás en su círculo. Verás sus datos cuando acepte compartirlos desde su celular.</AppText>
      ) : (
        <>
          <Field label="Código de invitación" autoCapitalize="characters" autoCorrect={false} value={code} onChangeText={setCode} maxLength={12} />
          {error ? <AppText variant="secondaryStrong">{circleError(error)}</AppText> : null}
          <Button
            label="Unirme"
            loading={busy}
            disabled={code.replace(/[\s-]/g, '').length < 8}
            onPress={async () => {
              setBusy(true);
              setError(null);
              try {
                await redeemInvite({ code });
                setDone(true);
                void syncNow();
              } catch (e) {
                setError(codeOf(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      )}
    </Card>
  );
}

/** Texto exacto que acepta el adulto mayor; su sha256 va con la versión vigente de `GET /app-config` (docs/backend/README.md). */
export const TRUSTED_CONTACT_TEXT =
  'Tu familia propone a esta persona como tu contacto de confianza: alguien de fuera de la app a quien acudir si pides ayuda y nadie responde. Por ahora BUDDY no le envía avisos. Puedes retirar tu aceptación cuando quieras.';

/** Adulto mayor: acepta (o no) el contacto de confianza que propuso su familia. Si no hay uno pendiente, no dibuja nada. */
export function TrustedContactConsent({ elderId }: { elderId: string }) {
  const [contact, setContact] = useState<TrustedContact | null>(null);
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);

  useEffect(() => {
    if (!FEATURES.serverData) return;
    let alive = true;
    getTrustedContact(elderId).then(
      (c) => alive && setContact(c),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [elderId]);
  if (!contact || contact.consent !== 'PENDING' || later) return null;

  const answer = async (accept: boolean) => {
    setBusy(true);
    setProblem(false);
    try {
      if (accept) await grantConsent('TRUSTED_CONTACT', { ...(await consentProof('TRUSTED_CONTACT', TRUSTED_CONTACT_TEXT)), contactId: contact.contactId });
      else await revokeConsent('TRUSTED_CONTACT');
      setContact({ ...contact, consent: accept ? 'GRANTED' : 'REVOKED' });
    } catch (e) {
      setProblem(true);
      // Su familia lo cambió mientras tanto: se muestra el nuevo para que acepte lo que de verdad ve.
      if (isApiError(e, 'VERSION_CONFLICT')) getTrustedContact(elderId).then(setContact, () => undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={s.stack}>
      <AppText variant="h3" accessibilityRole="header">
        ¿Aceptas a {contact.name} como contacto de confianza?
      </AppText>
      <AppText variant="bodyStrong">{contact.phone}</AppText>
      <AppText variant="body">{TRUSTED_CONTACT_TEXT}</AppText>
      <AppText variant="secondary">{strings.legal.draft}</AppText>
      {problem ? <AppText variant="secondaryStrong">No se pudo guardar. Revisa la conexión e inténtalo de nuevo.</AppText> : null}
      <Button label="Sí, acepto" size="elder" loading={busy} onPress={() => void answer(true)} />
      <Button label="No" size="elder" variant="white" disabled={busy} onPress={() => void answer(false)} />
      <Button label="Ahora no" size="elder" variant="ghost" disabled={busy} onPress={() => setLater(true)} />
    </Card>
  );
}

const s = StyleSheet.create({
  stack: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  flex: { flex: 1, minWidth: 0 },
});
