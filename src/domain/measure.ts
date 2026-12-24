/** Peso y estatura: se guardan siempre en kg y cm; la unidad solo cambia cómo se eligen y se muestran. */
export type WeightUnit = 'kg' | 'lb';
export type HeightUnit = 'cm' | 'ft';
export const WEIGHT_KG = [25, 250] as const;
export const HEIGHT_CM = [100, 230] as const;

const LB = 0.45359237;
const IN = 2.54;
export const kgToLb = (kg: number) => Math.round(kg / LB);
/** Con un decimal: suficiente para que la libra elegida vuelva a ser la misma. */
export const lbToKg = (lb: number) => Math.round(lb * LB * 10) / 10;
export const cmToFeet = (cm: number) => {
  const inches = Math.round(cm / IN);
  return { ft: Math.floor(inches / 12), inch: inches % 12 };
};
export const feetToCm = (ft: number, inch: number) => Math.round((ft * 12 + inch) * IN);

export const weightText = (kg: number, unit: WeightUnit) => (unit === 'lb' ? `${kgToLb(kg)} lb` : `${String(kg).replace('.', ',')} kg`);
export const heightText = (cm: number, unit: HeightUnit) => {
  if (unit === 'cm') return `${String(cm).replace('.', ',')} cm`;
  const { ft, inch } = cmToFeet(cm);
  return `${ft} pies ${inch} pulgadas`;
};

/** Estados Unidos, Liberia y Myanmar usan libras y pies ("en-US", "es-US"). */
export const isImperial = (locale: string) => /-(US|LR|MM)\b/i.test(locale);
