import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Rect, Stop, Path } from 'react-native-svg';
import { WildIcon } from '../icons';
import { wildColors as c } from '../theme';
import type { Hunt, Snapshot } from './hunt';
import { rank } from './sim';

export type Glyph = React.ComponentProps<typeof Ionicons>['name'];
export interface Layout {
  game: Hunt;
  state: Snapshot;
  width: number;
  height: number;
  exit: () => void;
  reload: () => void;
  full: boolean;
  fullscreen: () => void;
}
export const s = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  num: { fontVariant: ['tabular-nums'], fontWeight: '700' },
  label: { fontSize: 14, color: c.bone, fontWeight: '700' },
  desc: { fontSize: 13, lineHeight: 20, color: c.mist },
  heading: { fontSize: 21, fontWeight: '800', color: c.bone },
  shadow: { textShadowColor: c.shadow, textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  box: { borderWidth: 1, borderColor: c.line, backgroundColor: c.glass, borderRadius: 13 },
  key: {
    paddingHorizontal: 16,
    minHeight: 46,
    backgroundColor: c.faint,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 13,
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  main: { backgroundColor: c.honey, borderColor: c.honey },
  surface: { backgroundColor: c.panel, padding: 13, borderRadius: 14, gap: 7 },
  note: { fontSize: 12, lineHeight: 18, color: c.stone },
});

export function Key({
  id,
  press,
  label,
  icon,
  main = false,
  disabled = false,
  style,
}: {
  id?: string;
  press: () => void;
  label: string;
  main?: boolean;
  icon?: Glyph;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      testID={id ? 'wild-' + id : undefined}
      disabled={disabled}
      accessibilityState={{ disabled }}
      accessibilityLabel={label}
      onPress={press}
      style={({ pressed }) => [
        s.key,
        main && s.main,
        style,
        { opacity: disabled ? 0.49 : pressed ? 0.72 : 1 },
      ]}
    >
      {icon && <Ionicons size={18} name={icon} color={main ? c.ink : c.bone} />}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.15}
        style={[s.label, s.num, { maxWidth: '100%', flexShrink: 1, color: main ? c.ink : c.bone }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function Meter({ value, color, height = 5 }: { value: number; color: string; height?: number }) {
  return (
    <View style={{ height, borderRadius: height / 2, overflow: 'hidden', backgroundColor: c.faint }}>
      <View
        style={{
          height,
          width: (Math.max(0, Math.min(value, 1)) * 100 + '%') as `${number}%`,
          backgroundColor: color,
          borderRadius: height / 2,
        }}
      />
    </View>
  );
}

export function Loading({ percent = 0 }: { percent?: number }) {
  return (
    <View testID="wild-loading" style={[s.fill, s.center, { gap: 16, backgroundColor: c.deep }]}>
      <WildIcon size={76} />
      <Text style={[s.heading, { letterSpacing: 4 }]}>野境追踪</Text>
      <View style={{ width: 188 }}>
        <Meter value={Math.max(3, percent) / 100} color={c.honey} height={3} />
      </View>
      <Text numberOfLines={1} style={[s.desc, s.num]}>
        {percent < 29 ? '走进河谷' : percent < 80 ? '铺展山林' : '寻找足迹'}　{percent}%
      </Text>
    </View>
  );
}

export function Trailhead({ game, state, width, height, exit, full, fullscreen }: Layout) {
  const tall = width < height,
    compact = height < 328;
  const p = state.wolf,
    existing = !!state.revision;
  const size = tall ? 40 : compact ? 34 : Math.min(55, Math.round(width * 0.061));
  const pad = tall ? 24 : Math.max(26, Math.min(91, width * 0.066));
  return (
    <View style={s.fill}>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        pointerEvents="none"
        style={s.fill}
      >
        <Defs>
          <LinearGradient
            id="wild-vignette"
            x1="0%"
            y1="0%"
            x2={tall ? '0%' : '100%'}
            y2={tall ? '100%' : '0%'}
          >
            <Stop offset="0" stopColor={c.black} stopOpacity={0.94} />
            <Stop offset={tall ? 0.31 : 0.42} stopColor={c.black} stopOpacity={0.46} />
            <Stop offset={tall ? 0.55 : 0.78} stopColor={c.black} stopOpacity={0} />
            <Stop offset="1" stopColor={c.black} stopOpacity={tall ? 0.84 : 0.14} />
          </LinearGradient>
        </Defs>
        <Rect width={100} height={100} fill="url(#wild-vignette)" />
      </Svg>
      <View
        style={{
          position: 'absolute',
          left: pad,
          ...(tall ? { top: height * 0.14 } : { top: 0, bottom: 0 }),
          justifyContent: 'center',
          alignItems: 'flex-start',
          gap: compact ? 7 : 13,
        }}
      >
        <View style={s.row}>
          <Svg width={26} height={22} viewBox="0 0 28 22">
            <Path d="M0 19 9 4 12 9 6 19H0ZM10 19 17 6 25 19H10Z" fill={c.honey} />
          </Svg>
          <Text style={[s.label, s.shadow, { letterSpacing: 3, fontSize: 12, color: c.honey }]}>
            秋日河谷　/　灰狼
          </Text>
        </View>
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.03}
          style={[s.shadow, { color: c.bone, fontWeight: '900', fontSize: size, letterSpacing: 3 }]}
        >
          野境追踪
        </Text>
        {!compact && (
          <Text style={[s.label, s.shadow, { color: c.bone, letterSpacing: 1 }]}>
            {existing
              ? '等级 ' + rank(game.v, p) + '　·　巢穴 ' + p.found.length + ' / ' + game.v.data.places.length
              : '沿气味追猎，循足迹与族群重聚'}
          </Text>
        )}
        {!tall && (
          <Key
            id="start"
            label={existing ? '继续追踪' : '踏入野境'}
            main
            icon="paw"
            press={() => game.start()}
            style={{ minWidth: 173, marginTop: compact ? 6 : 16, minHeight: 51 }}
          />
        )}
      </View>
      {tall && (
        <Key
          id="start"
          label={existing ? '继续追踪' : '踏入野境'}
          main
          icon="paw"
          press={() => game.start()}
          style={{ position: 'absolute', bottom: 81, left: pad, right: pad, minHeight: 51 }}
        />
      )}
      <View style={[s.row, { position: 'absolute', left: pad, bottom: compact ? 6 : 14 }]}>
        <Key
          id="return"
          icon="chevron-back"
          label="游戏库"
          press={exit}
          style={{ borderColor: c.clear, backgroundColor: c.fog, paddingHorizontal: 11 }}
        />
        <Key
          id="guide"
          icon="book-outline"
          label="玩法"
          press={() => game.open('controls')}
          style={{ borderColor: c.clear, backgroundColor: c.fog, paddingHorizontal: 11 }}
        />
      </View>
      <View style={[s.row, { position: 'absolute', top: 9, right: 12 }]}>
        {Platform.OS === 'web' && (
          <Key
            id="fullscreen"
            icon={full ? 'contract-outline' : 'expand-outline'}
            label={full ? '退出全屏' : '全屏'}
            press={fullscreen}
            style={{ backgroundColor: c.glass, paddingHorizontal: 11 }}
          />
        )}
        <Pressable
          testID="wild-config"
          accessibilityRole="button"
          accessibilityLabel="画质与声音"
          onPress={() => game.open('settings')}
          style={[s.center, s.box, { height: 46, width: 46 }]}
        >
          <Ionicons name="settings-outline" size={22} color={c.bone} />
        </Pressable>
      </View>
    </View>
  );
}
