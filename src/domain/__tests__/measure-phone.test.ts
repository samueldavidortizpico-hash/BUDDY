import { toElderPatch } from '@/sync/mappers';
import { ageOn } from '@/utils/dates';

import { cmToFeet, feetToCm, heightText, isImperial, kgToLb, lbToKg, weightText } from '../measure';
import type { Elder } from '../types';
import { formatPhone, isValidPhone, joinPhone, splitPhone, toE164 } from '../validation';

it('elegir una libra o una pulgada y volver a abrir la rueda muestra la misma', () => {
  for (let lb = 56; lb <= 550; lb++) expect(kgToLb(lbToKg(lb))).toBe(lb);
  for (let inch = 40; inch <= 90; inch++) {
    const { ft, inch: rest } = cmToFeet(feetToCm(0, inch));
    expect(ft * 12 + rest).toBe(inch);
  }
  expect(weightText(70.5, 'kg')).toBe('70,5 kg');
  expect(weightText(68, 'lb')).toBe('150 lb');
  expect(heightText(180, 'ft')).toBe('5 pies 11 pulgadas');
});

it('libras y pies solo de entrada para quien tiene el celular de un país que los usa', () => {
  expect(['es-US', 'en-US'].every(isImperial)).toBe(true);
  expect(['es-CO', 'es', 'es-419', 'en-GB'].some(isImperial)).toBe(false);
});

it('Colombia se guarda como siempre y los demás países con su código', () => {
  expect(joinPhone('57', '300 123 4567')).toBe('300 123 4567');
  expect(joinPhone('1', '305 555-0123')).toBe('+13055550123');
  expect(splitPhone('+593991234567')).toEqual({ code: '593', number: '991234567' });
  expect(splitPhone('+573001234567')).toEqual({ code: '57', number: '3001234567' });
  expect(splitPhone('+81312345678')).toEqual({ code: '', number: '+81312345678' });
  expect(formatPhone('+573001234567')).toBe('300 123 4567');
  expect(formatPhone('+13055550123')).toBe('+1 3055550123');
  expect(['3001234567', '+57 300 123 4567', '+13055550123', '123', '6012345678'].map(isValidPhone)).toEqual([true, true, true, true, true]);
  expect(['300123', '+1', '', '+34'].some(isValidPhone)).toBe(false);
});

it('el celular del adulto mayor sí llega al servidor, con código de país (antes se perdía sin avisar)', () => {
  expect(toE164('300 123 4567')).toBe('+573001234567');
  expect(toE164('123')).toBeNull();
  const elder = { firstName: '[PRUEBA] Ana', lastName: '', gender: 'female', birthDate: null, checkinTime: null, phone: '3001234567' } as unknown as Elder;
  expect(toElderPatch(elder).phone).toBe('+573001234567');
  expect(toElderPatch({ ...elder, phone: '' })).not.toHaveProperty('phone');
});

it('la edad cambia el día del cumpleaños, no antes', () => {
  expect(ageOn('1944-12-24', new Date(2026, 11, 23))).toBe(81);
  expect(ageOn('1944-12-24', new Date(2026, 11, 24))).toBe(82);
});
