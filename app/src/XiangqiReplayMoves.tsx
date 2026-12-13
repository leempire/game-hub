import React, { useCallback, useEffect, useRef } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { XiangqiSnapshot } from './api';
import { colors, fontSize, radius, spacing } from './theme';

const ROW_HEIGHT = 48;
const VISIBLE_ROUNDS = 4;

export default function XiangqiReplayMoves({ moves, step, onChange }: {
  moves: NonNullable<XiangqiSnapshot['moves']>;
  step: number;
  onChange: (step: number) => void;
}) {
  const scroll = useRef<ScrollView>(null);
  const offset = useRef(0);
  const rounds = Math.ceil(moves.length / 2);
  const viewport = Math.min(rounds, VISIBLE_ROUNDS) * ROW_HEIGHT;

  const revealStep = useCallback(() => {
    const start = Math.max(0, Math.floor((step - 1) / 2)) * ROW_HEIGHT;
    const target = Math.max(start + ROW_HEIGHT - viewport, Math.min(offset.current, start));
    if (target !== offset.current) scroll.current?.scrollTo({ y: target, animated: false });
  }, [step, viewport]);
  useEffect(revealStep, [revealStep]);

  return <View testID="xiangqi-history-notation" style={styles.sheet}>
    <View style={styles.labels}>
      <Text style={[styles.label, styles.number]}>回合</Text>
      <Text style={styles.label}>红方</Text>
      <Text style={styles.label}>黑方</Text>
    </View>
    <ScrollView ref={scroll} style={{ height: viewport }} nestedScrollEnabled
      onContentSizeChange={revealStep} scrollEventThrottle={16}
      onScroll={event => { offset.current = event.nativeEvent.contentOffset.y; }}>
      {Array.from({ length: rounds }, (_, round) => (
        <View key={round} style={styles.round}>
          <Text style={[styles.label, styles.number]}>{round + 1}</Text>
          {moves.slice(round * 2, round * 2 + 2).map((move, side) => {
            const ply = round * 2 + side + 1;
            const selected = step === ply;
            const text = move.notation || `第 ${ply} 手`;
            return <TouchableOpacity key={ply} testID={`xiangqi-replay-move-${ply}`}
              accessibilityRole="button" accessibilityState={{ selected }}
              aria-current={Platform.OS === 'web' && selected ? 'step' : undefined}
              accessibilityLabel={`${side === 0 ? '红方' : '黑方'}，${text}`}
              style={[styles.move, selected && styles.selected]} onPress={() => onChange(ply)}>
              <Text numberOfLines={1} maxFontSizeMultiplier={2}
                style={[styles.notation, selected && styles.selectedText]}>{text}</Text>
            </TouchableOpacity>;
          })}
          {round * 2 + 1 === moves.length && <View style={styles.move} />}
        </View>
      ))}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  sheet: { marginTop: spacing.md, borderColor: colors.border, borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  labels: { flexDirection: 'row', backgroundColor: colors.bg, paddingVertical: spacing.xs },
  label: { flex: 1, textAlign: 'center', color: colors.textSecondary, fontSize: fontSize.sm },
  number: { flex: 0, width: 54 },
  round: { height: ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderColor: colors.border },
  move: { flex: 1, height: '100%', justifyContent: 'center', alignItems: 'center' },
  selected: { backgroundColor: colors.primary },
  notation: { color: colors.text, fontSize: fontSize.md },
  selectedText: { color: colors.white, fontWeight: '700' },
});
