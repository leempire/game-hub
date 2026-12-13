import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
  type TextStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { harvestColors as c } from '../theme';
import type { Drive } from './drive';
import type { UI } from './types';

export type Glyph = React.ComponentProps<typeof Ionicons>['name'];
export type Layout = {
  game: Drive;
  state: UI;
  width: number;
  height: number;
  full: boolean;
  fullscreen: () => void;
};
export function Label({
  children,
  style,
  id,
  small = false,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  id?: string;
  small?: boolean;
}) {
  return (
    <Text
      testID={id}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
      style={[s.label, small && s.small, style]}
    >
      {children}
    </Text>
  );
}
export function Key({
  id,
  press,
  label,
  icon,
  main,
  disabled,
  style,
}: {
  id?: string;
  press: () => void;
  label: string;
  icon?: Glyph;
  main?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      testID={id ? 'harvest-' + id : undefined}
      onPress={press}
      style={({ pressed }) => [
        s.key,
        s.center,
        s.row,
        main && { backgroundColor: c.gold },
        style,
        (pressed || disabled) && { opacity: disabled ? 0.52 : 0.8 },
      ]}
    >
      {!!icon && <Ionicons name={icon} size={19} color={main ? c.ink : c.paper} />}
      <Label style={[{ flexShrink: 1 }, main && { color: c.ink }]}>{label}</Label>
    </Pressable>
  );
}
export function Meter({ p }: { p: number }) {
  return (
    <View style={s.track}>
      <View style={[s.bar, { width: (Math.min(1, Math.max(0, p)) * 100 + '%') as `${number}%` }]} />
    </View>
  );
}
export function Loading({ percent, back }: { percent: number; back: () => void }) {
  return (
    <View style={[s.cover, s.center, { backgroundColor: c.ink }]}>
      <Ionicons name="leaf" size={38} color={c.gold} />
      <Text style={[s.heading, { marginVertical: 12 }]}>风穗原野</Text>
      <View style={{ width: 200 }}>
        <Meter p={percent / 100} />
      </View>
      <Label style={{ color: c.dim, marginVertical: 10 }}>
        {percent > 70 ? '架起风车' : percent ? '铺开农田' : '连接农场'}　{percent}%
      </Label>
      <Key label="离开" press={back} id="load-leave" style={{ width: 116 }} />
    </View>
  );
}
export function Message({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <View style={[s.cover, s.center, { backgroundColor: c.shade, padding: 12 }]}>
      <View style={[s.card, { maxWidth: 440, maxHeight: '100%', width: '100%' }]}>
        <ScrollView contentContainerStyle={s.body}>
          <Text style={s.heading}>{title}</Text>
          <Text selectable style={s.note}>
            {note}
          </Text>
          {children}
        </ScrollView>
      </View>
    </View>
  );
}

export const s = StyleSheet.create({
  cover: StyleSheet.absoluteFill,
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  label: {
    fontSize: 14,
    lineHeight: 19,
    height: 20,
    color: c.paper,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  small: { fontSize: 12, lineHeight: 16, height: 17 },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '900', color: c.paper },
  note: { fontSize: 14, lineHeight: 21, color: c.dim },
  gold: { color: c.gold },
  box: {
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.glass,
    borderRadius: 14,
    overflow: 'hidden',
  },
  card: {
    backgroundColor: c.panel,
    borderColor: c.border,
    borderWidth: 1,
    borderRadius: 19,
    overflow: 'hidden',
  },
  body: { gap: 10, padding: 14 },
  key: {
    minWidth: 44,
    minHeight: 46,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.light,
  },
  track: { height: 5, borderRadius: 3, overflow: 'hidden', backgroundColor: c.border },
  bar: { height: 5, borderRadius: 3, backgroundColor: c.gold },
});
