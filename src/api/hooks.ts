/**
 * Hooks de lectura. Las acciones (crear, editar, revocar…) son las funciones de `@/api`; después, `reload()`.
 * Nunca muestran datos de otra cuenta: al cambiar la sesión se vacían.
 */
import { useCallback, useEffect, useState } from 'react';

import { useSession } from '@/auth';

import { ApiError } from './errors';
import {
  getConsent,
  getElder,
  getElderLinks,
  getInvites,
  getMe,
  getMedications,
  getOccurrences,
  type Consent,
  type Elder,
  type ElderLink,
  type Invite,
  type Medications,
  type MeResult,
  type Occurrences,
} from './index';

export interface ReadResult<T> {
  /** Lo último que se leyó. Sigue aquí si una recarga falla: mirar también `error` para decir que puede no estar al día. */
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  reload: () => void;
}

/** `read` debe ser una función estable del módulo, no una creada en el render. */
function useRead<T>(read: (id: string) => Promise<T>, id: string): ReadResult<T> {
  const session = useSession();
  const key = session.status === 'signedIn' ? `${session.userId} ${session.startedAt} ${id}` : null;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string | null; attempt: number; data: T | null; error: ApiError | null }>({ key: null, attempt: 0, data: null, error: null });

  useEffect(() => {
    if (key === null) return;
    let live = true;
    read(id).then(
      (data) => live && setResult({ key, attempt, data, error: null }),
      (e: unknown) =>
        live &&
        setResult((prev) => ({ key, attempt, data: prev.key === key ? prev.data : null, error: e instanceof ApiError ? e : new ApiError('UNKNOWN') })),
    );
    return () => {
      live = false;
    };
  }, [read, id, key, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const current = key !== null && result.key === key;
  return {
    data: current ? result.data : null,
    error: current ? result.error : null,
    loading: key !== null && (!current || result.attempt !== attempt),
    reload,
  };
}

const readMe = () => getMe();
const readCareData = () => getConsent('CARE_DATA');
const readOccurrences = (id: string) => {
  const [elderId, from, to] = JSON.parse(id) as [string, string, string];
  return getOccurrences(elderId, from, to);
};

export const useMe = (): ReadResult<MeResult> => useRead(readMe, '');
export const useElder = (elderId: string): ReadResult<Elder> => useRead(getElder, elderId);
/** Solo en la cuenta del adulto mayor. */
export const useCareDataConsent = (): ReadResult<Consent> => useRead(readCareData, '');
/** Solo el cuidador principal. */
export const useInvites = (elderId: string): ReadResult<Invite[]> => useRead(getInvites, elderId);
/** Solo el cuidador principal. */
export const useElderLinks = (elderId: string): ReadResult<ElderLink[]> => useRead(getElderLinks, elderId);
/** Con sus horarios. Después de guardar, borrar o recibir `VERSION_CONFLICT`: `reload()`. */
export const useMedications = (elderId: string): ReadResult<Medications> => useRead(getMedications, elderId);
/**
 * Tomas entre dos fechas AAAA-MM-DD del adulto mayor, inclusive. `data.today` dice qué día es para él: mostrar los botones de
 * marcar solo si `localDate <= today`. Después de marcar o recibir `VERSION_CONFLICT`: `reload()`.
 */
export const useOccurrences = (elderId: string, from: string, to: string): ReadResult<Occurrences> => useRead(readOccurrences, JSON.stringify([elderId, from, to]));
