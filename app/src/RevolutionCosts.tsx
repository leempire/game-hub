import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Illustration } from './RevolutionArtView';
import { Readout } from './RevolutionReadout';
import type { Offer } from './revolution';
import { radius, revolutionColors as c } from './theme';

export function Costs({ costs, stale, compact }: { costs: Offer['costs']; stale?: boolean; compact?: boolean }) {
  if (!costs.length) return null;
  return <View style={[s.table, compact && s.compact]} testID="evo-costs">
    <View style={s.row}>
      <Readout text="材料" color={c.mist} size={12} style={s.material} bold={false} />
      <Readout text="本次消耗" color={c.mist} size={12} style={s.number} align="right" bold={false} />
      <Readout text="持有" color={c.mist} size={12} style={s.number} align="right" bold={false} />
      <Readout text="还差" color={c.mist} size={12} style={s.number} align="right" bold={false} />
    </View>
    {costs.map((cost, index) => {
      const short = !stale && cost.short;
      const missing = short ? cost.missing : undefined;
      return <View key={cost.label} style={[s.row, s.entry, compact && s.dense]} testID={'evo-cost-'+index}
        accessible accessibilityLabel={cost.label + (stale ? '，等待报价' :
          '，需要' + cost.need + '，持有' + cost.have + (missing ? '，还差' + missing : short ? '，不足' : ''))}>
        <View style={[s.material, s.name]}>
          <View style={s.icon}>
            {short ? <Ionicons size={20} allowFontScaling={false} name="alert-circle-outline" color={c.red} /> :
              <Illustration name={cost.art} size={20} />}
          </View>
          <Readout style={s.number} size={13} text={cost.label} color={short ? c.red : c.ink} />
        </View>
        <Readout text={stale ? '—' : cost.need} testID={'evo-need-'+index}
          color={short ? c.red : c.ink} style={s.number} align="right" />
        <Readout text={cost.have} testID={'evo-have-'+index}
          color={short ? c.red : c.mist} bold={false} style={s.number} align="right" />
        <Readout text={missing ?? '—'} testID={'evo-missing-'+index}
          color={missing ? c.red : c.mist} style={s.number} align="right" />
      </View>;
    })}
  </View>;
}

const s = StyleSheet.create({
  table: { borderRadius: radius.md, backgroundColor: c.well, paddingHorizontal: 10, paddingVertical: 7, gap: 3 },
  compact: { paddingHorizontal: 6, paddingVertical: 4, gap: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  entry: { paddingVertical: 5, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.rail },
  dense: { paddingVertical: 3 },
  number: { flex: 1, minWidth: 0 },
  material: { flex: 1.1, minWidth: 0 },
  // 字体图标与材料图共用一格，余额越过报价时不改变行高或列宽。
  icon: { width: 20, height: 21, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  name: { flexDirection: 'row', gap: 3, alignItems: 'center' },
});
