/**
 * Etapas REALES del arranque de BUDDY (puro). El progreso es la fracción de tareas terminadas, no un porcentaje
 * inventado; el mensaje bajo la barra es la tarea que se está haciendo de verdad.
 */
import type { OpenFailure } from '@/infrastructure/local/encrypted-storage';

export type StageKey = 'appearance' | 'fonts' | 'data' | 'session';

export const STAGE_LABEL: Record<StageKey, string> = {
  appearance: 'Preparando tu tema',
  fonts: 'Cargando las letras',
  data: 'Abriendo tus datos guardados',
  session: 'Revisando tu sesión',
};

/** Pasado este tiempo sin terminar, se avisa que está tardando; pasado el límite, se ofrece reintentar. */
export const SLOW_MS = 4000;
export const FAIL_MS = 15000;

/** `slow`: nada falló, pero se pasó el límite. Lo demás es la causa real por la que no abrió la base. */
export type FailReason = OpenFailure | 'slow';

export const FAIL_TEXT: Record<FailReason, string> = {
  key_lost: 'BUDDY no puede abrir lo que guardaste en este teléfono: ya no está la clave que lo protege.',
  tampered: 'Lo que guardaste en este teléfono está dañado y BUDDY no puede abrirlo. No se borró nada.',
  unavailable: 'BUDDY no pudo leer lo que guardaste en este teléfono. No se borró nada.',
  slow: 'BUDDY está tardando demasiado en abrir. Tus datos siguen guardados en el teléfono.',
};

export const START_OVER = {
  action: 'Empezar de nuevo',
  title: '¿Empezar de nuevo?',
  body: [
    'BUDDY quedará vacío. Tendrás que entrar otra vez y volver a registrar los medicamentos y sus horarios.',
    'Los recordatorios se apagan hasta que lo hagas.',
    'Lo que guardaste antes no se borra: queda aparte en este teléfono, pero BUDDY no puede abrirlo.',
  ],
  confirm: 'Sí, empezar de nuevo',
  back: 'Volver',
  error: 'No se pudo empezar de nuevo. No se borró nada. Inténtalo otra vez.',
};

export type BootView =
  | { kind: 'loading'; progress: number; message: string; slow: boolean }
  | { kind: 'ready' }
  | { kind: 'failed'; reason: FailReason };

export function bootView(done: Record<StageKey, boolean>, elapsedMs: number, failure: OpenFailure | null = null): BootView {
  const keys = Object.keys(STAGE_LABEL) as StageKey[];
  const pending = keys.filter((k) => !done[k]);
  if (!pending.length) return { kind: 'ready' };
  if (failure && !done.data) return { kind: 'failed', reason: failure }; // se sabe la causa: no se espera al límite
  if (elapsedMs >= FAIL_MS) return { kind: 'failed', reason: 'slow' };
  return { kind: 'loading', progress: (keys.length - pending.length) / keys.length, message: STAGE_LABEL[pending[0]], slow: elapsedMs >= SLOW_MS };
}
