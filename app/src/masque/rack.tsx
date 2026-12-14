import React, { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Animated, Easing, PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native';
import { masqueColors as p } from '../theme';
import { DeckBack, faceUp, MaskCard, PlayingCard, Suit } from './cards';
import { useRun } from './director';
import type { Ability } from './types';
import { spread, title } from './format';
import { Line, Star, ui } from './ui';

type DragProps = {
  kind: 'mask' | 'card'; index: number; count: number; step: number; width: number; height: number;
  styleY: number; children: ReactNode; label: string; id: string; onPress: () => void;
  onLongPress?: () => void; selected: boolean; active: boolean;
};

// 点击和长按交给 Pressable。只有手指持续横移才接手拖动，松开时按最终槽位提交一次。
function Drag({ kind, index, count, step, width, height, styleY, children, label, id, onPress,
  onLongPress, selected, active }: DragProps) {
  const { shape: { rotated }, clip, blocked, speed, reorder } = useRun();
  const [dragging, drag] = useState(false);
  const [x] = useState(() => new Animated.Value(0));
  const [y] = useState(() => new Animated.Value(speed ? Math.max(18, height * .24) : styleY));
  useEffect(() => {
    if (!speed) { y.setValue(styleY); return; }
    const move = Animated.timing(y, { toValue: styleY, duration: 148 / speed,
      easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    move.start();
    return () => move.stop();
  }, [speed, styleY, y]);
  const responder = useMemo(() => {
    const delta = (dx: number, dy: number) => rotated ? dy : dx;
    const drop = () => {
      drag(false);
      x.setValue(0);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        !blocked && count > 1 && Math.abs(delta(dx, dy)) > 7,
      onPanResponderGrant: () => drag(true),
      onPanResponderMove: (_, { dx, dy }) => {
        x.setValue(Math.max(-index * step - 4, Math.min(delta(dx, dy), (count - index - 1) * step + 4)));
      },
      onPanResponderRelease: (_, { dx, dy }) => {
        drop();
        reorder(kind, index, Math.max(0, Math.min(count - 1, index + Math.round(delta(dx, dy) / step))));
      },
      onPanResponderTerminate: drop,
    });
  }, [kind, rotated, x, index, count, step, reorder, blocked]);
  return <Animated.View {...responder.panHandlers} style={{ position: 'absolute', width, height, left: step * index,
    top: 0, opacity: clip && kind === 'card' && !selected && !active ? .54 : 1, zIndex: dragging ? 50 : active ? 35 : selected ? 20 + index : index + 1,
    ...(Platform.OS === 'web' ? { touchAction: 'none' } : {}), transform: [{ translateX: x }, { translateY: y }, { scale: dragging ? 1.08 : active ? 1.035 : 1 }] }}>
    <Pressable testID={id} accessibilityRole="button" accessibilityLabel={label}
      accessibilityHint="左右拖动可换位置" accessibilityState={{ selected, disabled: blocked }}
      delayLongPress={430} onLongPress={onLongPress} onPress={onPress} disabled={blocked}
      style={({ pressed }) => [ui.fill, pressed && ui.down]}>
      <View pointerEvents="none">{children}</View>
      {active && <View pointerEvents="none" style={[StyleSheet.absoluteFill, {
        borderWidth: 3, borderColor: p.mint, borderRadius: width * .105,
      }]} />}
    </Pressable>
  </Animated.View>;
}

export function Hand() {
  const { r, c, shape, clip, picks, toggle, open, preview } = useRun();
  const { area, u, lower, cardH } = shape;
  const h = Math.min(cardH, Math.floor((area - u(54) - u(5) * 7) / (8 * .704)));
  const active = clip?.receipt.events[clip.step]?.card;
  const selected = clip?.receipt ?? preview;
  const width = Math.floor(h * .704);
  const line = spread(area - 2 * u(24), width, r.hand.length, u(9));
  return <View style={[ui.center, { height: lower, width: area }]}>
    <View style={{ width: line.width, height: h, top: (lower - h) * .15 }}>
      {r.hand.map((card, i) => {
        const chosen = picks.includes(card.id);
        const mark = card.mark && c.marks[card.mark][0];
        return <Drag key={card.id} index={i} kind="card" count={r.hand.length} width={width} height={h}
          id={'masque-card-' + card.id} label={title(c, card)} step={line.step} selected={chosen}
          onPress={() => toggle(card.id)} onLongPress={() => open({ card: card.id })} active={active === card.id}
          styleY={chosen ? -Math.round(h * .112) : 0}>
          <PlayingCard card={card} h={h} rank={c.ranks[card.rank]} mark={mark}
            chosen={chosen} counts={selected?.cards.includes(card.id)} active={active === card.id}
            sealed={r.sealed.includes(card.id)} />
        </Drag>;
      })}
    </View>
  </View>;
}

function TurningCard({ face, night, speed, ...props }: Omit<React.ComponentProps<typeof MaskCard>, 'a'> & {
  face: Ability; night: boolean; speed: number;
}) {
  const [turn] = useState(() => new Animated.Value(night ? 1 : 0));
  useEffect(() => {
    const toValue = night ? 1 : 0;
    if (!speed) {
      turn.setValue(toValue);
      return;
    }
    const move = Animated.timing(turn, { toValue, duration: 390 / speed, easing: Easing.inOut(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web' });
    move.start();
    return () => move.stop();
  }, [night, speed, turn]);
  const back = face.reverse;
  if (!back || !speed) return <MaskCard a={faceUp(face, night)} {...props} />;
  return <View style={{ height: props.h, width: Math.round(props.h * .76) }} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants">
    {[face, back].map((a, side) => <Animated.View key={a.art} style={[StyleSheet.absoluteFill, {
      opacity: turn.interpolate({ inputRange: [0, .499, .501, 1], outputRange: side ? [0, 0, 1, 1] : [1, 1, 0, 0] }),
      transform: [{ perspective: 700 }, { rotateY: turn.interpolate({ inputRange: [0, 1],
        outputRange: side ? ['-180deg', '0deg'] : ['0deg', '180deg'] }) }],
    }]}><MaskCard a={a} {...props} /></Animated.View>)}
  </View>;
}

export function Company({ h, max }: { h: number; max: number }) {
  const { c, r, clip, lead, open, speed, shape: { u } } = useRun();
  const width = Math.round(h * .76), line = spread(max, width, r.seats, u(11));
  const current = clip?.receipt.events[clip.step]?.key;
  return <View style={{ width: line.width, height: h }}>
    {Array.from({ length: r.seats }, (_, i) => {
      const mask = r.masks[i];
      if (!mask) return <Pressable key={i} accessibilityRole="button" accessibilityLabel="浏览戏面图鉴"
        onPress={() => open('album')}
        style={[s.vacant, ui.center, { width, height: h, left: line.step * i, borderRadius: width * .10 }]}>
        <View style={[ui.center, { width: width * .47, height: width * .47, borderColor: p.dim,
          borderWidth: 1, borderRadius: width }]}>
          <Star color={p.pale} size={width * .25} />
        </View>
      </Pressable>;
      const a = faceUp(c.masks[mask.key], mask.night);
      return <Drag key={mask.key} kind="mask" index={i} step={line.step} width={width} height={h}
        label={a.name + '，' + a.text + (mask.flip ? '，可翻面' : '')} id={'masque-mask-' + mask.key} count={r.masks.length}
        active={current === mask.key} styleY={current === mask.key ? -3 : 0} selected={lead === mask.key}
        onPress={() => open({ mask: mask.key })}>
        {c.masks[mask.key].reverse
          ? <TurningCard h={h} face={c.masks[mask.key]} night={!!mask.night} speed={speed}
              foil={mask.foil} chosen={lead === mask.key} active={current === mask.key} />
          : <MaskCard h={h} a={a} foil={mask.foil} chosen={lead === mask.key} active={current === mask.key} />}
      </Drag>;
    })}
  </View>;
}

export function Rack() {
  const { c, r, open, shape: { area, row, u, maskH } } = useRun();
  const side = Math.min(area * .19, u(139));
  const text = u(14, 11);
  return <View style={[ui.row, { width: area, height: row, justifyContent: 'space-around' }]}>
    <Pressable style={[ui.outline, ui.center, { width: side, height: maskH, gap: u(5, 1) }]}
      onPress={() => open('light')} testID="masque-lamp" accessibilityRole="button"
      accessibilityLabel={'脚灯' + (c.suits[r.lamp] ?? '熄灭') + '，回声 ' + r.charge}>
      <View style={[ui.row, { gap: u(6) }]}>
        {r.lamp >= 0 && <Suit suit={r.lamp} size={u(24, 12)} />}
        <Line color={p.gold} size={text}>{r.lamp < 0 ? '脚灯已熄' : c.suits[r.lamp] + '灯'}</Line>
      </View>
      <View style={[ui.row, { gap: u(4) }]}>
        <Line size={text} color={p.pale}>回声</Line>
        {Array.from({ length: c.rules.charge }, (_, i) => <Star key={i} size={u(14, 9)}
          color={i < r.charge ? p.gold : p.sea} />)}
      </View>
      {maskH >= 80 && <Line size={u(12, 11)} color={p.mint}>点戏面选领演</Line>}
    </Pressable>
    <Company h={maskH} max={area - 2 * side - 30} />
    <Pressable style={[ui.row, ui.center, ui.outline, { width: side, height: maskH, gap: u(6) }]}
      onPress={() => open('deck')} testID="masque-deck" accessibilityRole="button"
      accessibilityLabel={'查看牌库，剩余 ' + r.remaining.length + ' 张'}>
      <DeckBack h={maskH * .85} />
      <View style={ui.center}>
        <Line size={text} color={p.pale}>牌库</Line>
        <Line size={u(19, 14)} color={p.gold}>{r.remaining.length}</Line>
        <Line size={u(12, 10)} color={p.pale}>共 {r.deck.length}</Line>
      </View>
    </Pressable>
  </View>;
}

const s = StyleSheet.create({
  vacant: { position: 'absolute', top: 0, borderWidth: 1.5, borderColor: p.dim, backgroundColor: p.shade,
    opacity: .57 },
});
