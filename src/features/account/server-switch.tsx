/**
 * Con servidor cada persona entra con SU cuenta: no se puede "saltar" de una a otra con una contraseña, como en modo local. Aquí se
 * cierra la sesión y se abre la entrada del otro rol, diciendo antes qué deja de llegar a este celular.
 */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { sessionActions } from '@/state/session';
import { spacing } from '@/theme';

export function ServerSwitch({ to, name }: { to: 'elder' | 'admin'; name?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const who = name ?? 'tu persona';
  return (
    <View style={{ gap: spacing.md }}>
      <AppText variant="h2" accessibilityRole="header">
        {to === 'elder' ? `Entrar como ${who}` : 'Entrar con la cuenta del cuidador'}
      </AppText>
      <AppText>
        {to === 'elder' ? `${who} entra con su propio código de acceso. Para usarlo en este celular, primero cierra tu sesión.` : 'El cuidador entra con su correo y su contraseña. Para usarla en este celular, primero cierra esta sesión.'}
      </AppText>
      <Card variant="tint" tone="yellow">
        <AppText variant="secondaryStrong">
          {to === 'elder' ? 'Mientras tu sesión esté cerrada, a este celular no le llegan tus alertas.' : 'Mientras esta sesión esté cerrada, en este celular no suenan los recordatorios.'}
        </AppText>
      </Card>
      {error ? <AppText accessibilityRole="alert">No se pudo cerrar la sesión. Inténtalo de nuevo.</AppText> : null}
      <Button
        label={to === 'elder' ? 'Cerrar sesión y entrar con su código' : 'Cerrar sesión y entrar con mi correo'}
        icon="logout"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          setError(false);
          try {
            await sessionActions.signOut();
            router.replace({ pathname: '/sign-in', params: { role: to } });
          } catch {
            setError(true);
            setBusy(false);
          }
        }}
      />
    </View>
  );
}
