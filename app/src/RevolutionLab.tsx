import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Offer, Progress, Supply, Unit } from './revolution';
import { Core, Illustration, palette } from './RevolutionArtView';
import { fontSize, radius, revolutionColors as c, spacing } from './theme';

export function SystemTabs({ resources, panel, disabled, switchTo, small }: {
  resources: Supply[]; panel: string; disabled: boolean; switchTo: (id: string) => void; small: boolean;
}) {
  return <View style={[s.tabs, small && s.shortTabs]} accessibilityRole="tablist">
    {resources.map(r => {
      const selected = panel === r.tab;
      const { accent, tint } = palette(r.tab);
      return <Pressable key={r.tab} testID={'evo-tab-'+r.tab} accessibilityRole="tab"
        aria-selected={selected} accessibilityState={{ selected, disabled }}
        accessibilityLabel={r.label + (r.locked ? '，查看解锁条件' : '，' + r.name + r.value)}
        disabled={disabled} onPress={() => switchTo(r.tab)}
        style={({ pressed }) => [s.tab, selected && { backgroundColor: tint, borderColor: accent },
          pressed && s.pressed]}>
        {!small && <Illustration name={r.art} size={32} />}
        <View style={s.line}>
          {r.locked && <Ionicons name="lock-closed" size={11} color={c.mist} />}
          <Text style={[s.tabName, selected && { color: accent }]}>{r.label}</Text>
        </View>
        {selected && <View style={[s.selected, { backgroundColor: accent }]} />}
      </Pressable>;
    })}
  </View>;
}

export function Overview({ data, wide, compact, slim, browse }: {
  data: Progress; wide: boolean; compact: boolean; slim?: boolean; browse: () => void;
}) {
  const current = data.resources.find(t => t.tab === data.panel)!;
  const size = wide ? 172 : slim ? 58 : compact ? 72 : 100;
  const long = current.value.length > 6;
  const { goal } = data;
  const { accent, tint } = palette(current.tab);
  const album = data.cards.length > 0 && <Pressable testID="evo-album" onPress={browse}
    accessibilityRole="button" accessibilityLabel={'查看'+current.label+'图鉴'}
    style={({ pressed }) => [s.album, slim && s.slimAlbum, { backgroundColor: tint }, pressed && s.pressed]}>
    <Illustration name="album" size={28} />
    <Text style={s.albumText}>图鉴</Text>
  </Pressable>;
  return <View style={[s.overview, wide && s.wideOverview, compact && s.compact]}>
    <View style={[s.center, wide && s.vertical, slim && s.slim]}>
      <Core name={current.art} size={size} panel={current.tab} rotate />
      <View style={[s.totals, wide && s.vertical]}>
        <Text style={s.caption}>{current.name}{current.locked ? ' · 未解锁' : ''}</Text>
        <Text style={[s.value, wide && s.big, compact && s.medium, !wide && long && s.numeral,
          slim && (long ? s.smallNumeral : s.numeral)]} adjustsFontSizeToFit numberOfLines={1}
          testID={'evo-balance-'+current.tab}>{current.value}</Text>
        {current.rate && <Text style={[s.rate, { color: accent }]} testID="evo-rate">{current.rate}</Text>}
      </View>
      {!wide && album}
    </View>
    {wide && <View style={s.corner}>{album}</View>}
    <View style={s.goal}>
      <View style={s.goalRow}>
        <Text style={s.goalTitle} testID="evo-goal">{goal.title}</Text>
        {goal.ratio < 1 && <Text style={[s.ratio, { color: accent }]}>{Math.floor(100 * goal.ratio)}%</Text>}
      </View>
      <Text style={s.caption}>{goal.detail}</Text>
      <View style={s.bar} accessible accessibilityRole="progressbar" accessibilityLabel={goal.title}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(goal.ratio * 100)}
        accessibilityValue={{ min: 0, max: 100, now: Math.floor(goal.ratio * 100) }}>
        <View style={[s.progress, { backgroundColor: accent, width: (goal.ratio * 100 + '%') as `${number}%` }]} />
      </View>
    </View>
  </View>;
}

export function Reserves({ data, wide }: { data: Progress; wide: boolean }) {
  return <View style={[s.reserves, wide && s.verticalList]}>
    {data.resources.filter(r => (!wide || r.tab !== data.panel) && !r.locked).map(r =>
      <View key={r.tab} style={[s.balance, wide && s.verticalBalance]}>
        {wide && <Illustration name={r.art} size={32} />}
        <Text style={[s.small, { color: palette(r.tab).accent }]}>{r.name}</Text>
        <Text style={[s.stock, wide && s.balanceBig]}>{r.value}</Text>
      </View>)}
  </View>;
}

export function Batches({ data, batch, disabled, choose }: {
  data: Progress; batch: string; disabled: boolean; choose: (v: string) => void;
}) {
  const { accent, tint } = palette(data.panel);
  return <View style={s.batch}>
    {data.batches.map(b => <Pressable key={b.id} testID={'evo-batch-'+b.id}
      accessibilityRole="button" accessibilityLabel={'批量购买 ' + b.label}
      aria-pressed={b.id === batch} accessibilityState={{ selected: b.id === batch, disabled }}
      disabled={disabled} onPress={() => choose(b.id)}
      style={({ pressed }) => [s.batchButton, batch === b.id && { borderColor: accent, backgroundColor: tint }, pressed && s.pressed]}>
      <Text style={[s.batchText, batch === b.id && { color: accent, fontWeight: '800' }]}>{b.label}</Text>
    </Pressable>)}
  </View>;
}

type UnitProps = {
  unit: Unit; busy: boolean; posting: string; panel: string; highlighted: boolean;
  act: (offer: Offer, unit: Unit) => void; inspect: (unit: Unit) => void;
};
export function UnitCard({ unit, busy, posting, act, inspect, panel, highlighted }: UnitProps) {
  const { accent, tint } = palette(panel);
  return <View style={[s.card, highlighted && { borderColor: accent }]} testID={'evo-unit-' + unit.art}>
    <Pressable accessibilityRole="button" accessibilityLabel={'查看' + unit.title + '详情'}
      testID={'evo-info-'+unit.art} onPress={() => inspect(unit)}
      style={({ pressed }) => [s.unitHead, pressed && s.pressed]}>
      <View style={[s.iconWell, { backgroundColor: highlighted ? tint : c.well }]}>
        <Illustration name={unit.art} size={50} />
      </View>
      <View style={s.unitHeading}>
        <View style={s.unitLine}>
          <Text style={s.name}>{unit.title}</Text>
          <Text style={[s.quantity, { color: accent }]} testID={'evo-value-'+unit.art}>{unit.value}</Text>
        </View>
        <Text style={s.caption}>{unit.status}</Text>
      </View>
      <Ionicons name="information-circle-outline" size={20} color={c.mist} />
    </Pressable>
    {unit.offers.length > 0 && <View style={s.actions}>
      {unit.offers.map((offer, i) => {
        const enabled = offer.enabled && !busy;
        const costs = offer.costs.map(cost => cost.need + ' ' + cost.label).join('、');
        const missing = offer.costs.filter(cost => cost.short && cost.missing)
          .map(cost => cost.missing + ' ' + cost.label).join('、');
        const primary = i === 0 && offer.enabled;
        return <Pressable testID={'evo-action-'+offer.key} accessibilityRole="button"
          key={offer.key} accessibilityState={{ disabled: !enabled }} disabled={!enabled}
          accessibilityLabel={unit.title + ' ' + offer.label + '，' + offer.effect +
            (costs ? '，消耗 ' + costs : '') + (missing ? '，还差 ' + missing : '')}
          onPress={() => act(offer, unit)} style={({ pressed }) => [s.buy, !offer.enabled && s.unavailable,
            primary && { borderColor: accent, backgroundColor: accent }, pressed && s.pressed]}>
          <Text style={[s.buyTitle, !offer.enabled && s.muted, primary && s.dark]}>
            {posting === offer.key ? '正在提交…' : offer.label}
          </Text>
          {offer.costs.map(cost => <Text key={cost.label} style={[s.cost, cost.short && s.short, primary && s.dark]}>
            {cost.need} {cost.label}{cost.short && cost.missing ? ` · 还差 ${cost.missing}` : ''}
          </Text>)}
        </Pressable>;
      })}
    </View>}
  </View>;
}

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 4, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  shortTabs: { paddingBottom: 4 },
  tab: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.glass, borderRadius: radius.md, borderWidth: 1, borderColor: c.rail, paddingVertical: 7, gap: 4 },
  selected: { position: 'absolute', height: 3, bottom: 0, borderRadius: 3, width: '60%' },
  line: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  tabName: { color: c.mist, fontWeight: '700', fontSize: fontSize.sm },
  album: { minWidth: 52, minHeight: 54, gap: 1, alignItems: 'center', justifyContent: 'center',
    padding: 6, borderRadius: radius.md, borderWidth: 1, borderColor: c.line },
  albumText: { fontSize: fontSize.xs, fontWeight: '700', color: c.ink },
  corner: { position: 'absolute', top: 13, right: 13 },
  pressed: { opacity: 0.72, transform: [{ scale: 0.98 }] },
  overview: { backgroundColor: c.glass, borderWidth: 1, borderRadius: radius.lg, borderColor: c.line, padding: 13, gap: 8 },
  wideOverview: { padding: 22, gap: 22 },
  compact: { padding: 10, gap: 6 },
  medium: { fontSize: fontSize.xxl },
  numeral: { fontSize: fontSize.xl },
  smallNumeral: { fontSize: fontSize.md },
  slim: { gap: 6 },
  slimAlbum: { minWidth: 44, padding: 4 },
  center: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  vertical: { flexDirection: 'column', alignItems: 'center' },
  totals: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 2 },
  caption: { color: c.mist, fontSize: fontSize.sm, lineHeight: 20 },
  value: { fontSize: fontSize.title, color: c.ink, fontWeight: '800', fontVariant: ['tabular-nums'] },
  big: { fontSize: 38 },
  rate: { color: c.cyan, fontWeight: '700', fontSize: fontSize.md },
  goal: { gap: 4, paddingTop: 10, borderTopWidth: 1, borderColor: c.rail },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ratio: { fontWeight: '700', fontSize: fontSize.sm },
  goalTitle: { flex: 1, fontSize: fontSize.md, fontWeight: '700', color: c.ink },
  bar: { height: 6, borderRadius: 4, marginTop: 5, backgroundColor: c.rail, overflow: 'hidden' },
  progress: { height: 6, borderRadius: 4 },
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
  batchText: { color: c.mist, fontSize: fontSize.sm, fontWeight: '600' },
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
  buyTitle: { color: c.ink, fontSize: fontSize.sm, fontWeight: '800', textAlign: 'center' },
  cost: { color: c.mist, fontSize: fontSize.xs, textAlign: 'center' },
  short: { color: c.red },
  dark: { color: c.deep },
  muted: { color: c.mist },
});
