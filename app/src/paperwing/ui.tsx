import React, { type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  Text,
  View,
  StyleSheet,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import { wingColors as p } from '../theme';
import type { Director, Snapshot } from './director';
import type { Sky } from './flight';

export type Props = {
  g: Director;
  s: Snapshot;
  w: number;
  h: number;
  leave: () => void;
  reload: () => void;
  full: boolean;
  fullscreen: () => void;
};
export const classic = Platform.select({
  web: '"Noto Serif CJK SC", "Songti SC", "SimSun", Georgia, serif',
  android: 'serif',
  default: 'Georgia',
});
export const u = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  center: { justifyContent: 'center', alignItems: 'center' },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  group: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 7,
  },
  down: { opacity: 0.74, transform: [{ translateY: 1 }] },
  card: {
    backgroundColor: p.paper,
    borderRadius: 17,
    overflow: 'hidden',
    borderColor: p.shade,
    borderWidth: 1,
  },
  dark: { backgroundColor: p.glass, borderWidth: 1, borderColor: p.line, borderRadius: 14 },
  glass: { backgroundColor: p.soft, borderWidth: 1, borderColor: p.line, borderRadius: 13 },
  btn: {
    minHeight: 44,
    minWidth: 44,
    borderRadius: 12,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 9,
  },
  title: { fontFamily: classic, fontWeight: '900', letterSpacing: 1.1 },
  label: { fontWeight: '700', includeFontPadding: false, fontVariant: ['tabular-nums'] },
  body: { fontSize: 14, lineHeight: 23, color: p.navy },
  info: {
    backgroundColor: p.light,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: p.lineDark,
    padding: 11,
    gap: 5,
  },
});
export type Icon = React.ComponentProps<typeof Ionicons>['name'];
export const skyNames: Record<Sky, string> = { day: '晴昼', sunset: '金霞', night: '夜航' };
export const skyGlyphs: Record<Sky, Icon> = { day: 'sunny', sunset: 'partly-sunny', night: 'moon' };
export const hues = [p.seal, p.blue, p.jade];
export const names = ['朱鹭', '蓝鲸', '青竹'];
export const fmt = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return String(Math.floor(s / 60)).padStart(2, '0') + ' : ' + String(s % 60).padStart(2, '0');
};
export const id = (key: string) => 'paperwing-' + key;

export function Line({
  children,
  style,
  size = 14,
  color = p.ink,
  name,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  color?: string;
  size?: number;
  name?: string;
}) {
  return (
    <Text
      testID={name ? id(name) : undefined}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.8}
      maxFontSizeMultiplier={1.1}
      style={[u.label, { color, fontSize: size }, style]}
    >
      {children}
    </Text>
  );
}
const themes = {
  ink: [p.navy, p.white, p.navy],
  paper: [p.light, p.navy, p.lineDark],
  seal: [p.seal, p.white, p.red],
  glass: [p.glass, p.white, p.line],
  amber: [p.amber, p.ink, p.brass],
  jade: [p.jade, p.white, p.jade],
} as const;
type ActionProps = {
  name: string;
  icon?: Icon;
  title?: string;
  aria?: string;
  tone?: keyof typeof themes;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  onPress: () => void;
  size?: number;
  children?: ReactNode;
  selected?: boolean;
};
export function Action({
  name,
  icon,
  title,
  aria,
  tone = 'ink',
  style,
  disabled,
  onPress,
  size = 15,
  children,
  selected,
}: ActionProps) {
  const [backgroundColor, color, borderColor] = themes[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={aria ?? title}
      accessibilityState={{ disabled: !!disabled, selected }}
      testID={id(name)}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        u.btn,
        { backgroundColor, borderColor, paddingHorizontal: title ? 10 : 5 },
        style,
        disabled && { opacity: 0.53 },
        pressed && u.down,
      ]}
    >
      {icon && <Ionicons size={title ? size + 3 : 21} name={icon} color={color} />}
      {title && (
        <Line style={{ flexShrink: 1, fontWeight: '800' }} size={size} color={color}>
          {title}
        </Line>
      )}
      {children}
    </Pressable>
  );
}
export function PostEdge() {
  return (
    <View style={{ height: 6, overflow: 'hidden' }} pointerEvents="none">
      <Svg width="100%" height="6" viewBox="0 0 360 6" preserveAspectRatio="none">
        {Array.from({ length: 25 }, (_, i) => (
          <Path key={i} d={'M' + (i * 15 - 5) + ' 6l6 -6h8l-6 6Z'} fill={i % 2 ? p.blue : p.seal} />
        ))}
      </Svg>
    </View>
  );
}
export function Rating({ stars, size = 14 }: { stars: number; size?: number }) {
  return (
    <View style={u.row} accessibilityLabel={stars + ' 星'}>
      {[1, 2, 3].map((i) => (
        <Ionicons
          key={i}
          name={i <= stars ? 'star' : 'star-outline'}
          size={size}
          color={i <= stars ? p.amber : p.muted}
        />
      ))}
    </View>
  );
}
