import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { DuelAction, DuelSnapshot, DuelView, Side } from './colorDuel';
import { eventText, opposite } from './colorDuel';
import { colors, duelColors as c, fontSize, radius, spacing } from './theme';
import { AppModal } from './ui';

function Gem({ index, size = 28 }: { index: number; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 36 36" accessible={false}>
    <Circle cx={18} cy={19} r={17} fill={c.rail} />
    <Circle cx={18} cy={17} r={16} fill={c.faces[index]} stroke={c.edges[index]} strokeWidth={2} />
    <Path d="M5 17A13 13 0 0 1 31 17Q18 11 5 17" fill={colors.white} opacity={0.16} />
    {index === 0 && <Path d="M18 8L27 24H9Z" fill={colors.white} />}
    {index === 1 && <Path d="M18 7L27 17L18 27L9 17Z" fill={colors.white} />}
    {index === 2 && <Circle cx={18} cy={17} r={6} fill="none" stroke={colors.white} strokeWidth={4} />}
    {index === 3 && <Rect x={11} y={10} width={14} height={14} rx={2} fill={colors.white} />}
  </Svg>;
}

export function DuelHistory({ view, names }: { view: DuelSnapshot; names: Record<Side, string> }) {
  return <View testID="color-duel-history" style={s.log}>
    <Text style={s.logTitle}>{view.colors.length} 色 · 各 {view.copies} 枚 · {names[view.first]}先报</Text>
    {!view.history.length && <Text style={s.logText}>还没有报色记录</Text>}
    {view.history.map((event, i) => <View key={i} style={s.logRow}>
      <Text style={s.index}>{i + 1}</Text>
      <Gem index={event.color} size={25} />
      <Text style={s.logText}>{eventText(view, event, side => names[side])}</Text>
    </View>)}
  </View>;
}

function Feedback({ text }: { text: string }) {
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (active && !reduced) {
        pulse.setValue(0.88);
        Animated.spring(pulse, { toValue: 1, speed: 24, bounciness: 4, useNativeDriver: true }).start();
      }
    });
    return () => { active = false; pulse.stopAnimation(); };
  }, [pulse, text]);
  return <Animated.View style={[s.feedback, { transform: [{ scale: pulse }] }]}>
    <Text accessibilityLiveRegion="polite" testID="duel-event" style={s.feedbackText}>{text}</Text>
  </Animated.View>;
}

type Props = { game: DuelView; blocked: boolean; onAction: (action: DuelAction) => void; onLeave: () => void };
export default function ColorDuelBoard({ game: g, blocked, onAction, onLeave }: Props) {
  const { width, height, fontScale } = useWindowDimensions();
  const [swap, setSwap] = useState<number | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [dialog, setDialog] = useState<'log' | 'clear' | 'lock' | null>(null);
  const me = g.your_color;
  const other = opposite(me);
  const setup = g.phase === 'setup';
  const total = g.colors.length * g.copies;
  const active = g.legal.length > 0;
  const last = g.history[g.history.length - 1];
  const names = { [me]: '你', [other]: '对手' } as Record<Side, string>;
  const compact = width < 365 || fontScale > 1.2;
  const wide = width >= 650;
  const low = height < 510 && wide;
  const cell = Math.max(Math.round(26 * Math.min(1.8, fontScale)),
    Math.min(48, Math.floor((height - (low ? 136 : 220)) / total)));
  const selected = pick !== null && g.legal.includes(pick) ? pick : null;
  const action = (value: DuelAction) => {
    if (blocked) return;
    setSwap(null);
    setPick(null);
    setDialog(null);
    onAction(value);
  };
  const choosePosition = (i: number) => {
    if (swap === null || swap === i) setSwap(swap === i ? null : i);
    else action({ op: 'swap', a: swap, b: i });
  };
  const button = (id: string, label: string, press: () => void, disabled = false, primary = false,
    icon?: React.ComponentProps<typeof Ionicons>['name']) => (
    <Pressable testID={'duel-' + id} accessibilityLabel={label} accessibilityRole="button" disabled={disabled}
      accessibilityState={{ disabled }} onPress={press}
      style={({ pressed }) => [s.button, primary && s.primary, disabled && s.disabled, pressed && s.pressed]}>
      {icon && <Ionicons name={icon} size={17} color={disabled ? c.dim : primary ? c.rail : c.ink} />}
      <Text style={[s.label, primary && s.primaryLabel, disabled && s.dim]}>{label}</Text>
    </Pressable>
  );
  const rail = <View style={[s.board, wide && s.largeBoard]}>
    <View style={s.railTitle}>
      <Text style={s.caption}>{setup ? '已放' : '我方'}</Text>
      <Text style={s.number} testID="duel-own-count">{g.line.length}</Text>
      <Text style={s.dim}> / {total}</Text>
    </View>
    <View style={s.row}>
      <View style={s.ownRail} testID="duel-line">
        {Array.from({ length: total }, (_, i) => {
          const index = g.line[i];
          const filled = index !== undefined;
          const position = '第 ' + (i + 1) + ' 枚';
          const enabled = g.editable && filled && !blocked;
          const cursor = g.editable && i === g.line.length;
          return <Pressable key={i} disabled={!enabled} testID={'duel-slot-' + i}
            accessibilityRole={g.editable && filled ? 'button' : 'text'} accessibilityState={{ selected: swap === i }}
            accessibilityLabel={position + (filled ? g.colors[index] : '空位') + (cursor ? '，下一个位置' : '')}
            onPress={() => choosePosition(i)}
            style={({ pressed }) => [s.slot, { minHeight: cell }, filled && s.filled, cursor && s.cursor,
              swap === i && s.chosen, pressed && s.pressed]}>
            <Text style={[s.slotIndex, cursor && s.gold]}>{i + 1}</Text>
            {filled ? <>
              <Gem index={index} size={Math.min(30, cell - 5)} />
              <Text style={s.pieceLabel}>{g.colors[index]}</Text>
            </> : cursor ? <Ionicons name="add" size={19} color={c.gold} /> : <View style={s.pin} />}
          </Pressable>;
        })}
      </View>
      {!setup && <View style={s.cover} testID="duel-covered" accessible
        accessibilityLabel={'对手剩 ' + g.counts[other] + ' 枚，颜色隐藏'}>
        {Array.from({ length: total }, (_, i) => <View key={i} style={[s.back,
          { minHeight: cell }, i < g.counts[other] && s.hidden]}>
          {i < g.counts[other] && <Ionicons name="diamond-outline" size={14} color={c.dim} />}
        </View>)}
      </View>}
    </View>
    <View style={s.end}>
      <Ionicons name={setup ? 'arrow-down-outline' : 'lock-closed-outline'} size={14} color={c.dim} />
      <Text style={s.caption}>{setup ? '从顶到底' : '对手剩 ' + g.counts[other]}</Text>
    </View>
  </View>;

  const title = setup ? g.editable ? '排列棋子' : '棋列已锁定' : active ? '轮到你报色' : '等待对手报色';
  const message = setup
    ? !g.editable ? '对手锁定后自动开局' : swap !== null ? '已选第 ' + (swap+1) + ' 枚，再点一枚交换'
      : g.can_lock ? '已排满。点两枚可互换位置' : '点颜色依次放入，点两枚可互换'
    : '从顶部丢到第一枚同色，报空也换手';
  const note = <View style={s.group}>
    <View style={s.info}>
      <Text style={s.kicker}>{setup ? names[g.first] + '先报' : '第 ' + (g.history.length+1) + ' 手'}</Text>
      <Text style={s.heading} accessibilityLiveRegion="polite" testID="duel-status">{title}</Text>
      <Text style={s.hint}>{message}</Text>
    </View>
    {setup ? <View style={s.notice}>
      <Ionicons name={g.locked[other] ? 'lock-closed' : 'eye-off-outline'} color={c.focus} size={17} />
      <Text style={s.noticeText}>{g.locked[other] ? '对手已锁定' : '对手看不到你的棋列'}</Text>
    </View> : <>
      {last && <Feedback text={eventText(g, last, side => names[side])} />}
      {button('log', '报色记录 · ' + g.history.length, () => setDialog('log'), false, false, 'list-outline')}
    </>}
  </View>;
  const palette = <View style={s.group}>
    {(g.editable || !setup) && <View style={s.palette}>
      {g.colors.map((name, index) => {
        const unavailable = setup ? !g.stock[index] : !g.choices.includes(index);
        const disabled = blocked || (setup ? !g.editable || unavailable : !g.legal.includes(index));
        const label = setup ? name + ' ×' + g.stock[index] : unavailable ? name + ' 已尽' : name;
        const isSelected = selected === index;
        return <Pressable key={name} testID={'duel-color-' + index} accessibilityRole="button"
          accessibilityLabel={setup ? '放' + name + '，剩 ' + g.stock[index] + ' 枚' : '选' + label}
          accessibilityState={{ disabled, selected: isSelected }} disabled={disabled}
          style={({ pressed }) => [s.colorButton, isSelected && s.chosen, unavailable && s.disabled, pressed && s.pressed]}
          onPress={() => setup ? action({ op: 'place', color: index }) : setPick(index)}>
          <Gem index={index} size={compact || low ? 30 : 38} />
          <Text style={[s.label, unavailable && s.dim]}>{label}</Text>
          {isSelected && <View style={s.check}><Ionicons name="checkmark-circle" size={18} color={c.gold} /></View>}
        </Pressable>;
      })}
    </View>}
    {setup && g.editable && <>
      <View style={s.row}>
        <View style={s.flex}>{button('undo', '撤销', () => action({ op: 'undo' }), blocked || !g.can_remove, false,
          !compact ? 'arrow-undo-outline' : undefined)}</View>
        <View style={s.flex}>{button('clear', '清空', () => setDialog('clear'), blocked || !g.can_remove, false,
          !compact ? 'trash-outline' : undefined)}</View>
      </View>
      {g.can_fill && button('fill', '随机补满', () => action({ op: 'fill' }), blocked, false, 'shuffle-outline')}
      {button('lock', '锁定棋列', () => setDialog('lock'), blocked || !g.can_lock, true, 'lock-closed-outline')}
    </>}
    {!setup && button('call', selected === null ? active ? '请先选色' : '等待对手' : '确认报' + g.colors[selected],
      () => { if (selected !== null) action({ op: 'call', color: selected }); }, selected === null || blocked, true)}
  </View>;
  const exit = <Pressable onPress={onLeave} style={s.exit} accessibilityRole="button" testID="duel-leave">
    <Text style={s.exitLabel}>认输离场</Text>
  </Pressable>;
  const closing = () => setDialog(null);
  return <ScrollView style={s.field} contentContainerStyle={s.scroll} bounces={false}>
    <View style={[s.layout, wide && s.large, compact && s.small]}>
      {rail}
      <View style={[s.right, wide && s.wide]}>
        <View style={[s.group, wide && s.flex]}>{note}{wide && exit}</View>
        <View style={[s.group, wide && s.flex]}>{palette}{!wide && exit}</View>
      </View>
    </View>
    <AppModal visible={dialog !== null} onClose={closing} testID="duel-dialog">
      {dialog === 'log' ? <DuelHistory view={g} names={names} /> : <>
        <Text style={s.logTitle}>{dialog === 'lock' ? '锁定这列棋子？' : '清空已排的棋子？'}</Text>
        <Text style={s.logText}>{dialog === 'lock' ? '锁定后不能修改。双方锁定后开始报色。' : '全部棋子将回到你的手中。'}</Text>
        <Pressable accessibilityRole="button" testID="duel-dialog-yes" disabled={blocked}
          style={s.confirm} onPress={() => action({ op: dialog === 'lock' ? 'lock' : 'clear' })}>
          <Text style={s.label}>{dialog === 'lock' ? '确认锁定' : '确认清空'}</Text>
        </Pressable>
      </>}
      <Pressable accessibilityRole="button" style={s.exit} onPress={closing}>
        <Text style={s.logTitle}>{dialog === 'log' ? '返回对局' : '取消'}</Text>
      </Pressable>
    </AppModal>
  </ScrollView>;
}

const s = StyleSheet.create({
  field: { backgroundColor: c.board, flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  layout: { width: '100%', maxWidth: 535, flexDirection: 'row', gap: 16, alignItems: 'center', padding: 14 },
  large: { maxWidth: 920, gap: 24, paddingHorizontal: 24 },
  small: { gap: 10, padding: 8 },
  row: { flexDirection: 'row', gap: 6 },
  end: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 4 },
  flex: { flex: 1, minWidth: 0 },
  group: { gap: 8, justifyContent: 'center' },
  right: { flex: 1, gap: 16, minWidth: 0 },
  wide: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  board: { flexBasis: '34%', minWidth: 108, padding: 5, borderWidth: 1, borderColor: c.rim, borderRadius: radius.lg,
    backgroundColor: c.rail, gap: 4 },
  largeBoard: { flexBasis: '23%' },
  railTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  caption: { color: c.dim, fontSize: fontSize.xs, fontWeight: '600' },
  number: { marginLeft: 5, color: c.gold, fontWeight: '800', fontSize: fontSize.lg, fontVariant: ['tabular-nums'] },
  ownRail: { flex: 1 },
  slot: { borderWidth: 1, borderRadius: 6, borderColor: c.rail, backgroundColor: c.board, gap: 4,
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  filled: { backgroundColor: c.inner },
  slotIndex: { color: c.dim, fontVariant: ['tabular-nums'], fontSize: fontSize.xs, width: 18, textAlign: 'center' },
  pieceLabel: { color: c.ink, fontSize: fontSize.sm, fontWeight: '700' },
  cursor: { borderColor: c.gold, borderStyle: 'dashed' },
  pin: { height: 4, width: 4, borderRadius: 3, backgroundColor: c.rim, marginHorizontal: 9 },
  cover: { width: 22 },
  back: { borderRadius: 5, borderWidth: 1, borderColor: c.rail, justifyContent: 'center', alignItems: 'center' },
  hidden: { backgroundColor: c.inner },
  info: { gap: 5 },
  kicker: { color: c.gold, fontSize: fontSize.sm, fontWeight: '700', letterSpacing: 1 },
  heading: { color: c.ink, fontSize: fontSize.xl, fontWeight: '800' },
  hint: { color: c.dim, fontSize: fontSize.sm, lineHeight: 20 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  noticeText: { color: c.focus, fontSize: fontSize.xs, flexShrink: 1 },
  feedback: { backgroundColor: c.rail, borderRadius: radius.md, padding: 10, borderLeftWidth: 3, borderColor: c.gold },
  feedbackText: { color: c.gold, fontWeight: '700', fontSize: fontSize.sm, lineHeight: 21 },
  palette: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  colorButton: { flexBasis: '44%', flexGrow: 1, minHeight: 68, padding: 5, gap: 3, justifyContent: 'center',
    backgroundColor: c.inner, borderColor: c.rim, borderWidth: 2, borderRadius: radius.md, alignItems: 'center' },
  check: { position: 'absolute', top: 3, right: 3 },
  button: { minHeight: 46, padding: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 4, borderRadius: radius.md, backgroundColor: c.inner, borderWidth: 1, borderColor: c.rim },
  primary: { backgroundColor: c.gold, borderColor: c.gold, minHeight: 50 },
  label: { fontSize: fontSize.sm, color: colors.white, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  primaryLabel: { color: c.rail, fontSize: fontSize.md, fontWeight: '800' },
  dim: { color: c.dim, fontSize: fontSize.xs },
  gold: { color: c.gold, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  chosen: { borderColor: c.gold, borderWidth: 2 },
  disabled: { borderColor: c.inner, backgroundColor: c.rail },
  exit: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  exitLabel: { color: c.dim, fontSize: fontSize.sm, textDecorationLine: 'underline' },
  log: { gap: spacing.sm, alignSelf: 'stretch' },
  logTitle: { fontSize: fontSize.md, fontWeight: '700', color: colors.text },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 },
  index: { color: colors.textMuted, width: 18, textAlign: 'center' },
  logText: { fontSize: fontSize.sm, color: colors.textSecondary, flexShrink: 1 },
  confirm: { backgroundColor: colors.primary, minHeight: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
