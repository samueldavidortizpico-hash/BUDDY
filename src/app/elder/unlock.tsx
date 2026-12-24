import { ScreenContainer } from '@/components/screen-container';
import { ScreenHeader } from '@/components/screen-header';
import { FEATURES } from '@/config/features';
import { ServerSwitch } from '@/features/account/server-switch';
import { AdminPasswordForm } from '@/features/elder/admin-password-form';

/** Legacy locked handoffs remain navigable; new access always verifies the account password. */
export default function Unlock() {
  return <ScreenContainer keyboard header={<ScreenHeader title="Entrar como administrador" fallback="/elder" />}>
    {FEATURES.serverData ? <ServerSwitch to="admin" /> : <AdminPasswordForm />}
  </ScreenContainer>;
}
