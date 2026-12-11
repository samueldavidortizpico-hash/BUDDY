/** Auditoría 2026-12-11 (S6): borrar los datos de una cuenta borra también sus fotos, y solo las suyas. */
import { purgeAccountData, useDb } from '../local/db';
import { deletePhoto } from '../local/media';

jest.mock('../local/media', () => ({ deletePhoto: jest.fn() }));

const meta = (id: string, ownerUserId: string) => ({ id, ownerUserId, elderId: 'e1', createdBy: ownerUserId, createdAt: '', updatedAt: '', deletedAt: null, syncStatus: 'synced' as const, version: 1 });

it('deletes the photos of the purged account and keeps the other account ones', () => {
  useDb.setState({
    medications: {
      m1: { ...meta('m1', 'u1'), photoUri: 'file:///doc/buddy-photos/a.jpg' },
      m2: { ...meta('m2', 'u2'), photoUri: 'file:///doc/buddy-photos/b.jpg' },
    } as never,
    messages: { x1: { ...meta('x1', 'u1'), imageUri: 'file:///doc/buddy-photos/c.jpg' } } as never,
  });
  purgeAccountData('u1');
  expect((deletePhoto as jest.Mock).mock.calls.map((c) => c[0]).sort()).toEqual(['file:///doc/buddy-photos/a.jpg', 'file:///doc/buddy-photos/c.jpg']);
  expect(Object.keys(useDb.getState().medications)).toEqual(['m2']);
});
