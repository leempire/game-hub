import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Offer, Progress, Supply, Unit } from './revolution';
import { Core, Illustration, palette } from './RevolutionArtView';
import { Readout } from './RevolutionReadout';
import { fontSize, radius, revolutionColors as c, spacing } from './theme';

export function SystemTabs({ resources, panel, disabled, switchTo, small }: {
  resources: Supply[]; panel: string; disabled: boolean; switchTo: (id: string) => void; small: boolean;
}) {
  const { width } = useWindowDimensions();
  const tiny = width < 360;
  const wide = width >= 600;
  return <View style={[s.tabs, small && s.shortTabs]} accessibilityRole="tablist" testID="evo-resources">
    {resources.map(r => {
      const selected = panel === r.tab;
      const { accent, tint } = palette(r.tab);
      return <Pressable key={r.tab} testID={'evo-tab-'+r.tab} accessibilityRole="tab"
        aria-selected={selected} accessibilityState={{ selected, disabled }}
        accessibilityLabel={r.label + (r.locked ? '，查看解锁条件' : '，' + r.name + r.value)}
        disabled={disabled} onPress={() => switchTo(r.tab)}
        style={({ pressed }) => [s.tab, selected && { backgroundColor: tint, borderColor: accent },
          pressed && s.pressed]}>
        <View style={s.line}>
          <Illustration name={r.art} size={tiny ? 18 : wide ? 26 : 22} />
          <Text numberOfLines={1} maxFontSizeMultiplier={tiny ? 1.1 : 1.2}
            style={[s.tabName, tiny && s.tiny, selected && { color: accent }]}>
            {r.tab === 'dark' ? r.label : r.name}
          </Text>
        </View>
        {r.locked ? <View style={[s.line, s.lockLine]}>
          <Ionicons name="lock-closed" size={11} color={c.mist} />
          <Text style={s.lock} numberOfLines={1} maxFontSizeMultiplier={1.1}>待解锁</Text>
        </View> : <Readout style={s.inset} text={tiny ? r.compact ?? r.value : r.value}
          align="center" size={wide ? 16 : tiny ? 13 : 14} color={accent} testID={'evo-stock-'+r.tab} />}
        {selected && <View style={[s.selected, { backgroundColor: accent }]} />}
      </Pressable>;
    })}
  </View>;
}

export function Overview({ data, wide, compact, slim, browse }: {
  data: Progress; wide: boolean; compact: boolean; slim?: boolean; browse: () => void;
}) {
  const current = data.resources.find(t => t.tab === data.panel)!;
  const size = wide ? 172 : slim ? 58 : compact ? 72 : 96;
  const { goal } = data;
  const { accent, tint } = palette(current.tab);
  const album = data.cards.length > 0 && <Pressable testID="evo-album" onPress={browse}
    accessibilityRole="button" accessibilityLabel={'查看'+current.label+'图鉴'}
    style={({ pressed }) => [s.album, slim && s.slimAlbum, { backgroundColor: tint }, pressed && s.pressed]}>
    <Illustration name="album" size={28} />
    <Text style={s.albumText}>图鉴</Text>
  </Pressable>;
  const name = current.label === current.name ? current.name : current.label + ' · ' + current.name;
  const align = wide ? 'center' : 'left';
  return <View style={[s.overview, wide && s.wideOverview, compact && s.compact]} testID="evo-overview">
    <View style={[s.center, wide && s.vertical, slim && s.slim]}>
      <Core name={current.art} size={size} panel={current.tab} rotate />
      <View style={wide ? s.wideTotals : s.flex}>
        <Readout color={c.mist} bold={false} text={name + (current.locked ? ' · 未解锁' : '')} align={align} />
        <Readout size={wide ? 38 : compact ? 26 : 32} height={wide ? 50 : compact ? 33 : 42}
          text={current.value} testID={'evo-balance-'+current.tab} align={align} />
        {current.rate && <Readout size={compact ? 14 : 16} height={22} color={accent} align={align}
          text={current.rate} testID="evo-rate" />}
      </View>
      {!wide && album}
    </View>
    {wide && <View style={s.corner}>{album}</View>}
    <View style={s.goal}>
      <View style={s.goalRow}>
        <Readout size={16} height={23} style={s.flex} text={goal.title} testID="evo-goal" />
        {goal.ratio < 1 && <Readout style={s.ratio} color={accent} align="right"
          text={Math.floor(100 * goal.ratio)+'%'} />}
      </View>
      <Readout text={goal.detail} color={c.mist} bold={false} testID="evo-goal-detail" />
      <View style={s.bar} accessible accessibilityRole="progressbar" accessibilityLabel={goal.title}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(goal.ratio * 100)}
        accessibilityValue={{ min: 0, max: 100, now: Math.floor(goal.ratio * 100) }}>
        <View style={[s.progress, { backgroundColor: accent, width: (goal.ratio * 100 + '%') as `${number}%` }]} />
      </View>
    </View>
  </View>;
}

type UnitProps = {
  unit: Unit; busy: boolean; posting: string; panel: string; highlighted: boolean;
  act: (offer: Offer, unit: Unit) => void; inspect: (unit: Unit) => void;
};
export function UnitCard({ unit, busy, posting, act, inspect, panel, highlighted }: UnitProps) {
  const { accent, tint } = palette(panel);
  return <View style={[s.card, highlighted && { borderColor: accent }]} testID={'evo-unit-' + unit.art}>
    <Pressable accessibilityRole="button" accessibilityLabel={'查看' + unit.title + '详情，' + unit.value + '，' + unit.status}
      testID={'evo-info-'+unit.art} onPress={() => inspect(unit)}
      style={({ pressed }) => [s.unitHead, pressed && s.pressed]}>
      <View style={[s.iconWell, { backgroundColor: highlighted ? tint : c.well }]}>
        <Illustration name={unit.art} size={48} />
      </View>
      <View style={s.unitHeading}>
        <View style={s.unitLine}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={s.name}>{unit.title}</Text>
          <Ionicons name="information-circle-outline" size={16} color={c.mist} />
          <Readout style={s.flex} size={17} height={24} color={accent} text={unit.value}
            align="right" testID={'evo-value-'+unit.art} />
        </View>
        <Readout text={unit.status} color={c.mist} bold={false} testID={'evo-status-'+unit.art} />
      </View>
    </Pressable>
    {unit.offers.length > 0 && <View style={s.actions}>
      {unit.offers.map((offer, i) => {
        const primary = i === 0 && offer.enabled;
        const color = primary ? c.night : offer.enabled ? c.ink : c.mist;
        const verb = offer.verb ?? offer.label;
        return <Pressable testID={'evo-action-'+offer.key} accessibilityRole="button"
          key={offer.key} accessibilityState={{ disabled: busy }} disabled={busy}
          accessibilityLabel={unit.title + ' ' + verb + (offer.enabled ? '，选择次数和查看消耗' : '，资源不足，查看消耗')}
          onPress={() => act(offer, unit)} style={({ pressed }) => [s.buy, !offer.enabled && s.unavailable,
            primary && { borderColor: accent, backgroundColor: accent }, pressed && s.pressed]}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[s.buyTitle, { color }]}>
            {posting === offer.key ? '提交中' : verb}
          </Text>
          <Ionicons name={offer.enabled ? 'chevron-forward' : 'hourglass-outline'} size={14} color={color} />
        </Pressable>;
      })}
    </View>}
  </View>;
}

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 4, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  shortTabs: { paddingBottom: 4 },
  tab: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', paddingVertical: 6, gap: 1,
    backgroundColor: c.glass, borderRadius: radius.md, borderWidth: 1, borderColor: c.rail },
  selected: { position: 'absolute', height: 3, bottom: 0, borderRadius: 3, width: '55%' },
  line: { flexDirection: 'row', gap: 2, alignItems: 'center', height: 23 },
  inset: { marginHorizontal: 1 },
  tabName: { color: c.mist, fontWeight: '700', fontSize: fontSize.sm },
  tiny: { fontSize: 13 },
  lockLine: { height: 21 },
  lock: { fontSize: 12, color: c.mist },
  album: { minWidth: 52, minHeight: 54, gap: 1, alignItems: 'center', justifyContent: 'center',
    padding: 6, borderRadius: radius.md, borderWidth: 1, borderColor: c.line },
  albumText: { fontSize: fontSize.xs, fontWeight: '700', color: c.ink },
  corner: { position: 'absolute', top: 13, right: 13 },
  pressed: { opacity: 0.72, transform: [{ scale: 0.98 }] },
  overview: { backgroundColor: c.glass, borderWidth: 1, borderRadius: radius.lg, borderColor: c.line, padding: 13, gap: 8 },
  wideOverview: { padding: 22, gap: 22 },
  compact: { padding: 10, gap: 6 },
  slim: { gap: 6 },
  slimAlbum: { minWidth: 44, padding: 4 },
  center: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  vertical: { flexDirection: 'column' },
  flex: { flex: 1, minWidth: 0 },
  wideTotals: { alignSelf: 'stretch' },
  goal: { gap: 3, paddingTop: 8, borderTopWidth: 1, borderColor: c.rail },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ratio: { width: 46 },
  bar: { height: 6, borderRadius: 4, marginTop: 5, backgroundColor: c.rail, overflow: 'hidden' },
  progress: { height: 6, borderRadius: 4 },
  card: { borderRadius: radius.lg, borderColor: c.line, backgroundColor: c.glass, borderWidth: 1, padding: 11, gap: 9 },
  unitHead: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  iconWell: { width: 54, height: 54, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
    borderColor: c.rail, borderWidth: 1, backgroundColor: c.night },
  unitHeading: { flex: 1, minWidth: 0, gap: 3 },
  unitLine: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 26 },
  name: { color: c.ink, fontWeight: '800', fontSize: fontSize.lg },
  actions: { flexDirection: 'row', gap: 6 },
  buy: { flex: 1, minWidth: 0, height: 44, flexDirection: 'row', gap: 4, paddingHorizontal: 4,
    borderWidth: 1, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.active, borderColor: c.edge },
  unavailable: { borderColor: c.rail, backgroundColor: c.deep },
  buyTitle: { fontSize: fontSize.sm, fontWeight: '800', flexShrink: 1 },
});
