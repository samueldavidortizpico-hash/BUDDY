/**
 * Avisos push del servidor (modo servidor, iPhone y Android). No dibuja nada.
 *
 * - **Registro:** el celular del cuidador se registra (`PUT /devices/{id}`) al iniciar sesión y al abrir la app, si ya dio permiso
 *   de avisos; sin eso no le llega ninguna alerta. El del adulto mayor lo registra `src/reminders` (un solo celular activo).
 * - **Tocar un aviso** abre la pantalla correcta: `ALERT` y `HELP` → Alertas de esa persona; `REMINDER` → Inicio del adulto mayor;
 *   `APPOINTMENT` → Citas.
 * - **Con la app abierta** el aviso se muestra igual (`setNotificationHandler`) y se relee del servidor: el texto del push es
 *   genérico y el detalle se pide con sesión (regla 9 del contrato). Un `noticeId` repetido no se muestra dos veces.
 * - **En segundo plano o cerrada** lo muestra el sistema; al tocarlo, `useLastNotificationResponse` lo entrega al abrir.
 */
import * as Notifications from 'expo-notifications';
import { useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';

import { registerDevice } from '@/api';
import { roleOf } from '@/domain/auth';
import type { Role } from '@/domain/types';
import { notificationPermission } from '@/infrastructure/notifications';
import { elderActions } from '@/state/actions';
import { useSession } from '@/state/session';
import { syncNow } from '@/sync';

/** A dónde lleva un aviso tocado. Pura: `data` viene de afuera y puede traer cualquier cosa. */
export function pushTarget(data: unknown, role: Role): { href: Href; elderId: string | null } | null {
  if (typeof data !== 'object' || data === null) return null;
  const { type, elderId } = data as Record<string, unknown>;
  const id = typeof elderId === 'string' && elderId ? elderId : null;
  if ((type === 'ALERT' || type === 'HELP') && role === 'caregiver') return { href: '/alerts' as Href, elderId: id };
  if (type === 'APPOINTMENT') return role === 'elder' ? { href: '/elder' as Href, elderId: null } : role === 'caregiver' ? { href: '/routine?seg=appointments' as Href, elderId: id } : null;
  if ((type === 'REMINDER' || type === 'LOCATION_REQUEST') && role === 'elder') return { href: '/elder' as Href, elderId: null };
  return null;
}

export function PushRouter() {
  const router = useRouter();
  const user = useSession((s) => s.user);
  const role = user ? roleOf(user) : null;
  const response = Notifications.useLastNotificationResponse();

  // Cuidador: este celular recibe sus alertas. Sin permiso no pide nada aquí: lo pide la pantalla de Alertas, en contexto.
  useEffect(() => {
    if (role !== 'caregiver') return;
    void notificationPermission(false)
      .then((p) => (p === 'granted' ? registerDevice() : null))
      .catch(() => undefined); // sin red o sin FCM: se reintenta en la próxima apertura; Alertas dice si no hay avisos
  }, [role, user?.id]);

  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener((n) => {
      if (role && pushTarget(n.request.content.data, role)) void syncNow();
    });
    return () => sub.remove();
  }, [role]);

  useEffect(() => {
    if (!response || !role || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const target = pushTarget(response.notification.request.content.data, role);
    void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    if (!target) return;
    if (target.elderId) elderActions.setActive(target.elderId);
    void syncNow();
    router.push(target.href);
  }, [response, role, router]);

  return null;
}
