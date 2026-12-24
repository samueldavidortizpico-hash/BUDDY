/**
 * Cómo suena la alarma de las tomas en este celular. Con el contrato 1.1.0 la elige el cuidador principal y llega en `GET /me`
 * (`server`); con un servidor anterior se elige aquí, en el celular que suena.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { ALARM_RINGS, DEFAULT_ALARM, ringsFrom, type AlarmProfile, type Ring, type RingSpan } from '@/domain/alarm';

/** `alarmProfile` del contrato 1.1.0, tal como llegó. */
export interface ServerAlarmProfile {
  preset: 'NORMAL' | 'SUAVE' | 'INSISTENTE' | 'CUSTOM' | null;
  rings: RingSpan[];
  caregiverNoticeMin: number;
}
export const PRESET_OF = { normal: 'NORMAL', soft: 'SUAVE', insistent: 'INSISTENTE' } as const satisfies Record<AlarmProfile, string>;

interface AlarmState {
  profile: AlarmProfile;
  setProfile: (profile: AlarmProfile) => void;
  /** Nombre, foto y descripción sobre el bloqueo. Apagado por privacidad. */
  showMed: boolean;
  setShowMed: (v: boolean) => void;
  server: ServerAlarmProfile | null;
}
export const useAlarmStore = create<AlarmState>()(
  persist((set) => ({ profile: DEFAULT_ALARM, setProfile: (profile) => set({ profile }), showMed: false, setShowMed: (showMed) => set({ showMed }), server: null }), {
    name: 'buddy.alarm',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: ({ profile, showMed, server }) => ({ profile, showMed, server }),
  }),
);

/** Lo que dijo el servidor sobre ESTE celular (`undefined`: contrato anterior). Solo escribe si cambió: cada cambio reprograma. */
export function setServerAlarm(next: ServerAlarmProfile | undefined): void {
  const now = useAlarmStore.getState().server;
  if (JSON.stringify(next ?? null) !== JSON.stringify(now)) useAlarmStore.setState({ server: next ?? null });
}

/** Un valor guardado que ya no existe no puede dejar una toma sin aviso. */
export const alarmRings = (): Ring[] => {
  const { profile, server } = useAlarmStore.getState();
  return server ? ringsFrom(server.rings) : (ALARM_RINGS[profile] ?? ALARM_RINGS[DEFAULT_ALARM]);
};
