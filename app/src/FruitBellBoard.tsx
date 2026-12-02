import React, { memo, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { fruitBellFruitLabels } from './fruitBell';
import type { ClassicFruitBellView, FruitBellCard, FruitBellFruit, FruitBellView, SimpleFruitBellView } from './fruitBell';
import { colors, fontSize, fruitBellColors as c, radius, spacing } from './theme';

const pipPositions = [[], [[58, 32]], [[38, 32], [78, 32]], [[58, 16], [38, 47], [78, 47]],
  [[35, 16], [81, 16], [35, 47], [81, 47]], [[33, 16], [83, 16], [58, 32], [33, 47], [83, 47]]];

function FruitMark({ fruit }: { fruit: FruitBellFruit }) {
  const outline = { stroke: c.ink, strokeWidth: 1.15, strokeLinejoin: 'round' as const };
  switch (fruit) {
    case 'lemon': return <>
      <Path d="M5 18 C4 12 10 7 17 7 L21 5 L22 8 C28 10 29 16 25 21 C22 25 17 26 11 25 L7 27 L7 24 C5 22 4 20 5 18 Z"
        fill={c.lemon} {...outline} />
      <Path d="M18 7 Q19 1 27 2 Q24 8 18 7" fill={c.leaf} />
      <Path d="M8 17 Q9 13 14 11" fill="none" stroke={colors.white} strokeWidth={2} strokeLinecap="round" />
    </>;
    case 'pear': return <>
      <Path d="M15 8 C21 6 21 14 25 18 C30 24 24 29 16 29 C7 29 3 24 7 18 C10 14 10 9 15 8 Z" fill={c.pear} {...outline} />
      <Path d="M15 9 Q15 5 17 3 M17 6 Q23 1 26 5 Q23 9 17 6" stroke={c.leaf} fill={c.leaf} strokeWidth={1.3} />
      <Path d="M11 17 Q8 21 10 23" fill="none" stroke={colors.white} strokeWidth={2} strokeLinecap="round" />
    </>;
    case 'peach': return <>
      <Path d="M16 9 C8 4 3 10 4 17 C5 24 11 27 16 29 C23 27 27 23 28 17 C29 9 22 4 16 9 Z" fill={c.peach} {...outline} />
      <Path d="M16 9 Q21 15 16 24 M16 8 Q16 5 14 3" fill="none" stroke={c.ink} strokeWidth={1.3} strokeLinecap="round" />
      <Path d="M16 7 Q19 1 26 3 Q23 8 16 7" fill={c.leaf} />
    </>;
    case 'pineapple': return <>
      <Path d="M11 13 L6 6 L12 8 L12 2 L16 7 L20 2 L21 8 L27 5 L22 14 Z" fill={c.leaf} {...outline} />
      <Path d="M6 20 C6 13 10 11 16 11 C22 11 26 14 26 20 C26 27 22 30 16 30 C10 30 6 27 6 20 Z"
        fill={c.pineapple} {...outline} />
      <Path d="M8 17 L20 28 M13 13 L24 24 M24 17 L12 28 M19 13 L8 24" stroke={c.ink} strokeWidth={1} opacity={0.8} />
    </>;
    case 'cherry': return <>
      <Path d="M15 15 Q16 7 23 3" fill="none" stroke={c.leaf} strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M21 4 Q25 3 30 7 Q25 10 21 4" fill={c.leaf} />
      <Circle cx={14} cy={21} r={8.5} fill={c.cherry} {...outline} />
      <Path d="M9.5 20 Q10 17.5 12.5 16.5" fill="none" stroke={colors.white} strokeWidth={1.7} strokeLinecap="round" />
    </>;
  }
}

const FruitPips = memo(function FruitPips({ card }: { card: FruitBellCard }) {
  return <Svg width="100%" height="100%" viewBox="0 0 116 64" aria-hidden>
    {pipPositions[card.count]?.map(([x, y]) => <G key={`${x}:${y}`} x={x - 15} y={y - 15}>
      <FruitMark fruit={card.fruit} />
    </G>)}
  </Svg>;
});

function Glow({ collecting }: { collecting: boolean }) {
  const [opacity] = useState(() => new Animated.Value(collecting ? 0.9 : 0));
  useEffect(() => {
    const animation = Animated.timing(opacity, { toValue: collecting ? 0 : 1,
      duration: collecting ? 390 : 150, useNativeDriver: Platform.OS !== 'web' });
    animation.start();
    return () => animation.stop();
  }, [collecting, opacity]);
  return <Animated.View pointerEvents="none" style={[styles.glow, collecting && styles.collectGlow, { opacity }]} />;
}

function rows<T>(items: T[], columns: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / columns) }, (_, row) => items.slice(row * columns, (row + 1) * columns));
}

function classicBoard(game: ClassicFruitBellView, wide: boolean, reduceMotion: boolean) {
  const seatRows = rows(game.seats, wide ? 3 : 2);
  const columns = Math.min(wide ? 3 : 2, game.seats.length);
  const result = game.phase === 'review' ? game.last_result : null;
  return <View style={styles.board} testID="fruit-bell-board-classic">
    {seatRows.map((row, index) => <View key={index} style={styles.cardRow}>
      {row.map(seat => {
        const player = game.players.find(value => value.id === seat.id);
        const nickname = (player?.nickname || `玩家 ${seat.id}`) + (seat.id === game.your_uid ? '（我）' : '');
        const newCard = !!seat.top && seat.id === game.last_revealed;
        const turn = game.next_flipper === seat.id && !game.finished;
        const collected = result?.kind === 'correct' && result.actor_id === seat.id ? result.cards_won : null;
        const state = seat.forfeited ? '退赛' : seat.eliminated ? '出局' : player?.is_bot ? '人机'
          : player?.connected === false ? '离线' : null;
        const cardLabel = seat.top ? `${seat.top.count} 个${fruitBellFruitLabels[seat.top.fruit]}`
          : collected != null ? `收走 ${collected} 张` : '无明牌';
        const lastFlip = newCard && game.last_flip_reason === 'offline' ? '离线代翻'
          : newCard && game.last_flip_reason === 'timeout' ? '超时代翻' : null;
        const accessibilityLabel = [nickname, state, turn ? '轮到翻牌' : null, newCard ? '新牌' : null, lastFlip, cardLabel,
          `暗堆 ${seat.dark_count} 张`, `明堆 ${seat.open_count} 张`].filter(Boolean).join('，');
        return <View key={seat.id} testID={`fruit-bell-seat-${seat.id}`} accessible accessibilityLabel={accessibilityLabel}
          style={[styles.card, newCard && styles.highlight, collected != null && styles.collected]}>
          <View style={styles.cardHead}>
            <Text style={styles.name} numberOfLines={1}>{nickname}</Text>
            {newCard && <Text style={styles.mark} testID={`fruit-bell-new-${seat.id}`}>新牌</Text>}
            {turn && <Text style={styles.turnMark}>轮到</Text>}
          </View>
          <View style={[styles.face, !seat.top && styles.emptyFace]} testID={`fruit-bell-card-${seat.id}`}>
            {seat.top ? <FruitPips card={seat.top} /> : collected != null
              ? <Text style={styles.earned}>+{collected} 张</Text>
              : <Text style={styles.emptyText}>{seat.forfeited ? '已退赛' : seat.eliminated ? '已出局' : '未有明牌'}</Text>}
          </View>
          <View style={styles.cardFoot}>
            <Text style={styles.ledger} numberOfLines={1}>暗 {seat.dark_count} · 明 {seat.open_count}</Text>
            {!!state && <Text style={styles.stateMark}>{state}</Text>}
          </View>
          {!reduceMotion && (newCard || collected != null) && <Glow
            key={`${game.reveal_id}:${collected != null}`} collecting={collected != null} />}
        </View>;
      })}
      {Array.from({ length: columns - row.length }, (_, filler) => <View key={`filler-${filler}`} style={styles.filler} />)}
    </View>)}
  </View>;
}

function simpleBoard(game: SimpleFruitBellView, reduceMotion: boolean) {
  const result = game.phase === 'review' ? game.last_result : null;
  const fruit = fruitBellFruitLabels[game.order.fruit];
  return <View style={styles.simpleTable}>
    <View style={styles.order} testID="fruit-bell-order" accessible
      accessibilityLabel={`第 ${game.order.index} 张果单，目标 ${game.order.target} 个${fruit}，第 ${game.beat_index} 拍，共 30 拍`}>
      <Text style={styles.orderIndex}>果单 {game.order.index}/3</Text>
      <View style={styles.target}>
        <Svg width={28} height={28} viewBox="0 0 32 32" aria-hidden><FruitMark fruit={game.order.fruit} /></Svg>
        <Text style={styles.targetText}>{fruit} × {game.order.target}</Text>
      </View>
      <Text style={styles.orderIndex} testID="fruit-bell-beat">{game.beat_index || '–'}/30 拍</Text>
    </View>
    <View style={styles.scores} testID="fruit-bell-scores">
      {game.scores.map(score => {
        const player = game.players.find(value => value.id === score.id);
        const me = score.id === game.your_uid;
        const nickname = (player?.nickname || `玩家 ${score.id}`) + (me ? '（我）' : '');
        const state = score.forfeited ? '退赛' : player?.is_bot ? '人机' : player?.connected === false ? '离线' : null;
        const delta = result?.winners.includes(score.id) ? '+1' : result?.wrong.includes(score.id) ? '−1' : null;
        return <View key={score.id} testID={`fruit-bell-score-${score.id}`} accessible
          accessibilityLabel={[nickname, state, `${score.score} 分`, delta ? `本拍 ${delta} 分` : null].filter(Boolean).join('，')}
          style={[styles.score, me && styles.ownScore]}>
          <Text style={styles.scoreName} numberOfLines={1}>{nickname}{state && ` · ${state}`}</Text>
          <Text style={styles.points}>{score.score} 分</Text>
          {delta && <Text style={[styles.delta, delta === '−1' && styles.loss]}>{delta}</Text>}
        </View>;
      })}
    </View>
    <View style={styles.board} testID="fruit-bell-board-simple">
      {rows(game.slots, 2).map((row, rowIndex) => <View key={rowIndex} style={styles.cardRow}>
        {row.map((card, index) => {
          const slot = rowIndex * 2 + index;
          const marked = game.changed_slot === slot && game.phase !== 'preview';
          const visibleCard = game.phase === 'preview' ? null : card;
          const content = visibleCard ? `${visibleCard.count} 个${fruitBellFruitLabels[visibleCard.fruit]}` : '等待亮牌';
          return <View key={slot} testID={`fruit-bell-slot-${slot}`} accessible
            accessibilityLabel={`果篮 ${slot + 1}，${content}${marked ? '，新换' : ''}`}
            style={[styles.card, !visibleCard && styles.emptyBasket, marked && styles.highlight]}>
            <View style={styles.basketFace}>
              {visibleCard ? <FruitPips card={visibleCard} />
                : <Ionicons name="basket-outline" color={colors.textSecondary} size={25} />}
            </View>
            {marked && <Text style={[styles.mark, styles.basketMark]}>新换</Text>}
            {marked && !reduceMotion && <Glow key={game.reveal_id} collecting={false} />}
          </View>;
        })}
      </View>)}
    </View>
  </View>;
}

function FruitBellBoard({ game, wide }: { game: FruitBellView; wide: boolean }) {
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduceMotion(value); }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; listener.remove(); };
  }, []);

  return game.mode === 'classic' ? classicBoard(game, wide, reduceMotion) : simpleBoard(game, reduceMotion);
}

export default memo(FruitBellBoard);

const styles = StyleSheet.create({
  board: { flex: 1, minHeight: 0, width: '100%', padding: spacing.sm, gap: spacing.sm,
    backgroundColor: c.felt, borderRadius: radius.xl, borderWidth: 1, borderColor: c.feltEdge },
  cardRow: { flex: 1, minHeight: 0, flexDirection: 'row', gap: spacing.sm },
  card: { flex: 1, minWidth: 0, minHeight: 0, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
    gap: 2, borderRadius: radius.md, borderWidth: 2, borderColor: c.paperEdge, backgroundColor: c.paper, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 17 },
  name: { flex: 1, minWidth: 0, color: c.ink, fontSize: fontSize.sm, fontWeight: '700' },
  mark: { borderRadius: radius.sm, backgroundColor: c.selectedPaper, color: c.selected,
    paddingHorizontal: 5, paddingVertical: 1, fontSize: fontSize.xs, fontWeight: '700' },
  turnMark: { color: c.ink, backgroundColor: c.empty, borderRadius: radius.sm,
    paddingHorizontal: 5, paddingVertical: 1, fontSize: fontSize.xs, fontWeight: '700' },
  highlight: { borderColor: c.gold },
  collected: { borderColor: colors.success },
  glow: { ...StyleSheet.absoluteFill, borderColor: c.selected, borderWidth: 2, borderRadius: radius.sm },
  collectGlow: { backgroundColor: c.gold, borderColor: c.gold },
  face: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  emptyFace: { backgroundColor: c.empty },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  ledger: { flex: 1, color: c.ink, fontSize: fontSize.xs, fontVariant: ['tabular-nums'] },
  stateMark: { color: c.ink, fontSize: fontSize.xs, fontWeight: '600' },
  emptyText: { color: colors.textSecondary, fontSize: fontSize.xs },
  earned: { color: colors.success, fontSize: fontSize.lg, fontWeight: '800' },
  filler: { flex: 1 },
  simpleTable: { flex: 1, minHeight: 0, width: '100%', gap: spacing.xs },
  order: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs,
    borderRadius: radius.md, paddingVertical: spacing.xs, paddingHorizontal: spacing.sm, backgroundColor: c.empty },
  orderIndex: { color: c.ink, fontSize: fontSize.xs, fontWeight: '600', fontVariant: ['tabular-nums'] },
  target: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  targetText: { color: c.ink, fontSize: fontSize.lg, fontWeight: '800' },
  scores: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  score: { flexGrow: 1, flexBasis: '31%', minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    paddingHorizontal: spacing.xs + 2, paddingVertical: 3, borderRadius: radius.sm,
    borderWidth: 1, borderColor: c.paperEdge, backgroundColor: colors.card },
  ownScore: { backgroundColor: c.empty, borderColor: c.feltEdge },
  scoreName: { flex: 1, minWidth: 0, color: c.ink, fontSize: fontSize.xs },
  points: { color: c.ink, fontSize: fontSize.xs, fontWeight: '800', fontVariant: ['tabular-nums'] },
  delta: { color: colors.success, fontSize: fontSize.xs, fontWeight: '800' },
  loss: { color: colors.danger },
  emptyBasket: { backgroundColor: c.empty },
  basketFace: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' },
  basketMark: { position: 'absolute', top: 4, right: 4 },
});
