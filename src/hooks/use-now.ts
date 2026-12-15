import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * Hora actual que se actualiza cada `intervalMs` (por defecto 30 s) para recalcular estados de tomas.
 * Auditoría 2026-12-11 (R1, R5): con la app en segundo plano el reloj se detiene (no redibuja pantallas que nadie ve) y
 * al volver se actualiza en el acto, así los estados y el plan de avisos se recalculan con la hora y la zona actuales.
 */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (id) return;
      setNow(new Date());
      id = setInterval(() => setNow(new Date()), intervalMs);
    };
    const stop = () => {
      if (id) clearInterval(id);
      id = null;
    };
    if (AppState.currentState !== 'background') id = setInterval(() => setNow(new Date()), intervalMs);
    const sub = AppState.addEventListener('change', (st) => (st === 'active' ? start() : st === 'background' ? stop() : undefined));
    return () => {
      sub.remove();
      stop();
    };
  }, [intervalMs]);
  return now;
}
