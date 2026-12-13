import React, { memo } from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { ImageSourcePropType, StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { isleColors as c } from './theme';

const art: Record<string, { source: ImageSourcePropType; x: number; y: number; span: number }> = {};
function atlas(source: ImageSourcePropType, keys: string[], crops?: number[][]) {
  keys.forEach((key, i) => {
    const [x, y, span] = crops?.[i] ?? [209 + (i % 3) * 418, 209 + Math.floor(i / 3) * 418, 418];
    art[key] = { source, x, y, span };
  });
}
atlas(require('../assets/isle_pack/hill.webp'), [
  'fox',
  'turtle',
  'hare',
  'finch',
  'otter',
  'ram',
  'raccoon',
  'ferret',
  'tapir',
]);
atlas(require('../assets/isle_pack/sky.webp'), [
  'bear',
  'deer',
  'owl',
  'ray',
  'lion',
  'leopard',
  'whale',
  'moth',
  'kirin',
]);
atlas(require('../assets/isle_pack/supply.webp'), [
  'maple',
  'pudding',
  'berries',
  'shell',
  'feather',
  'seed',
  'sun',
  'cloud',
  'moon',
]);
// 两张新图集留白较宽，用各伙伴的中心及边长将绘制范围统一。
atlas(
  require('../assets/isle_pack/grove.webp'),
  ['frog', 'squirrel', 'pup', 'panda', 'penguin', 'bat', 'crab', 'bee', 'alpaca'],
  [
    [229, 234, 254],
    [625, 230, 251],
    [1014, 232, 249],
    [236, 624, 256],
    [624, 621, 260],
    [1017, 611, 272],
    [232, 1016, 258],
    [626, 1006, 231],
    [1016, 1005, 251],
  ],
);
atlas(
  require('../assets/isle_pack/tide.webp'),
  ['chameleon', 'heron', 'jelly', 'octopus', 'dragon', 'seal', 'dew', 'nectar', 'ember'],
  [
    [229, 228, 300],
    [632, 232, 315],
    [1015, 227, 275],
    [224, 628, 300],
    [625, 610, 308],
    [1016, 627, 292],
    [227, 1003, 249],
    [614, 1007, 264],
    [1003, 999, 269],
  ],
);
const ground = require('../assets/isle_pack/isles.webp');
const vertical = require('../assets/isle_pack/vertical.webp');
const scenery = require('../assets/isle_pack/horizon.webp');

export const Sky = memo(function Sky() {
  const { width, height } = useWindowDimensions();
  const portrait = width < height;
  return (
    <Image
      source={portrait ? vertical : scenery}
      resizeMode={portrait ? 'stretch' : 'cover'}
      accessible={false}
      fadeDuration={0}
      style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', backgroundColor: c.sky }]}
    />
  );
});

export const Sprite = memo(function Sprite({
  id,
  size,
  flip = false,
}: {
  id: string;
  size: number;
  flip?: boolean;
}) {
  const part = art[id];
  if (!part) return <Ionicons name="paw" color={c.muted} size={size} />;
  // 每张图集 3 × 3 格。裁口向内缩约一个显示像素，避免安卓小数像素相邻格渗色。
  const scale = (size + 1) / part.span;
  return (
    <View
      pointerEvents="none"
      style={{ width: size, height: size, overflow: 'hidden', transform: flip ? [{ scaleX: -1 }] : undefined }}
    >
      <Image
        source={part.source}
        accessible={false}
        fadeDuration={0}
        resizeMode="stretch"
        style={{
          position: 'absolute',
          width: 1254 * scale,
          height: 1254 * scale,
          left: size / 2 - part.x * scale,
          top: size / 2 - part.y * scale,
        }}
      />
    </View>
  );
});

export function badgeTone(theme?: string) {
  switch (theme) {
    case 'sun':
      return c.gold;
    case 'leaf':
      return c.lime;
    case 'tide':
      return c.mint;
    case 'rose':
      return c.rose;
    case 'violet':
      return c.lilac;
    default:
      return c.fog;
  }
}

export function Gold({ value, small = false }: { value: number; small?: boolean }) {
  const size = small ? 14 : 21;
  return (
    <View style={s.gold}>
      <Svg width={size} height={size} viewBox="0 0 22 22">
        <Circle cx="11" cy="11" r="10" fill={c.gold} stroke={c.brass} strokeWidth="1.7" />
        <Circle cx="11" cy="11" r="7" fill={c.amber} stroke={c.pearl} strokeWidth="1.2" />
        <Path d="M11 5L15 11L11 17L7 11Z" fill={c.pearl} />
      </Svg>
      <Text maxFontSizeMultiplier={1.3} style={[s.coins, { fontSize: small ? 13 : 19 }]}>
        {value}
      </Text>
    </View>
  );
}

export const Island = memo(function Island({ flagged, fog }: { flagged?: boolean; fog?: boolean }) {
  // 三块岛面在同一图集中，纵向裁口按原图像素定位。
  const y = fog ? 849 : flagged ? 485 : 132;
  return (
    <View style={s.ground} pointerEvents="none">
      <Image
        source={ground}
        accessible={false}
        fadeDuration={0}
        resizeMode="stretch"
        style={{
          position: 'absolute',
          width: '100%',
          top: `${(-100 * y) / 288}%`,
          height: `${(1254 * 100) / 288}%`,
        }}
      />
    </View>
  );
});

export const Mist = memo(function Mist({ size }: { size: number }) {
  return (
    <Svg width={size} height={size * 0.74} viewBox="0 0 120 88">
      <Path
        d="M19 74C-4 72 -3 42 16 40Q17 22 36 26C47 -2 83 6 85 27Q108 23 105 45C127 48 121 73 105 74Z"
        fill={c.fog}
        stroke={c.light}
        strokeWidth="4"
      />
      <Path
        d="M10 59Q5 42 24 42Q28 26 41 32C47 8 81 13 80 32Q101 25 102 48Q115 49 113 56Q105 51 92 54Q83 32 62 43Q45 30 34 49Q20 45 10 59"
        fill={c.cloud}
      />
      <Path d="M49 49V43C49 27 71 27 71 43V49" fill="none" stroke={c.slate} strokeWidth="5" />
      <Path d="M43 46H77V66H43Z" fill={c.slate} />
      <Circle cx="60" cy="55" r="3.5" fill={c.cloud} />
      <Path d="M60 55V62" stroke={c.cloud} strokeWidth="3" />
      <Path
        d="M6 77H32M85 81H109M95 9L97 15L103 17L97 19L95 25L93 19L87 17L93 15Z"
        stroke={c.light}
        fill={c.light}
        strokeWidth="2.5"
      />
    </Svg>
  );
});

export function Stars({ count }: { count: number }) {
  return (
    <View style={s.stars}>
      {Array.from({ length: count }, (_, i) => (
        <Svg key={i} width="13" height="13" viewBox="0 0 16 16">
          <Polygon
            points="8,1 10,5.5 15,6 11.5,10 12.5,15 8,12.3 3.5,15 4.5,10 1,6 6,5.5"
            fill={c.gold}
            stroke={c.bark}
            strokeWidth="1.3"
          />
        </Svg>
      ))}
    </View>
  );
}

export function StatStrip({ attack, health, small = false }: { attack: number; health: number; small?: boolean }) {
  const size = small ? 11 : 13;
  const large = small && Math.max(attack, health) >= 10;
  return (
    <View style={s.strip}>
      <View style={[s.stat, { backgroundColor: c.brass }]}>
        <Svg width={large ? 7 : size} height={size} viewBox="0 0 14 14">
          <Path d="M9 0L1 8H6L5 14L13 5H8Z" fill={c.light} />
        </Svg>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={[s.statText, { fontSize: size }]}>
          {attack}
        </Text>
      </View>
      <View style={[s.stat, { backgroundColor: c.red }]}>
        <Ionicons name="heart" color={c.light} size={large ? 7 : size} />
        <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={[s.statText, { fontSize: size }]}>
          {health}
        </Text>
      </View>
    </View>
  );
}

type Tone = 'navy' | 'paper' | 'green' | 'danger' | 'gold' | 'quiet';
type Props = {
  label: string;
  id: string;
  press: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  disabled?: boolean;
  tone?: Tone;
  style?: StyleProp<ViewStyle>;
  hint?: string;
  mini?: boolean;
  iconOnly?: boolean;
};
export function IsleButton({
  label,
  id,
  press,
  icon,
  disabled,
  tone = 'paper',
  style,
  hint,
  mini,
  iconOnly,
}: Props) {
  const [bg, rim, ink] = {
    navy: [c.navy, c.deep, c.light],
    paper: [c.paper, c.sand, c.ink],
    green: [c.sea, c.seaEdge, c.light],
    danger: [c.red, c.bark, c.light],
    gold: [c.gold, c.brass, c.bark],
    quiet: [c.clear, c.clear, c.ink],
  }[tone];
  return (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={label}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => [
        s.button,
        {
          backgroundColor: disabled ? c.fog : bg,
          borderColor: disabled ? c.wind : rim,
          paddingHorizontal: mini || iconOnly ? 3 : 10,
          opacity: pressed ? 0.76 : 1,
          borderBottomWidth: pressed ? 1 : 3,
        },
        style,
      ]}
    >
      {icon && <Ionicons name={icon} size={iconOnly ? 20 : 16} color={disabled ? c.slate : ink} />}
      {!iconOnly && (
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.24}
          style={[s.action, { fontSize: mini ? 13 : 15, color: disabled ? c.slate : ink }]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  gold: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  coins: { fontWeight: '900', color: c.bark, fontVariant: ['tabular-nums'] },
  ground: { overflow: 'hidden', position: 'absolute', bottom: 0, left: 0, width: '100%', height: '37%' },
  stars: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  strip: {
    flexDirection: 'row',
    alignSelf: 'center',
    borderRadius: 9,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: c.cloud,
  },
  stat: {
    minWidth: 22,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 1,
    flexDirection: 'row',
    paddingHorizontal: 2,
    paddingVertical: 1,
  },
  statText: { fontWeight: '800', color: c.light, fontVariant: ['tabular-nums'] },
  button: {
    minHeight: 44,
    minWidth: 44,
    borderWidth: 1.5,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  action: { fontWeight: '800', flexShrink: 1 },
});
