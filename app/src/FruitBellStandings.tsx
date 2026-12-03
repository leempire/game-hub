import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { FruitBellSnapshot } from './fruitBell';
import { fruitBellModeLabels, fruitBellPaceLabels } from './fruitBell';
import { colors, fontSize, radius, spacing } from './theme';

export default function FruitBellStandings({ snapshot, name, viewerId }: {
  snapshot: FruitBellSnapshot;
  name: (id: number) => string;
  viewerId?: number;
}) {
  const standings = [...snapshot.scores].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
  return <View style={styles.list} testID="fruit-bell-standings">
    <Text style={styles.caption}>
      {fruitBellModeLabels[snapshot.mode]} · {fruitBellPaceLabels[snapshot.pace]}
      {snapshot.mode === 'classic' ? ` · 奖池 ${snapshot.pot_count} 张` : ''}
    </Text>
    {standings.map(row => <View key={row.id} style={styles.row} testID={`fruit-bell-standing-${row.id}`}>
      <Text style={styles.place}>{row.forfeited ? '退赛' : `第 ${row.rank ?? '—'} 名`}</Text>
      <View style={styles.player}>
        <Text style={styles.name} numberOfLines={1}>{name(row.id)}{row.id === viewerId ? '（我）' : ''}</Text>
        <Text style={styles.caption}>抢中 {row.correct} · 错铃 {row.wrong}{'eliminated' in row && row.eliminated && !row.forfeited ? ' · 出局' : ''}</Text>
      </View>
      <Text style={styles.total}>{'card_count' in row ? `${row.card_count} 张` : `${row.score} 分`}</Text>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  list: { gap: spacing.xs },
  caption: { color: colors.textSecondary, fontSize: fontSize.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm,
    borderRadius: radius.sm, backgroundColor: colors.surfaceMuted },
  place: { minWidth: 44, color: colors.textSecondary, fontSize: fontSize.xs, fontWeight: '700' },
  player: { flex: 1, minWidth: 0 },
  name: { color: colors.text, fontSize: fontSize.sm, fontWeight: '700' },
  total: { color: colors.text, fontSize: fontSize.sm, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
