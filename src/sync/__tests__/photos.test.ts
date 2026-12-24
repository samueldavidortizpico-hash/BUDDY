/** Foto: sube siempre una copia JPEG de máximo 1 MB que se borra pase lo que pase; al bajar, si ya no existe es "sin foto". */
import { ApiError, askPhotoUpload, getPhotoUrl, MAX_PHOTO_BYTES } from '@/api';

import { downloadPhoto, uploadPhoto } from '../photos';

const mockSizes: number[] = [];
const mockFiles = new Map<string, number>();
const mockUpload = jest.fn(async (_uri: string) => ({ status: 200 }));
const mockLoad = jest.fn();
const mockDownload = jest.fn(async () => ({ uri: 'file:///bajada.jpg' }));
jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(mockUri: string) { this.uri = mockUri; }
    get exists() { return mockFiles.has(this.uri); }
    get size() { return mockFiles.get(this.uri) ?? 0; }
    delete() { mockFiles.delete(this.uri); }
    upload() { return mockUpload(this.uri); }
    static downloadFileAsync() { return mockDownload(); }
  },
  Directory: class { create() {} },
  Paths: { document: 'file:///doc' },
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: (uri: string, options: object) => {
      mockLoad(uri, options);
      return {
        release: () => undefined,
        renderAsync: async () => ({
          release: () => undefined,
          saveAsync: async ({ compress }: { compress: number }) => {
            mockFiles.set(`copia-${compress}`, mockSizes.shift()!);
            return { uri: `copia-${compress}` };
          },
        }),
      };
    },
  },
}));
jest.mock('@/api', () => ({ ...jest.requireActual<object>('@/api/errors'), MAX_PHOTO_BYTES: 1_048_576, getPhotoUrl: jest.fn(async () => 'https://deposito/foto'), askPhotoUpload: jest.fn(async () => ({ uploadUrl: 'https://deposito', headers: {}, expiresAt: '' })) }));

const send = (...sizes: number[]) => {
  mockSizes.splice(0, mockSizes.length, ...sizes);
  mockFiles.clear();
  mockFiles.set('galeria.png', 9_000_000);
  return uploadPhoto('e', 'm', 'galeria.png');
};
beforeEach(() => jest.clearAllMocks());

it('una foto de 9 MB sale en una copia que cabe, con su tamaño real, y la original no se toca', async () => {
  await expect(send(2_000_000, MAX_PHOTO_BYTES)).resolves.toBe(true);
  expect(mockLoad).toHaveBeenCalledWith('galeria.png', { maxWidth: 1600, maxHeight: 1600 });
  expect(askPhotoUpload).toHaveBeenCalledWith('e', 'm', MAX_PHOTO_BYTES);
  expect(mockUpload).toHaveBeenCalledWith('copia-0.6');
  expect([...mockFiles.keys()]).toEqual(['galeria.png']);
});

it('si no cabe ni con la calidad más baja, no pide subirla', async () => {
  await expect(send(3_000_000, 2_000_000, MAX_PHOTO_BYTES + 1)).resolves.toBe(false);
  expect(askPhotoUpload).not.toHaveBeenCalled();
  expect([...mockFiles.keys()]).toEqual(['galeria.png']);
});

it('si la subida falla, lo dice y no deja la copia', async () => {
  mockUpload.mockResolvedValueOnce({ status: 403 });
  await expect(send(500_000)).rejects.toMatchObject({ status: 403 });
  expect([...mockFiles.keys()]).toEqual(['galeria.png']);
});

it('sin archivo no hay nada que subir', async () => {
  await expect(uploadPhoto('e', 'm', 'borrada.jpg')).resolves.toBe(false);
  expect(mockLoad).not.toHaveBeenCalled();
});

it('si el depósito ya no tiene la foto (403 o 404) es "sin foto", con el mensaje de Android y el de iPhone', async () => {
  await expect(downloadPhoto('e', 'm')).resolves.toBe('file:///bajada.jpg');
  for (const status of [': 403', ' 403', ': 404', ' 404']) {
    mockDownload.mockRejectedValueOnce(new Error(`Unable to download a file: response has status${status}`));
    await expect(downloadPhoto('e', 'm')).resolves.toBeNull();
  }
});

it('otro fallo no se confunde con "sin foto": se lanza para repetirlo', async () => {
  mockDownload.mockRejectedValueOnce(new Error('Unable to download a file: response has status: 503'));
  await expect(downloadPhoto('e', 'm')).rejects.toThrow('503');
  jest.mocked(getPhotoUrl).mockRejectedValueOnce(new ApiError('CONSENT_PENDING', 403)); // el 403 de la API es otra cosa
  await expect(downloadPhoto('e', 'm')).rejects.toMatchObject({ code: 'CONSENT_PENDING' });
});
