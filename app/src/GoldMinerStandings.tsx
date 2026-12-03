import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { goldMinerFinishLabel, goldMinerKindLabels } from './goldMiner';
import type { GoldMinerKind, GoldMinerSnapshot } from './goldMiner';
import { colors, fontSize, radius, spacing } from './theme';

const difficulties = { easy: '简单', normal: '普通', hard: '困难' };
type StandingsData = Pick<GoldMinerSnapshot, 'solo' | 'stage' | 'stage_targets' | 'standings' | 'mineral_counts'>;

export default function GoldMinerStandings({ data, viewerId, detailed = false }: {
  data: StandingsData; viewerId?: number; detailed?: boolean;
}) {
  return <View style={styles.list}>
    {data.standings.map(row => {
      const me = viewerId === row.user_id;
      const difficulty = row.ai_difficulty && difficulties[row.ai_difficulty];
      const details = [row.is_bot && (difficulty ? `${difficulty}人机` : '人机'),
        row.finish_reason ? goldMinerFinishLabel(row.finish_reason) : !detailed && !row.is_bot && row.connected === false && '离线'];
      const minerals = data.mineral_counts?.[row.user_id];
      const counts = minerals && (Object.keys(goldMinerKindLabels) as GoldMinerKind[])
        .filter(kind => (minerals[kind] ?? 0) > 0)
        .map(kind => `${goldMinerKindLabels[kind]} ×${minerals[kind]}`).join(' · ');
      return <View key={row.seat} style={[styles.card, me && styles.mine]} testID={`gold-miner-standing-${row.seat}`}>
        <View style={styles.person}>
          {!data.solo && <Text style={styles.place}>{row.rank == null ? '—' : `第 ${row.rank} 名`}</Text>}
          <View style={styles.identity}>
            <Text style={styles.name}>{row.nickname || row.username}{me ? '（我）' : ''}</Text>
            {details.some(Boolean) && <Text style={styles.note}>{details.filter(Boolean).join(' · ')}</Text>}
          </View>
          <Text style={styles.score}>{row.score} 分</Text>
        </View>
        {detailed && data.solo && row.stage_scores.slice(0, data.stage).map((score, index) => {
          const target = data.stage_targets?.[index];
          return <View key={index} style={styles.split}>
            <Text style={styles.note}>第 {index + 1} 层</Text>
            <Text style={styles.note}>{score} 分{target != null ? ` · 目标 ${target} 分` : ''}</Text>
          </View>;
        })}
        {detailed && !data.solo && row.stage_scores.length > 0 && <Text style={styles.note}>
          {row.stage_scores.slice(0, data.stage).map((score, index) => `第 ${index + 1} 层 ${score} 分`).join(' · ')}
        </Text>}
        {detailed && !!counts && <Text style={styles.note}>{counts}</Text>}
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  list: { gap: spacing.xs },
  card: { gap: spacing.xs, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surfaceMuted,
    borderWidth: 1, borderColor: colors.border },
  mine: { borderColor: colors.borderStrong },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  identity: { flex: 1, minWidth: 0 },
  place: { color: colors.textSecondary, fontSize: fontSize.xs, fontWeight: '700' },
  name: { color: colors.text, fontSize: fontSize.sm, fontWeight: '700' },
  score: { color: colors.text, fontSize: fontSize.sm, fontWeight: '800', fontVariant: ['tabular-nums'] },
  note: { color: colors.textSecondary, fontSize: fontSize.xs },
  split: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.xs },
});
