/** Teléfono de una persona a quien llamar, con el código de su país. Solo para contactos: las citas llevan un teléfono libre. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { COUNTRY_CODES, joinPhone, splitPhone } from '@/domain/validation';
import { strings } from '@/i18n';
import { radius, spacing, touch } from '@/theme';
import { makeStyles, useTheme } from '@/theme/provider';

import { AppText } from './app-text';
import { BottomSheet } from './feedback';
import { Field } from './forms';
import { Icon } from './icon';
import { PressableScale } from './pressable-scale';

const P = strings.phone;

export function PhoneField({ label, value, onChange, error, hint, optional }: { label: string; value: string; onChange: (phone: string) => void; error?: string; hint?: string; optional?: boolean }) {
  const t = useTheme();
  const s = useStyles();
  const [open, setOpen] = useState(false);
  const { code, number } = splitPhone(value);
  const country = COUNTRY_CODES.find((c) => c.code === code);
  return (
    <View style={s.row}>
      <View style={s.country}>
        <AppText variant="secondary">{P.label}</AppText>
        <PressableScale onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={P.country(country?.name ?? P.other, code)} accessibilityHint={P.countryHint} style={s.code}>
          <AppText variant="bodyStrong">{code ? `+${code}` : '+'}</AppText>
          <Icon name="pencil" size={16} color={t.c.muted} />
        </PressableScale>
      </View>
      {/* Pegado con "+" manda el código que trae; escrito, se le pone el elegido. */}
      <Field style={s.flex} label={label} optional={optional} value={number} onChangeText={(v) => onChange(v.trim().startsWith('+') ? v : joinPhone(code, v))} keyboardType="phone-pad" icon="phone" error={error} hint={code === '57' ? hint : undefined} />
      <BottomSheet visible={open} onClose={() => setOpen(false)} title={P.title}>
        <View accessibilityRole="radiogroup" style={s.list}>
          {COUNTRY_CODES.map((c) => (
            <PressableScale
              key={c.code}
              accessibilityRole="radio"
              accessibilityState={{ checked: c.code === code }}
              accessibilityLabel={`${c.name}, +${c.code}`}
              style={[s.item, c.code === code && s.itemOn]}
              onPress={() => {
                onChange(joinPhone(c.code, number.replace(/\D/g, '')));
                setOpen(false);
              }}
            >
              <AppText variant="bodyStrong" style={s.flex}>{c.name}</AppText>
              <AppText variant="body" color={t.c.muted}>{`+${c.code}`}</AppText>
            </PressableScale>
          ))}
        </View>
      </BottomSheet>
    </View>
  );
}

const useStyles = makeStyles((t) =>
  StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    country: { gap: spacing.xs },
    code: { minHeight: touch.primary, minWidth: 84, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: spacing.sm, borderRadius: radius.input, backgroundColor: t.c.surface, ...t.hairline },
    list: { gap: spacing.xs },
    item: { minHeight: touch.primary, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, borderRadius: radius.input, backgroundColor: t.c.surface, ...t.hairline },
    itemOn: { borderWidth: 2, borderColor: t.hc ? t.c.text : t.c.mint, backgroundColor: t.hc ? t.c.bg : t.c.mintPale },
  }),
);
