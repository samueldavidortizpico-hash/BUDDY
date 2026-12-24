import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { ScreenContainer } from '@/components/screen-container';
import { ScreenHeader } from '@/components/screen-header';
import { FEATURES } from '@/config/features';
import { ServerPersonData } from '@/features/account/server-person';
import { ElderAccessForm } from '@/features/setup/access';
import { useDb } from '@/infrastructure/local/db';
import { strings } from '@/i18n';
import { spacing } from '@/theme';

/** Ajustes > Mis personas > Acceso: pantalla completa (antes una hoja que se cortaba con texto grande). */
export default function ElderAccess() {
  const { elderId } = useLocalSearchParams<{ elderId: string }>();
  const elder = useDb((s) => (elderId ? s.elders[elderId] : undefined));
  return (
    <ScreenContainer keyboard header={<ScreenHeader title={elder ? strings.setup.access.title(elder.firstName) : strings.setup.access.manage} fallback="/settings/people" />}>
      {elder ? <ElderAccessForm elder={elder} /> : null}
      {elder && FEATURES.serverData ? <View style={{ marginTop: spacing.section }}><ServerPersonData elder={elder} /></View> : null}
    </ScreenContainer>
  );
}
