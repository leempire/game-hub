import React, { memo, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ImageStyle, StyleProp } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, G, Path } from 'react-native-svg';
import type { Offer, Progress, Supply, Unit } from './revolution';
import { art } from './revolutionArt';
import { fontSize, radius, revolutionColors as c, spacing } from './theme';

export function Illustration({ name, size, style }: { name: string; size: number; style?: StyleProp<ImageStyle> }) {
  return <Image source={art[name]} style={[{ width: size, height: size }, style]} resizeMode="contain"
    fadeDuration={0} accessible={false} />;
}

const Orbit = memo(function Orbit({ size }: { size: number }) {
  const [angle] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(angle, { toValue: 1, easing: Easing.linear,
      duration: 28000, useNativeDriver: true, isInteraction: false }));
    let live = true;
    const update = (reduce: boolean) => {
      if (!live) return;
      if (reduce) loop.stop();
      else { loop.reset(); loop.start(); }
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(update);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    return () => { live = false; loop.stop(); listener.remove(); };
  }, [angle]);
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
    transform: [{ rotate: angle.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
  }]}>
    <Svg width={size} height={size} viewBox="0 0 128 128">
      <Circle cx={64} cy={64} r={49} stroke={c.line} strokeWidth={1} fill={c.halo} />
      <Circle cx={64} cy={64} r={60} stroke={c.blue} opacity={0.6} strokeWidth={3} strokeDasharray="1,7" fill="none" />
      {[0, 120, 240].map(deg => <G key={deg} rotation={deg} origin="64,64">
        <Path d="M 20 32 A 54 54 0 0 1 66 10" stroke={c.cyan} strokeWidth={2} fill="none" />
        <Circle cx={66} cy={10} r={3} fill={c.cyan} />
      </G>)}
    </Svg>
  </Animated.View>;
});

export function SystemTabs({ resources, panel, disabled, switchTo, small }: {
  resources: Supply[]; panel: string; disabled: boolean; switchTo: (id: string) => void; small: boolean;
}) {
  return <View style={s.tabs} accessibilityRole="tablist">
    {resources.map(r => <Pressable key={r.tab} testID={'evo-tab-'+r.tab} accessibilityRole="tab"
      accessibilityState={{ selected: panel === r.tab, disabled }}
      accessibilityLabel={r.label + (r.locked ? '，查看解锁条件' : '，' + r.name + r.value)}
      disabled={disabled} onPress={() => switchTo(r.tab)}
      style={({ pressed }) => [s.tab, panel === r.tab && s.activeTab, pressed && s.pressed]}>
      {!small && <Illustration name={r.art} size={34} />}
      <View style={s.line}>
        {r.locked && <Ionicons name="lock-closed" size={12} color={c.mist} />}
        <Text style={[s.tabName, panel === r.tab && s.cyan]}>{r.label}</Text>
      </View>
    </Pressable>)}
  </View>;
}

export function Overview({ data, wide }: { data: Progress; wide: boolean }) {
  const current = data.resources.find(t => t.tab === data.panel)!;
  const size = wide ? 154 : 100;
  const { goal } = data;
  return <View style={[s.overview, wide && s.wideOverview]}>
    <View style={[s.center, wide && s.vertical]}>
      <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}>
        <Orbit size={size} />
        <Illustration name={current.art} size={Math.round(size*0.78)} />
      </View>
      <View style={[s.totals, wide && s.vertical]}>
        <Text style={s.caption}>{current.name}{current.locked ? ' · 未解锁' : ''}</Text>
        <Text style={[s.value, wide && s.big]} adjustsFontSizeToFit numberOfLines={1}
          testID={'evo-balance-'+current.tab}>{current.value}</Text>
        {current.rate && <Text style={s.rate} testID="evo-rate">{current.rate}</Text>}
      </View>
    </View>
    <View style={s.goal}>
      <Text style={s.goalTitle} testID="evo-goal">{goal.title}</Text>
      <Text style={s.caption}>{goal.detail}</Text>
      <View style={s.bar} accessible accessibilityRole="progressbar" accessibilityLabel={goal.title}
        accessibilityValue={{ min: 0, max: 100, now: Math.floor(goal.ratio * 100) }}>
        <View style={[s.progress, { width: (goal.ratio * 100 + '%') as `${number}%` }]} />
      </View>
    </View>
  </View>;
}

export function Reserves({ data, wide }: { data: Progress; wide: boolean }) {
  return <View style={[s.reserves, wide && s.verticalList]}>
    {data.resources.filter(r => (!wide || r.tab !== data.panel) && !r.locked).map(r =>
      <View key={r.tab} style={[s.balance, wide && s.verticalBalance]}>
        {wide && <Illustration name={r.art} size={32} />}
        <Text style={s.small}>{r.name}</Text>
        <Text style={[s.stock, wide && s.balanceBig]}>{r.value}</Text>
      </View>)}
  </View>;
}

export function Batches({ data, batch, disabled, choose }: {
  data: Progress; batch: string; disabled: boolean; choose: (v: string) => void;
}) {
  return <View style={s.batch}>
    {data.batches.map(b => <Pressable key={b.id} testID={'evo-batch-'+b.id}
      accessibilityRole="button" accessibilityLabel={'批量购买 ' + b.label}
      accessibilityState={{ selected: b.id === batch, disabled }} disabled={disabled} onPress={() => choose(b.id)}
      style={({ pressed }) => [s.batchButton, batch === b.id && s.batchActive, pressed && s.pressed]}>
      <Text style={[s.batchText, batch === b.id && s.bold]}>{b.label}</Text>
    </Pressable>)}
  </View>;
}

type UnitProps = {
  unit: Unit; busy: boolean; posting: string;
  act: (offer: Offer, unit: Unit) => void; inspect: (unit: Unit) => void;
};
export function UnitCard({ unit, busy, posting, act, inspect }: UnitProps) {
  return <View style={s.card} testID={'evo-unit-' + unit.art}>
    <Pressable accessibilityRole="button" accessibilityLabel={'查看' + unit.title + '详情'}
      testID={'evo-info-'+unit.art} onPress={() => inspect(unit)}
      style={({ pressed }) => [s.unitHead, pressed && s.pressed]}>
      <View style={s.iconWell}><Illustration name={unit.art} size={58} /></View>
      <View style={s.unitHeading}>
        <View style={s.unitLine}>
          <Text style={s.name}>{unit.title}</Text>
          <Text style={s.quantity} testID={'evo-value-'+unit.art}>{unit.value}</Text>
        </View>
        <Text style={s.caption}>{unit.status}</Text>
      </View>
      <Ionicons name="information-circle-outline" size={20} color={c.mist} />
    </Pressable>
    {unit.offers.length > 0 && <View style={s.actions}>
      {unit.offers.map((offer, i) => {
        const enabled = offer.enabled && !busy;
        const costs = offer.costs.map(cost => cost.need + ' ' + cost.label).join('、');
        const primary = i === 0 && offer.enabled;
        return <Pressable testID={'evo-action-'+offer.key} accessibilityRole="button"
          key={offer.key} accessibilityState={{ disabled: !enabled }} disabled={!enabled}
          accessibilityLabel={unit.title + ' ' + offer.label + '，' + offer.effect + (costs ? '，消耗' + costs : '')}
          onPress={() => act(offer, unit)} style={({ pressed }) => [s.buy, !offer.enabled && s.unavailable,
            primary && s.primary, pressed && s.pressed]}>
          <Text style={[s.buyTitle, !offer.enabled && s.muted, primary && s.dark]}>
            {posting === offer.key ? '正在提交…' : offer.label}
          </Text>
          {offer.costs.map(cost => <Text key={cost.label} style={[s.cost, cost.short && s.short, primary && s.dark]}>
            {cost.need} {cost.label}
          </Text>)}
        </Pressable>;
      })}
    </View>}
  </View>;
}

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 4, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  tab: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.glass, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, paddingVertical: 5 },
  activeTab: { backgroundColor: c.active, borderColor: c.cyan, borderBottomWidth: 3 },
  line: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  tabName: { color: c.mist, fontWeight: '700', fontSize: fontSize.sm },
  cyan: { color: c.cyan },
  pressed: { opacity: 0.72, transform: [{ scale: 0.98 }] },
  overview: { backgroundColor: c.glass, borderWidth: 1, borderRadius: radius.lg, borderColor: c.line, padding: 13, gap: 8 },
  wideOverview: { padding: 22, gap: 22 },
  center: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  vertical: { flexDirection: 'column', alignItems: 'center' },
  totals: { flexShrink: 1, minWidth: 0, gap: 2 },
  caption: { color: c.mist, fontSize: fontSize.sm, lineHeight: 20 },
  value: { fontSize: fontSize.title, color: c.ink, fontWeight: '800', fontVariant: ['tabular-nums'] },
  big: { fontSize: 38 },
  rate: { color: c.cyan, fontWeight: '700', fontSize: fontSize.md },
  goal: { gap: 4, paddingTop: 10, borderTopWidth: 1, borderColor: c.rail },
  goalTitle: { fontSize: fontSize.md, fontWeight: '700', color: c.ink },
  bar: { height: 5, borderRadius: 4, marginTop: 5, backgroundColor: c.rail, overflow: 'hidden' },
  progress: { backgroundColor: c.cyan, height: 5, borderRadius: 4 },
  reserves: { flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 7,
    backgroundColor: c.shadeStrong, justifyContent: 'space-around', flexWrap: 'wrap', borderRadius: radius.md },
  balance: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  small: { color: c.mist, fontSize: fontSize.xs },
  stock: { color: c.ink, fontSize: fontSize.sm, fontWeight: '700', fontVariant: ['tabular-nums'] },
  verticalList: { alignItems: 'stretch', flexWrap: 'nowrap', flexDirection: 'column', gap: 8, padding: 14 },
  verticalBalance: { justifyContent: 'flex-start', gap: 8 },
  balanceBig: { flex: 1, textAlign: 'right', fontSize: fontSize.md },
  batch: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: radius.md, backgroundColor: c.shadeStrong },
  batchButton: { flex: 1, minHeight: 44, paddingVertical: 6, alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.sm, borderWidth: 1, borderColor: c.line },
  batchActive: { borderColor: c.cyan, backgroundColor: c.active },
  batchText: { color: c.mist, fontSize: fontSize.sm, fontWeight: '600' },
  bold: { color: c.cyan, fontWeight: '800' },
  card: { borderRadius: radius.lg, borderColor: c.line, backgroundColor: c.glass, borderWidth: 1, padding: 12, gap: 10 },
  unitHead: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  iconWell: { width: 58, height: 58, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
    borderColor: c.rail, borderWidth: 1, backgroundColor: c.night },
  unitHeading: { flex: 1, gap: 3 },
  unitLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 10, rowGap: 2 },
  name: { color: c.ink, fontWeight: '800', fontSize: fontSize.lg },
  quantity: { color: c.cyan, fontWeight: '700', fontSize: fontSize.md, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', alignItems: 'stretch', gap: 6, flexWrap: 'wrap' },
  buy: { flex: 1, minWidth: 78, gap: 2, minHeight: 52, paddingHorizontal: 4, paddingVertical: 8,
    borderWidth: 1, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.active, borderColor: c.edge },
  unavailable: { borderColor: c.rail, backgroundColor: c.deep },
  primary: { borderColor: c.cyan, backgroundColor: c.cyan },
  buyTitle: { color: c.ink, fontSize: fontSize.sm, fontWeight: '800', textAlign: 'center' },
  cost: { color: c.mist, fontSize: fontSize.xs, textAlign: 'center' },
  short: { color: c.red },
  dark: { color: c.deep },
  muted: { color: c.mist },
});
