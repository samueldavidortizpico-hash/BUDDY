/**
 * Foto del medicamento entre celulares (contrato 1.1.0, C): sube y baja directo al depósito privado con una URL de 5 minutos.
 * ponytail: BUDDY no reduce la imagen (haría falta otro paquete): si pesa más de 1 MB se queda en este celular y la ficha lo dice.
 */
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { ApiError, askPhotoUpload, deletePhoto, getPhotoUrl, isApiError, MAX_PHOTO_BYTES } from '@/api';

/** `false`: no cabe o no existe; no sirve repetir. Un fallo de red se lanza. */
export async function uploadPhoto(elderId: string, medId: string, uri: string | null): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (!uri) {
    await deletePhoto(elderId, medId);
    return true;
  }
  const file = new File(uri);
  const size = file.exists ? file.size : 0;
  if (!size || size > MAX_PHOTO_BYTES) return false;
  const { uploadUrl, headers } = await askPhotoUpload(elderId, medId, size);
  const res = await file.upload(uploadUrl, { httpMethod: 'PUT', headers, sessionType: 'foreground' });
  if (res.status < 200 || res.status > 299) throw new ApiError('UNKNOWN', res.status);
  return true;
}

/** Copia local de la foto, o `null` si no hay (una subida cortada responde 404: es "sin foto"). */
export async function downloadPhoto(elderId: string, medId: string): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    const url = await getPhotoUrl(elderId, medId);
    const dir = new Directory(Paths.document, 'buddy-photos');
    dir.create({ idempotent: true, intermediates: true });
    return (await File.downloadFileAsync(url, new File(dir, `${randomUUID()}.jpg`))).uri;
  } catch (e) {
    if (isApiError(e, 'NOT_FOUND')) return null;
    throw e;
  }
}
