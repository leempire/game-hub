import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { capeColors as c } from '../theme';
import type { Pilot, Snapshot } from './pilot';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export interface Props {
  pilot: Pilot;
  state: Snapshot;
  width: number;
  height: number;
}
type Kind = 'normal' | 'accent' | 'mint' | 'quiet' | 'danger';
type ButtonProps = {
  id?: string;
  label: string;
  press: () => void;
  kind?: Kind;
  icon?: IconName;
  round?: boolean;
  wide?: boolean;
  disabled?: boolean;
  small?: boolean;
  selected?: boolean;
};
export function Button({
  id,
  label,
  press,
  kind = 'normal',
  icon,
  round,
  wide,
  disabled,
  small,
  selected,
}: ButtonProps) {
  const color = kind === 'mint' || kind === 'accent' ? c.ink : kind === 'danger' ? c.coral : c.white;
  return (
    <Pressable
      onPress={press}
      disabled={disabled}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      testID={id}
      style={({ pressed }) => [
        s.button,
        s[kind],
        wide && s.grow,
        round && s.round,
        small && !round && { paddingHorizontal: 8 },
        disabled && s.dim,
        pressed && s.pressed,
      ]}
    >
      {!!icon && <Ionicons name={icon} size={round ? 21 : small ? 16 : 19} color={color} />}
      {!round && (
        <Text numberOfLines={1} style={[s.buttonText, small && { fontSize: 13 }, { color }]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}
export function clock(t: number) {
  const seconds = Math.min(59999, Math.floor(Math.max(0, t)));
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}
export function Medals({ count, size = 17 }: { count: number; size?: number }) {
  return (
    <View style={s.stars} accessibilityLabel={count + ' 星'}>
      {[1, 2, 3].map(k => (
        <Ionicons
          key={k}
          name={k <= count ? 'star' : 'star-outline'}
          size={size}
          color={k <= count ? c.sun : c.steel}
        />
      ))}
    </View>
  );
}
export const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  title: { color: c.white, fontSize: 21, lineHeight: 28, fontWeight: '900' },
  hint: { color: c.silver, fontSize: 13, lineHeight: 19, fontWeight: '600' },
  text: { color: c.white, fontSize: 15, lineHeight: 22, fontWeight: '700' },
  mono: { fontVariant: ['tabular-nums'], color: c.white, fontWeight: '800' },
  shell: { backgroundColor: c.glass, borderColor: c.outline, borderWidth: 1, borderRadius: 16 },
  button: {
    borderRadius: 13,
    borderWidth: 1,
    borderColor: c.outline,
    paddingHorizontal: 14,
    minHeight: 45,
    minWidth: 44,
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  normal: { backgroundColor: c.glass },
  accent: { backgroundColor: c.sun, borderColor: c.sun },
  mint: { backgroundColor: c.mint, borderColor: c.mint },
  danger: { backgroundColor: c.night, borderColor: c.coral },
  quiet: { backgroundColor: c.clear, borderColor: c.clear },
  grow: { flex: 1 },
  round: { width: 45, height: 45, paddingHorizontal: 0, borderRadius: 24 },
  pressed: { opacity: 0.73 },
  dim: { opacity: 0.51 },
  buttonText: { fontWeight: '900', textAlign: 'center', fontSize: 15, flexShrink: 1 },
  stars: { flexDirection: 'row', alignItems: 'center', gap: 1 },
});
