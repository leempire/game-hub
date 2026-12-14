import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Path, Rect, Stop, Circle } from 'react-native-svg';
import { ridgeColors as c } from '../theme';
import type { Expedition, Snapshot } from './expedition';

export interface Layout {
  game: Expedition;
  state: Snapshot;
  width: number;
  height: number;
  exit: () => void;
  reload: () => void;
  toArea?: (area: string) => void;
  toRoom?: (code: string) => void;
  full: boolean;
  fullscreen: () => void;
}
export type Glyph = React.ComponentProps<typeof Ionicons>['name'];

export function Key({
  label,
  icon,
  press,
  main = false,
  disabled = false,
  small = false,
  testID,
  style,
  iconOnly = false,
}: {
  label: string;
  icon?: Glyph;
  press: () => void;
  main?: boolean;
  disabled?: boolean;
  small?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  iconOnly?: boolean;
}) {
  const color = main ? c.ink : c.frost;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={press}
      testID={testID}
      disabled={disabled}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        s.key,
        main && s.hot,
        iconOnly && s.round,
        style,
        { opacity: disabled ? 0.49 : pressed ? 0.72 : 1 },
      ]}
    >
      {icon && <Ionicons name={icon} size={iconOnly ? 21 : small ? 16 : 19} color={color} />}
      {!iconOnly && (
        <Text
          style={[s.keyText, { color, fontSize: small ? 13 : 15 }]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.12}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function Badge({ size = 56, color = c.gold }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size * 0.6} viewBox="0 0 90 54">
      <Circle cx={65} cy={14} r={8} fill={color} />
      <Path
        d="M3 45L21 24L29 32L45 8L71 45M24 45L45 8L53 35L62 28L85 45M4 49H85"
        stroke={color}
        strokeWidth={2.5}
        strokeLinejoin="round"
        fill="none"
      />
      <Path d="M41 16L45 8L53 35L46 26L42 30L37 23Z" fill={color} />
    </Svg>
  );
}

export function Gradient({ vertical = false, id = 'ridgeVeil' }: { vertical?: boolean; id?: string }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient
            id={id}
            x1="0%"
            y1={vertical ? '100%' : '0%'}
            x2={vertical ? '0%' : '100%'}
            y2="0%"
          >
            <Stop offset="0" stopColor={c.deep} stopOpacity=".97" />
            <Stop offset={vertical ? 0.25 : 0.22} stopColor={c.deep} stopOpacity=".76" />
            <Stop offset={vertical ? 0.6 : 0.54} stopColor={c.deep} stopOpacity=".12" />
            <Stop offset="1" stopColor={c.deep} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect width="100" height="100" fill={'url(#' + id + ')'} />
      </Svg>
    </View>
  );
}

export function Loading({ percent = 0 }: { percent?: number }) {
  return (
    <View testID="ridge-loading" style={[s.fill, s.center, { gap: 17, backgroundColor: c.deep }]}>
      <Badge size={74} />
      <Text style={[s.heading, { letterSpacing: 5 }]}>雾岭行记</Text>
      <View
        style={{ height: 3, width: 194, backgroundColor: c.faint, borderRadius: 2, overflow: 'hidden' }}
      >
        <View
          style={{
            width: (Math.max(3, percent) + '%') as `${number}%`,
            height: 3,
            backgroundColor: c.gold,
          }}
        />
      </View>
      <Text numberOfLines={1} style={[s.note, s.digits]}>
        {percent === 0
          ? '正在读取行程'
          : (percent < 33 ? '准备林木与水面' : percent < 81 ? '绘制湖区地形' : '整理野外背包') +
            '   ' +
            percent +
            '%'}
      </Text>
    </View>
  );
}

export const s = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  text: { fontSize: 15, lineHeight: 23, color: c.frost },
  note: { fontSize: 13, lineHeight: 20, color: c.pale },
  strong: { fontSize: 16, lineHeight: 22, color: c.frost, fontWeight: '700' },
  digits: { fontVariant: ['tabular-nums'] },
  heading: { fontSize: 22, lineHeight: 31, fontWeight: '800', color: c.frost, letterSpacing: 1 },
  key: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 46,
    paddingHorizontal: 15,
    borderRadius: 13,
    backgroundColor: c.glass,
    borderColor: c.rim,
    borderWidth: 1,
  },
  hot: { backgroundColor: c.gold, borderColor: c.gold },
  round: { width: 46, height: 46, paddingHorizontal: 0, borderRadius: 24 },
  keyText: { fontWeight: '700', flexShrink: 1 },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: c.veil,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },
  surface: {
    backgroundColor: c.surface,
    borderColor: c.rim,
    borderWidth: 1,
    borderRadius: 22,
    overflow: 'hidden',
    maxHeight: '100%',
    width: '100%',
  },
  section: { color: c.gold, fontSize: 13, lineHeight: 18, fontWeight: '700', letterSpacing: 1 },
  card: { backgroundColor: c.card, borderRadius: 14, padding: 15, gap: 8 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 7,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.faint,
  },
  textShadow: {
    textShadowColor: c.shadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
});
