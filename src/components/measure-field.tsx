/** Peso y estatura en rueda, con la unidad que prefiera quien los escribe. Nada se guarda sin tocar "Guardar". */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { cmToFeet, feetToCm, HEIGHT_CM, heightText, kgToLb, lbToKg, WEIGHT_KG, weightText } from '@/domain/measure';
import { strings } from '@/i18n';
import { useUnits } from '@/state/units';
import { spacing } from '@/theme';

import { AppText } from './app-text';
import { Button } from './button';
import { BottomSheet } from './feedback';
import { Segmented } from './forms';
import { PickerField, StepButton, Wheel, WheelRow } from './time-picker';

const M = strings.measure;
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const KG = range(WEIGHT_KG[0], WEIGHT_KG[1]);
const LB = range(kgToLb(WEIGHT_KG[0]) + 1, kgToLb(WEIGHT_KG[1]) - 1);
const CM = range(HEIGHT_CM[0], HEIGHT_CM[1]);
/** De 3 pies 4 a 7 pies 6: dentro de 100–230 cm. */
const INCHES = range(40, 90);
/** Dónde abre la rueda si aún no hay dato. No se guarda: solo es el punto de partida. */
const START = { weight: 65, height: 160 };

export function MeasureField({ kind, label, value, onChange }: { kind: 'weight' | 'height'; label: string; value: number | null; onChange: (metric: number | null) => void }) {
  const units = useUnits();
  const [open, setOpen] = useState(false);
  const text = (v: number) => (kind === 'weight' ? weightText(v, units.weight) : heightText(v, units.height));
  return (
    <>
      <PickerField icon={kind === 'weight' ? 'chart' : 'user'} label={label} text={value === null ? M.empty : text(value)} hint={M.hint} onPress={() => setOpen(true)} />
      {open ? <Sheet kind={kind} title={label} value={value} text={text} onClose={() => setOpen(false)} onChange={onChange} /> : null}
    </>
  );
}

function Sheet({ kind, title, value, text, onClose, onChange }: { kind: 'weight' | 'height'; title: string; value: number | null; text: (v: number) => string; onClose: () => void; onChange: (v: number | null) => void }) {
  const units = useUnits();
  const [draft, setDraft] = useState(value ?? START[kind]);
  // Cada unidad: qué números muestra la rueda y a qué valor en kg o cm equivale cada uno.
  const scale =
    kind === 'weight'
      ? units.weight === 'kg'
        ? { items: KG, at: Math.round(draft), metric: (n: number) => n, name: (n: number) => `${n}` }
        : { items: LB, at: kgToLb(draft), metric: lbToKg, name: (n: number) => `${n}` }
      : units.height === 'cm'
        ? { items: CM, at: Math.round(draft), metric: (n: number) => n, name: (n: number) => `${n}` }
        : { items: INCHES, at: cmToFeet(draft).ft * 12 + cmToFeet(draft).inch, metric: (n: number) => feetToCm(0, n), name: (n: number) => `${Math.floor(n / 12)}′ ${n % 12}″` };
  const index = Math.max(0, Math.min(scale.items.length - 1, scale.at - scale.items[0]));
  const move = (i: number) => setDraft(scale.metric(scale.items[Math.max(0, Math.min(scale.items.length - 1, i))]));
  const unit = units[kind];
  return (
    <BottomSheet visible onClose={onClose} title={title}>
      {kind === 'weight' ? (
        <Segmented big label={M.unit} value={units.weight} onChange={(weight) => useUnits.setState({ weight })} options={[{ key: 'kg', label: M.kg }, { key: 'lb', label: M.lb }]} />
      ) : (
        <Segmented big label={M.unit} value={units.height} onChange={(height) => useUnits.setState({ height })} options={[{ key: 'cm', label: M.cm }, { key: 'ft', label: M.ft }]} />
      )}
      <AppText variant="heroL" align="center" accessibilityLiveRegion="polite">{text(draft)}</AppText>
      <WheelRow>
        <Wheel key={unit} wide items={scale.items.map(scale.name)} index={index} onIndex={move} label={title} />
      </WheelRow>
      <View style={styles.steps}>
        <StepButton icon="minus" label={M.less} onPress={() => move(index - 1)} />
        <StepButton icon="plus" label={M.more} onPress={() => move(index + 1)} />
      </View>
      <Button label={strings.common.save} haptic onPress={() => { onChange(draft); onClose(); }} />
      {value === null ? null : <Button label={M.remove} variant="ghost" size="md" onPress={() => { onChange(null); onClose(); }} />}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({ steps: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm } });
