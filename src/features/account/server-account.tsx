/**
 * Tus datos en el servidor (Ajustes > Legal y permisos, solo con servidor): exportarlos y pedir el borrado de la cuenta con
 * 7 días para arrepentirse. Mientras tanto todo sigue igual, también los recordatorios, y se puede cancelar aquí.
 * El archivo exportado no se guarda en el celular: va directo a la hoja de compartir del sistema.
 */
import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { cancelMeDeletion, deleteMe, exportMe, getMe, isApiError } from '@/api';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ConfirmDialog, useToast } from '@/components/feedback';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/provider';

const T = {
  export: 'Descargar mis datos',
  exportBody: 'Un archivo con tu cuenta, las personas que cuidas y sus registros. Tú eliges a dónde va. Hasta 3 veces al día.',
  exported: 'Listo, tus datos salieron del celular a donde elegiste.',
  exportLimit: 'Ya descargaste tus datos 3 veces hoy. Inténtalo mañana.',
  delete: 'Eliminar mi cuenta',
  deleteTitle: '¿Eliminar tu cuenta?',
  deleteBody:
    'Se borrará en 7 días junto con tus datos. Hasta entonces todo sigue igual y puedes cancelarlo aquí. Si eres el cuidador principal de alguien, primero hay que decidir qué pasa con su cuenta.',
  primary: 'Eres el cuidador principal de alguien. Antes de eliminar tu cuenta, pásale ese papel a otro familiar (Familia, "Hacer cuidador principal") o elimina también la cuenta de esa persona (Mis personas).',
  people: 'Ver mis personas',
  family: 'Ver la familia',
  pending: (d: string) => `Tu cuenta se eliminará el ${d}. Hasta entonces todo sigue igual.`,
  cancel: 'No eliminar mi cuenta',
  cancelled: 'Listo: tu cuenta no se eliminará.',
  failed: 'No se pudo completar. Revisa la conexión e inténtalo de nuevo.',
};

const longDate = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });

export function ServerAccountData() {
  const t = useTheme();
  const toast = useToast();
  const router = useRouter();
  const [deletionAt, setDeletionAt] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<'export' | 'delete' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getMe().then(
      (r) => alive && r.status === 'ready' && setDeletionAt(r.me.deletionAt ?? null),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);

  const run = async (kind: 'export' | 'delete' | 'cancel', work: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(isApiError(e, 'THROTTLED') ? T.exportLimit : isApiError(e, 'PRIMARY_OF_ELDER') ? T.primary : T.failed);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={s.stack}>
      <Button
        label={T.export}
        icon="download"
        variant="tonal"
        tone="sky"
        loading={busy === 'export'}
        onPress={() =>
          run('export', async () => {
            const data = await exportMe();
            const r = await Share.share({ title: T.export, message: JSON.stringify(data, null, 2) });
            if (r.action === Share.sharedAction) toast(T.exported);
          })
        }
      />
      <AppText variant="caption" color={t.c.muted}>
        {T.exportBody}
      </AppText>

      {deletionAt ? (
        <Card variant="tint" tone="yellow" style={s.stack}>
          <AppText variant="bodyStrong" accessibilityLiveRegion="polite">
            {T.pending(longDate(deletionAt))}
          </AppText>
          <Button
            label={T.cancel}
            loading={busy === 'cancel'}
            onPress={() =>
              run('cancel', async () => {
                await cancelMeDeletion();
                setDeletionAt(null);
                toast(T.cancelled);
              })
            }
          />
        </Card>
      ) : (
        <Button label={T.delete} icon="trash" variant="danger" size="md" onPress={() => setConfirm(true)} />
      )}
      {error ? (
        <AppText accessibilityRole="alert" color={t.ink.danger}>
          {error}
        </AppText>
      ) : null}
      {error === T.primary ? (
        <View style={s.stack}>
          <Button label={T.family} icon="heart" variant="tonal" tone="mint" size="md" onPress={() => router.push('/settings/invite' as Href)} />
          <Button label={T.people} icon="users" variant="tonal" tone="mint" size="md" onPress={() => router.push('/settings/people' as Href)} />
        </View>
      ) : null}

      <ConfirmDialog
        visible={confirm}
        title={T.deleteTitle}
        body={T.deleteBody}
        confirmLabel={T.delete}
        destructive
        loading={busy === 'delete'}
        onCancel={() => setConfirm(false)}
        onConfirm={() =>
          run('delete', async () => {
            setDeletionAt(await deleteMe());
          }).finally(() => setConfirm(false))
        }
      />
    </View>
  );
}

const s = StyleSheet.create({ stack: { gap: spacing.sm } });
