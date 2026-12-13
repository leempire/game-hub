import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Rect, Stop, Path } from 'react-native-svg';
import { WildIcon } from '../icons';
import { wildColors as c } from '../theme';
import type { Hunt, Snapshot } from './hunt';
import { rank } from './sim';

export type Glyph = React.ComponentProps<typeof Ionicons>['name'];
export type Animal = 'wolf' | 'eagle' | 'otter' | 'leopard' | 'orca' | 'falcon';
export type ChangeAnimal = (animal: Animal) => void;
export interface Layout {
  change: ChangeAnimal;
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

export const animalName = {
  wolf: '灰狼',
  eagle: '金雕',
  otter: '水獭',
  leopard: '雪豹',
  orca: '虎鲸',
  falcon: '游隼',
};
export function SwitchAnimal({
  animal,
  change,
  disabled,
  small = false,
}: {
  animal: Animal;
  change: ChangeAnimal;
  disabled?: boolean;
  small?: boolean;
}) {
  return (
    <View style={[s.row, { justifyContent: 'center', gap: small ? 4 : 8 }]}>
      {(['wolf', 'eagle', 'otter', 'leopard', 'orca', 'falcon'] as const)
        .filter((k) => k !== animal)
        .map((k) => (
          <Pressable
            key={k}
            accessibilityRole="button"
            testID={'wild-' + k}
            disabled={disabled}
            accessibilityState={{ disabled: !!disabled }}
            accessibilityLabel={'切换' + animalName[k]}
            onPress={() => change(k)}
            style={({ pressed }) => [
              s.key,
              {
                backgroundColor: c.glass,
                paddingHorizontal: small ? 3 : 10,
                minWidth: 44,
                gap: small ? 4 : 7,
                opacity: disabled ? 0.5 : pressed ? 0.72 : 1,
              },
            ]}
          >
            {small ? null : k === 'falcon' ? (
              <Svg width={23} height={23} viewBox="0 0 32 28">
                <Path
                  d="M0 0L13 9L16 6L18 7L19 10L32 0L27 11L19 17L20 25L16 24L12 25L13 17L4 11Z"
                  fill={c.river}
                />
              </Svg>
            ) : k === 'eagle' ? (
              <Svg width={small ? 21 : 26} height={23} viewBox="0 0 32 24">
                <Path
                  d="M1 2Q9 4 14 10L16 8L19 8L21 10L18 10Q23 6 31 2L28 7L25 8L28 8L24 12L20 13L17 16L19 21L16 22L13 21L15 16L11 13L7 12L4 8L8 9L4 7Z"
                  fill={c.honey}
                />
              </Svg>
            ) : (
              <Ionicons
                name={k === 'leopard' ? 'snow-outline' : k === 'wolf' ? 'paw' : 'water-outline'}
                size={19}
                color={c.honey}
              />
            )}
            <Text numberOfLines={1} maxFontSizeMultiplier={1.04} style={[s.label, { color: c.honey }]}>
              {(small ? '' : '切换') + animalName[k]}
            </Text>
          </Pressable>
        ))}
    </View>
  );
}

export function Loading({
  percent = 0,
  sky = false,
  falcon = false,
  water = false,
  ocean = false,
  snow = false,
}: {
  percent?: number;
  sky?: boolean;
  falcon?: boolean;
  water?: boolean;
  ocean?: boolean;
  snow?: boolean;
}) {
  return (
    <View testID="wild-loading" style={[s.fill, s.center, { gap: 16, backgroundColor: c.deep }]}>
      <WildIcon size={76} />
      <Text style={[s.heading, { letterSpacing: 4 }]}>野境追踪</Text>
      <View style={{ width: 188 }}>
        <Meter value={Math.max(3, percent) / 100} color={c.honey} height={3} />
      </View>
      <Text numberOfLines={1} style={[s.desc, s.num]}>
        {falcon
          ? percent < 40
            ? '前往追风列岛'
            : percent < 85
              ? '铺展海崖'
              : '寻找鸟群'
          : ocean
            ? percent < 30
              ? '前往北岬鲸湾'
              : percent < 80
                ? '潜入冰蚀谷'
                : '寻找鲸群'
            : snow
              ? percent < 29
                ? '登上云脊雪岭'
                : percent < 80
                  ? '穿过冰川'
                  : '寻找岩台'
              : water
                ? percent < 29
                  ? '游向碧流湖'
                  : percent < 80
                    ? '寻找湖底水草'
                    : '跟上鱼群'
                : sky
                  ? percent < 29
                    ? '飞往台地'
                    : percent < 80
                      ? '铺展峡江'
                      : '寻找风向'
                  : percent < 29
                    ? '走进河谷'
                    : percent < 80
                      ? '铺展山林'
                      : '寻找足迹'}
        　{percent}%
      </Text>
    </View>
  );
}

export function Trailhead({ game, state, width, height, exit, full, fullscreen, change }: Layout) {
  const tall = width < height,
    compact = height < 328;
  const p = state.wolf,
    existing = !!state.revision;
  const sky = !!p.air,
    water = !!p.water;
  const begin = existing
    ? '继续追踪'
    : p.pod
      ? '游向北岬'
      : p.cat
        ? '走入雪岭'
        : water
          ? '游入碧流湖'
          : sky
            ? '展翅出巢'
            : '踏入野境';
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
            {p.pod
              ? '北岬鲸湾　/　虎鲸'
              : p.cat
                ? '云脊雪岭　/　雪豹'
                : water
                  ? '碧流湖　/　水獭'
                  : sky
                    ? p.sail
                      ? '追风列岛　/　游隼'
                      : '风蚀台地　/　金雕'
                    : '秋日河谷　/　灰狼'}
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
              : p.pod
                ? '听见回声，和同伴在峡湾围猎'
                : p.cat
                  ? '循着岩台的爪印，找回走失的幼崽'
                  : water
                    ? '潜进碧色的深水，寻找同伴的记号'
                    : sky
                      ? p.sail
                        ? '逐风俯冲，追上飞越海崖的鸟群'
                        : '乘热风越过峡江，寻找失散的幼雕'
                      : '沿气味追猎，循足迹与族群重聚'}
          </Text>
        )}
        {!tall && (
          <Key
            id="start"
            label={begin}
            main
            icon={water ? 'water-outline' : sky ? 'paper-plane' : 'paw'}
            press={() => game.start()}
            style={{ minWidth: 173, marginTop: compact ? 6 : 16, minHeight: 51 }}
          />
        )}
      </View>
      {tall && (
        <Key
          id="start"
          label={begin}
          main
          icon={water ? 'water-outline' : sky ? 'paper-plane' : 'paw'}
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
      <View
        style={[
          s.row,
          { position: 'absolute', top: 9, right: width < 374 ? 6 : 12, gap: width < 374 ? 4 : 8 },
        ]}
      >
        <SwitchAnimal
          animal={
            p.sail ? 'falcon' : p.pod ? 'orca' : p.cat ? 'leopard' : water ? 'otter' : sky ? 'eagle' : 'wolf'
          }
          small={width < 881}
          change={change}
        />
        {Platform.OS === 'web' &&
          (width < 424 ? (
            <Pressable
              testID="wild-fullscreen"
              accessibilityRole="button"
              accessibilityLabel={full ? '退出全屏' : '全屏'}
              onPress={fullscreen}
              style={[
                s.center,
                s.box,
                { height: 46, width: 46 },
                width < 360 && { position: 'absolute', right: 0, top: 52 },
              ]}
            >
              <Ionicons name={full ? 'contract-outline' : 'expand-outline'} size={22} color={c.bone} />
            </Pressable>
          ) : (
            <Key
              id="fullscreen"
              icon={full ? 'contract-outline' : 'expand-outline'}
              label={full ? '退出全屏' : '全屏'}
              press={fullscreen}
              style={{ backgroundColor: c.glass, paddingHorizontal: 11 }}
            />
          ))}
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
