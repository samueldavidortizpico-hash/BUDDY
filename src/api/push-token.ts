/**
 * Token de avisos de Expo. No pide permiso: eso lo hace una pantalla, en contexto. Llama a los servidores de Expo y falla sin
 * red. En Expo Go para Android no existe; en Android necesita además las credenciales de FCM en EAS.
 */
import * as Notifications from 'expo-notifications';

import { notificationPermission } from '@/infrastructure/notifications';

import { ApiError } from './errors';

export async function getPushToken(): Promise<string | null> {
  if ((await notificationPermission(false)) !== 'granted') return null;
  try {
    return (await Notifications.getExpoPushTokenAsync()).data;
  } catch {
    throw new ApiError('PUSH_TOKEN_UNAVAILABLE');
  }
}
