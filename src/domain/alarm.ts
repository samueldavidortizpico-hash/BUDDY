/**
 * Timbres de una toma sin confirmar, en minutos desde su hora. Primero insiste el celular; cuando terminan, el servidor avisa al
 * cuidador. Los tres perfiles son los del contrato 1.1.0 (`alarmProfile`); con un servidor anterior se elige en el celular que suena.
 */
export type AlarmProfile = 'normal' | 'soft' | 'insistent';
/** Como los manda el servidor: suena `ringMin` y descansa `pauseMin`. */
export type RingSpan = { ringMin: number; pauseMin: number };

export interface Ring {
  at: number;
  /** Minutos que se queda (y suena, si `loop`). `null`: suena una vez y queda en la lista de avisos hasta abrirlo. */
  forMin: number | null;
  /** Suena sin parar, con el sonido de alarma y a pantalla completa si el celular lo permite. */
  loop: boolean;
}

/** Al terminar el último timbre queda un aviso fijo. Lo que no se pueda leer (vacío, negativo) no deja la toma sin aviso. */
export function ringsFrom(spans: RingSpan[]): Ring[] {
  let at = 0;
  const rings: Ring[] = [];
  for (const { ringMin, pauseMin } of spans) {
    if (!(ringMin > 0) || !(pauseMin >= 0)) return ALARM_RINGS[DEFAULT_ALARM];
    rings.push({ at, forMin: ringMin, loop: true });
    at += ringMin + pauseMin;
  }
  return rings.length ? [...rings, { at, forMin: null, loop: false }] : ALARM_RINGS[DEFAULT_ALARM];
}

const spans = (...pairs: [number, number][]) => ringsFrom(pairs.map(([ringMin, pauseMin]) => ({ ringMin, pauseMin })));
export const DEFAULT_ALARM: AlarmProfile = 'normal';
export const ALARM_RINGS: Record<AlarmProfile, Ring[]> = {
  normal: spans([10, 5], [5, 5], [3, 0]),
  soft: spans([3, 10], [3, 10], [3, 0]),
  insistent: spans([10, 2], [8, 0]),
};
/** Hasta cuándo puede sonar algo por una toma. */
export const lastRingMin = (rings: Ring[]) => rings[rings.length - 1].at;
/** A qué minuto avisa a la familia un servidor que todavía no tiene perfiles (contrato 1.0.0). */
export const NOTICE_MIN = 30;
