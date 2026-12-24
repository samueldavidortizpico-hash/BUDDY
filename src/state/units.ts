/** Unidades de peso y estatura de este celular. Mientras nadie elija, las del idioma y país del celular. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { isImperial, type HeightUnit, type WeightUnit } from '@/domain/measure';

const imperial = isImperial(Intl.DateTimeFormat().resolvedOptions().locale);

export const useUnits = create<{ weight: WeightUnit; height: HeightUnit }>()(
  persist(() => ({ weight: (imperial ? 'lb' : 'kg') as WeightUnit, height: (imperial ? 'ft' : 'cm') as HeightUnit }), {
    name: 'buddy.units',
    storage: createJSONStorage(() => AsyncStorage),
  }),
);
