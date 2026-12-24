/**
 * Foto del medicamento entre celulares (contrato 1.1.0, C): sube y baja directo al depósito privado con una URL de 5 minutos.
 * Antes de subir se hace una copia JPEG de máximo 1 MB: cabe en el contrato, el tipo que se declara siempre es cierto y no lleva los
 * datos ocultos de la foto original (dónde y cuándo se tomó). La del celular no se toca.
 */
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

import { ApiError, askPhotoUpload, deletePhoto, getPhotoUrl, isApiError, MAX_PHOTO_BYTES } from '@/api';

/** Lado mayor de la copia: la letra de la caja se lee y casi siempre cabe a la primera. */
const MAX_SIDE = 1600;

/** Copia JPEG que cabe en `MAX_PHOTO_BYTES`, o `null` si ni con la calidad más baja cabe. Quien la pide la borra. */
export async function shrinkPhoto(uri: string): Promise<File | null> {
  // `maxWidth`/`maxHeight` reducen al leer: una foto de 50 MP no entra completa en memoria.
  const context = ImageManipulator.manipulate(uri, { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE });
  try {
    const image = await context.renderAsync();
    try {
      for (const compress of [0.8, 0.6, 0.4]) {
        const copy = new File((await image.saveAsync({ format: SaveFormat.JPEG, compress })).uri);
        if (copy.size > 0 && copy.size <= MAX_PHOTO_BYTES) return copy;
        copy.delete();
      }
      return null;
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}

/** `false`: no cabe o no existe; no sirve repetir. Un fallo de red se lanza. */
export async function uploadPhoto(elderId: string, medId: string, uri: string | null): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (!uri) {
    await deletePhoto(elderId, medId);
    return true;
  }
  if (!new File(uri).exists) return false;
  const copy = await shrinkPhoto(uri);
  if (!copy) return false;
  try {
    const { uploadUrl, headers } = await askPhotoUpload(elderId, medId, copy.size);
    const res = await copy.upload(uploadUrl, { httpMethod: 'PUT', headers, sessionType: 'foreground' });
    if (res.status < 200 || res.status > 299) throw new ApiError('UNKNOWN', res.status);
    return true;
  } finally {
    copy.delete();
  }
}

/** El depósito responde 403 (o 404) si el archivo no está. Expo solo da el código en el mensaje: "…response has status: 403" (Android; iPhone, sin ":"). */
const notInStore = (e: unknown) => /response has status:? 40[34]\b/.test(e instanceof Error ? e.message : '');

/** Copia local de la foto, o `null` si no hay: ya no existe, se cortó la subida o todavía está subiendo. */
export async function downloadPhoto(elderId: string, medId: string): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    const url = await getPhotoUrl(elderId, medId);
    const dir = new Directory(Paths.document, 'buddy-photos');
    dir.create({ idempotent: true, intermediates: true });
    return (await File.downloadFileAsync(url, new File(dir, `${randomUUID()}.jpg`))).uri;
  } catch (e) {
    if (isApiError(e, 'NOT_FOUND') || notInStore(e)) return null;
    throw e;
  }
}
