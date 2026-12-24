/**
 * La cuenta de un adulto mayor en el servidor (Ajustes > Mis personas > Acceso, cuidador principal): descargar sus datos y borrarla
 * con 7 días para arrepentirse. El adulto mayor y los demás ven la fecha; hasta entonces todo sigue igual.
 */
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { cancelElderDeletion, deleteElder, exportElder, isApiError } from '@/api';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ConfirmDialog, useToast } from '@/components/feedback';
import type { Elder } from '@/domain/types';
import { syncNow } from '@/sync';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/provider';

export const deletionDate = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });

export function ServerPersonData({ elder }: { elder: Elder }) {
  const t = useTheme();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<'export' | 'delete' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!elder.remote) return null;
  const name = elder.firstName;
  const deletionAt = elder.remote.deletionAt;

  const run = async (kind: 'export' | 'delete' | 'cancel', work: () => Promise<unknown>) => {
    setBusy(kind);
    setError(null);
    try {
      await work();
      if (kind !== 'export') await syncNow();
    } catch (e) {
      setError(
        isApiError(e, 'THROTTLED')
          ? 'Ya descargaste estos datos 3 veces hoy. Inténtalo mañana.'
          : isApiError(e, 'CONSENT_PENDING')
            ? `Podrás descargarlos cuando ${name} acepte compartir sus datos.`
            : isApiError(e, 'NOT_FOUND')
              ? 'Solo el cuidador principal puede hacer esto.'
              : 'No se pudo completar. Revisa la conexión e inténtalo de nuevo.',
      );
    } finally {
      setBusy(null);
      setConfirm(false);
    }
  };

  return (
    <View style={s.stack}>
      <AppText variant="h3" accessibilityRole="header">{`Datos de ${name}`}</AppText>
      <Button
        label={`Descargar los datos de ${name}`}
        icon="download"
        variant="tonal"
        tone="sky"
        size="md"
        loading={busy === 'export'}
        onPress={() => void run('export', async () => Share.share({ title: `Datos de ${name}`, message: JSON.stringify(await exportElder(elder.id), null, 2) }))}
      />
      {deletionAt ? (
        <Card variant="tint" tone="yellow" style={s.stack}>
          <AppText variant="bodyStrong" accessibilityLiveRegion="polite">{`La cuenta de ${name} se eliminará el ${deletionDate(deletionAt)}. Hasta entonces todo sigue igual.`}</AppText>
          <Button label={`No eliminar a ${name}`} loading={busy === 'cancel'} onPress={() => void run('cancel', async () => { await cancelElderDeletion(elder.id); toast(`Listo: la cuenta de ${name} no se eliminará.`); })} />
        </Card>
      ) : (
        <Button label={`Eliminar a ${name}`} icon="trash" variant="danger" size="md" onPress={() => setConfirm(true)} />
      )}
      {error ? <AppText accessibilityRole="alert" color={t.ink.danger}>{error}</AppText> : null}
      <ConfirmDialog
        visible={confirm}
        title={`¿Eliminar a ${name}?`}
        body={`En 7 días se borran su cuenta, sus medicamentos y sus registros, y BUDDY deja de recordarle. Hasta entonces todo sigue igual y puedes cancelarlo aquí.`}
        confirmLabel={`Eliminar a ${name}`}
        destructive
        loading={busy === 'delete'}
        onCancel={() => setConfirm(false)}
        onConfirm={() => void run('delete', () => deleteElder(elder.id))}
      />
    </View>
  );
}

const s = StyleSheet.create({ stack: { gap: spacing.sm } });
