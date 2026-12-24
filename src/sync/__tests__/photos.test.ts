/** Foto antes de subir: siempre una copia JPEG de máximo 1 MB, y la copia se borra pase lo que pase. */
import { askPhotoUpload, MAX_PHOTO_BYTES } from '@/api';

import { uploadPhoto } from '../photos';

const mockSizes: number[] = [];
const mockFiles = new Map<string, number>();
const mockUpload = jest.fn(async (_uri: string) => ({ status: 200 }));
const mockLoad = jest.fn();
jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(mockUri: string) { this.uri = mockUri; }
    get exists() { return mockFiles.has(this.uri); }
    get size() { return mockFiles.get(this.uri) ?? 0; }
    delete() { mockFiles.delete(this.uri); }
    upload() { return mockUpload(this.uri); }
  },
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
jest.mock('@/api', () => ({ ...jest.requireActual<object>('@/api/errors'), MAX_PHOTO_BYTES: 1_048_576, askPhotoUpload: jest.fn(async () => ({ uploadUrl: 'https://deposito', headers: {}, expiresAt: '' })) }));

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
