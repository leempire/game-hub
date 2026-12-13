import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isleColors as c } from './theme';
import { Island, badgeTone, Sprite, Stars, StatStrip } from './IslePackArt';
import { offset, opLabel, opposite, opponentSlot, position, queue, size, targets } from './islePack';
import type { Badge, Focus, Frame, PackView, Report, Side, Sides, Step } from './islePack';

export function Score({
  side,
  names,
  scores,
  title,
  subtitle,
  status,
  tight,
  badges,
}: {
  side: Side;
  names: Sides<string>;
  scores: Sides<number>;
  title: string;
  subtitle: string;
  status: Sides<string>;
  tight: boolean;
  badges?: Partial<Sides<Badge | null>>;
}) {
  function banner(team: Side) {
    const mine = side === team;
    const badge = badges?.[team];
    return (
      <View
        style={[
          s.team,
          { backgroundColor: mine ? c.navy : c.berry, borderColor: badgeTone(badge?.theme) },
          !mine && s.flip,
        ]}
      >
        <View style={s.name}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.25} style={[s.captain, !mine && s.right]}>
            {names[team]}
          </Text>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={[
              s.status,
              { color: mine ? c.mint : c.cream },
              tight && !!badge && s.compactStatus,
              !mine && s.right,
            ]}
          >
            {status[team]}
            {badge ? (tight ? '·' : ' · ') + badge.title : ''}
          </Text>
        </View>
        <Text style={[s.score, { fontSize: tight ? 18 : 23 }]}>{scores[team]}</Text>
      </View>
    );
  }
  return (
    <View style={s.top}>
      {banner(side)}
      <View style={s.round}>
        <Text maxFontSizeMultiplier={1.3} style={s.number}>
          {title}
        </Text>
        <Text maxFontSizeMultiplier={1.2} style={s.limit}>
          {subtitle}
        </Text>
      </View>
      {banner(opposite(side))}
    </View>
  );
}

type DraftProps = {
  game: PackView;
  width: number;
  height: number;
  focus: Focus | null;
  tap: (index: number, rival: boolean) => void;
  rival: boolean;
  toggle: () => void;
};

export function DraftField({ game: g, width, height, focus, tap, rival, toggle }: DraftProps) {
  const other = opposite(g.side);
  const start = offset(other);
  const cells = rival && g.last ? g.last.lineup.slice(start, start + size) : g.team;
  const spot = rival && g.last ? g.last.anchors[start / size] : g.anchor;
  const flag = rival && g.last ? g.last.flag : g.flag;
  const cell = (width - 12) / size;
  const art = Math.floor(Math.min(cell - 3, height - 119, 128));
  const enabled = !rival && !!focus && focus.from !== 'rival';
  return (
    <View testID="isle-field" style={{ width, height }}>
      <View style={s.lineHead}>
        <View style={s.lineCaption}>
          <Ionicons name="arrow-forward" size={16} color={c.goldLight} />
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={s.lineTitle}>
            {rival ? '对方上轮' : '我的队伍'} · 从左到右
          </Text>
        </View>
        {g.last && (
          <Pressable onPress={toggle} testID="isle-rival" accessibilityRole="button" style={s.viewOther}>
            <Ionicons name={rival ? 'return-down-back' : 'eye-outline'} size={17} color={c.navy} />
            <Text style={s.otherText}>{rival ? '返回我方' : '看对手'}</Text>
          </Pressable>
        )}
      </View>
      <View style={s.line} testID="isle-line">
        {cells.map((unit, index) => {
          const selected = focus?.from === (rival ? 'rival' : 'team') && focus.index === index;
          const options = enabled ? targets(g.legal, focus, index) : [];
          const action = options.find(m => m.op === 'merge') ?? options[0];
          const label = action ? opLabel[action.op] : '';
          const held = index === spot && !!unit;
          const detail = unit
            ? unit.name + ' ' + unit.stars + ' 星，攻击 ' + unit.attack + '，生命 ' + unit.health
            : '空位';
          return (
            <Pressable
              key={index}
              testID={(rival ? 'isle-rival-' : 'isle-slot-') + index}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={
                position(index) + '，' + detail + (held ? '，持旗' : '') + (label ? '，' + label : '')
              }
              onPress={() => tap(index, rival)}
              disabled={rival && !unit}
              style={({ pressed }) => [
                s.home,
                { width: cell },
                selected && s.selected,
                !!action && s.target,
                pressed && s.pressed,
              ]}
            >
              <View style={s.numberBar}>
                {label ? (
                  <Text
                    numberOfLines={1}
                    style={[s.targetText, action.op === 'replace' && { backgroundColor: c.wood }]}
                  >
                    {label}
                  </Text>
                ) : (
                  <Text style={[s.slot, held && s.held]}>{index + 1}</Text>
                )}
                {held && <Sprite id={flag} size={22} />}
              </View>
              <View style={[s.habitat, { height: art + 14, width: cell - 1 }]}>
                <Island flagged={held} fog={!unit} />
                {unit ? (
                  <>
                    <Sprite id={unit.key} size={art} flip={rival} />
                    <View style={s.stars}>
                      <Stars count={unit.stars} />
                    </View>
                    {unit.charm && (
                      <View style={s.charm}>
                        <Sprite id={unit.charm} size={18} />
                      </View>
                    )}
                  </>
                ) : (
                  <View style={[s.empty, action && s.good]}>
                    <Ionicons name="add" color={action ? c.light : c.blue} size={22} />
                  </View>
                )}
              </View>
              <View style={s.labelBlock}>
                {unit ? (
                  <>
                    <StatStrip attack={unit.attack} health={unit.health} small={cell < 85} />
                    <Text style={s.petName} maxFontSizeMultiplier={1.2} numberOfLines={1}>
                      {unit.name}
                    </Text>
                  </>
                ) : (
                  <Text numberOfLines={1} style={s.emptyText}>
                    {index === 0 ? '队首' : index === size - 1 ? '队尾' : '空位'}
                  </Text>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

type DuelProps = {
  side: Side;
  report: Report;
  width: number;
  height: number;
  index: number;
  duration: number;
  animate: boolean;
};

function change(from?: Frame | null, now?: Frame | null) {
  if (!from || !now || now[3] !== from[3]) return '';
  const diff = (n: number) => (n > 0 ? '+' + n : String(n));
  if (now[1] !== from[1]) return diff(now[1] - from[1]);
  if (now[2] !== from[2]) return '盾' + diff(now[2] - from[2]);
  if (now[0] !== from[0]) return '攻' + diff(now[0] - from[0]);
  return '';
}

// 队首在岛桥相遇，越靠后的伙伴离镜头越远。补位、冲刺与受击共用一条时间轴。
function point(index: number, width: number, height: number, mine: boolean) {
  const x = [0.352, 0.195, 0.133, 0.092, 0.061][index];
  const y = [0.595, 0.489, 0.38, 0.278, 0.186][index];
  const size = Math.floor(Math.min(width * 0.26, height * 0.435, 190) * [1, 0.6, 0.51, 0.44, 0.38][index]);
  return { x: width * (mine ? x : 1 - x), y: height * y, size };
}

function motion(
  index: number,
  before: number,
  mine: boolean,
  slot: number,
  step: Step,
  w: number,
  h: number,
  value: Animated.Value,
) {
  const to = point(index, w, h, mine);
  const from = point(before === -1 ? index : before, w, h, mine);
  const direction = mine ? 1 : -1;
  const strike = opponentSlot(step, slot) != null;
  const attack = strike ? direction * (w * 0.148 - to.size * 0.36) : 0;
  const hit = step.targets.includes(slot) && ['clash', 'spark'].includes(step.kind);
  const summon = step.kind === 'summon' && step.targets.includes(slot);
  const arc = strike ? Math.min(h * 0.12, 28) : step.sources.includes(slot) ? 6 : 0;
  const t = [0, 0.1, 0.22, 0.34, 0.46, 0.55, 0.68, 0.84, 1];
  const reach = [0, -0.04, 0.26, 0.72, 1, 0.96, 0.63, 0.21, 0];
  const approach = t.map(v => Math.pow(Math.max(0, 1 - v * 1.7), 2));
  const dx = value.interpolate({
    inputRange: t,
    outputRange: reach.map(
      (p, i) => (from.x - to.x) * approach[i] + attack * p + (hit && i === 5 ? -direction * 5 : 0),
    ),
  });
  const dy = value.interpolate({
    inputRange: t,
    outputRange: t.map((v, i) => (from.y - to.y) * approach[i] - 4 * arc * v * (1 - v)),
  });
  const scale = value.interpolate({
    inputRange: t,
    outputRange: approach.map((p, i) =>
      summon ? [0.12, 0.35, 0.64, 0.94, 1.1, 1.08, 1.02, 1, 1][i] : 1 + (from.size / to.size - 1) * p,
    ),
  });
  return {
    left: to.x - to.size / 2,
    top: to.y - to.size / 2,
    width: to.size,
    height: to.size,
    zIndex: size - index,
    transform: [{ translateX: dx }, { translateY: dy }, { scale }],
  };
}

export function BattleField({ side, report, width, height, index, duration, animate }: DuelProps) {
  const [progress] = useState(() => new Animated.Value(1));
  const step = report.steps[index];
  const previous = report.steps[index - 1];
  useEffect(() => {
    if (!animate) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: duration * 0.82,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [progress, index, animate, duration]);
  const fade = progress.interpolate({ inputRange: [0, 0.5, 0.94, 1], outputRange: [1, 1, 0.12, 0.12] });
  const rise = progress.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0, -16] });
  const show = progress.interpolate({ inputRange: [0, 0.35, 0.45, 1], outputRange: [0, 0, 1, 1] });
  function draw(team: Side) {
    const mine = team === side;
    const order = queue(team, step, previous);
    const before = previous ? queue(team, previous, report.steps[index - 2]) : order;
    const combo = step.chain[offset(team) / size];
    return (
      <React.Fragment key={team}>
        {combo >= 2 && (
          <View
            testID={'isle-combo-' + team}
            style={[s.combo, mine ? { right: '51%' } : { left: '51%', backgroundColor: c.berry }]}
          >
            <Text style={s.comboText}>{combo} 连携</Text>
          </View>
        )}
        {order.map((slot, i) => {
          const pet = report.lineup[slot];
          const frame = step.state[slot]!;
          const id = frame[3] ?? pet?.key;
          if (!id) return null;
          const delta = change(previous?.state[slot], frame);
          const active = step.targets.includes(slot) || step.sources.includes(slot);
          const shift = motion(i, before.indexOf(slot), mine, slot, step, width, height, progress);
          const name = frame[3] ? (report.summons?.[frame[3]] ?? '召唤物') : pet!.name;
          const anchored = !frame[3] && slot % size === report.anchors[offset(team) / size];
          const label = name + '，攻击 ' + frame[0] + '，生命 ' + frame[1] + '，护盾 ' + frame[2];
          return (
            <Animated.View
              key={slot}
              testID={'isle-fighter-' + slot}
              style={[s.fighter, shift]}
              accessible
              accessibilityLabel={label}
            >
              {i > 0 && (
                <View style={s.perch}>
                  <Island flagged={anchored} />
                </View>
              )}
              <Animated.View style={[s.body, !frame[1] && { opacity: fade }]}>
                {active && <View style={[s.aura, step.kind === 'clash' && s.hit]} />}
                <Sprite id={id} size={shift.width} flip={!mine} />
                {!!frame[2] && (
                  <View style={s.shield}>
                    <Ionicons name="shield" size={10} color={c.light} />
                    <Text style={s.shieldValue}>{frame[2]}</Text>
                  </View>
                )}
                {anchored && (
                  <View style={[s.flag, mine ? { left: 0 } : { right: 0 }]}>
                    <Sprite id={report.flag} size={Math.min(24, shift.width * 0.46)} />
                  </View>
                )}
                {i === 0 && (
                  <View style={s.combatStats}>
                    <StatStrip attack={frame[0]} health={frame[1]} small={height < 245} />
                    <Text style={[s.namePlate, !mine && { backgroundColor: c.berry }]} numberOfLines={1}>
                      {name}
                    </Text>
                  </View>
                )}
              </Animated.View>
              {!!delta && (
                <Animated.View
                  style={[
                    s.float,
                    i > 0 && { [mine ? 'left' : 'right']: shift.width * 0.68, top: -4 },
                    {
                      opacity: show,
                      transform: [{ translateY: rise }],
                      backgroundColor: delta.includes('-') ? c.red : c.teal,
                    },
                  ]}
                >
                  <Text style={s.delta} numberOfLines={1} maxFontSizeMultiplier={1.08}>
                    {delta}
                  </Text>
                </Animated.View>
              )}
            </Animated.View>
          );
        })}
      </React.Fragment>
    );
  }
  return (
    <View testID="isle-battle-field" style={{ width, height }} pointerEvents="none">
      <View style={[s.coast, { left: 0 }]}>
        <Island flagged />
      </View>
      <View style={[s.coast, { right: 0 }]}>
        <Island />
      </View>
      {draw(side)}
      {draw(opposite(side))}
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3, marginHorizontal: 3, gap: 4 },
  team: {
    flex: 1,
    minWidth: 0,
    borderRadius: 15,
    borderColor: c.light,
    borderWidth: 1.5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  flip: { flexDirection: 'row-reverse' },
  name: { flex: 1, minWidth: 0 },
  captain: { color: c.light, fontSize: 14, fontWeight: '800' },
  right: { textAlign: 'right' },
  status: { fontSize: 11, fontWeight: '700' },
  compactStatus: { fontSize: 10 },
  score: { fontWeight: '900', fontVariant: ['tabular-nums'], color: c.goldLight },
  round: {
    backgroundColor: c.paper,
    borderWidth: 2,
    borderColor: c.gold,
    borderRadius: 15,
    paddingHorizontal: 7,
    paddingVertical: 3,
    alignItems: 'center',
  },
  number: { color: c.ink, fontSize: 14, fontWeight: '900' },
  limit: { fontWeight: '700', fontSize: 11, color: c.wood },

  lineHead: {
    flexDirection: 'row',
    height: 40,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  lineCaption: {
    gap: 4,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.dim,
    borderRadius: 11,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  lineTitle: { fontSize: 12, color: c.light, fontWeight: '800' },
  viewOther: {
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 74,
    height: 40,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: c.tint,
  },
  otherText: { fontSize: 12, fontWeight: '800', color: c.navy },
  line: { flex: 1, flexDirection: 'row', paddingHorizontal: 6, alignItems: 'center' },
  home: {
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: c.clear,
  },
  habitat: { alignItems: 'center', justifyContent: 'center' },
  numberBar: { height: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 1 },
  slot: {
    fontSize: 12,
    minWidth: 18,
    paddingVertical: 1,
    textAlign: 'center',
    fontWeight: '900',
    color: c.light,
    backgroundColor: c.dim,
    borderRadius: 9,
    overflow: 'hidden',
  },
  held: { color: c.bark, backgroundColor: c.gold },
  empty: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: c.slate,
    backgroundColor: c.mist,
  },
  good: { backgroundColor: c.sea, borderColor: c.light },
  labelBlock: { height: 38, alignItems: 'center', gap: 1 },
  petName: {
    backgroundColor: c.dim,
    color: c.light,
    overflow: 'hidden',
    paddingHorizontal: 5,
    paddingVertical: 1,
    fontWeight: '700',
    fontSize: 11,
    borderRadius: 8,
  },
  emptyText: {
    backgroundColor: c.mist,
    color: c.navy,
    fontSize: 11,
    fontWeight: '700',
    borderRadius: 8,
    paddingHorizontal: 5,
    overflow: 'hidden',
  },
  selected: { borderColor: c.brass, backgroundColor: c.sun },
  target: { borderColor: c.sea, backgroundColor: c.mist, borderStyle: 'dashed' },
  targetText: {
    fontSize: 12,
    color: c.light,
    fontWeight: '800',
    backgroundColor: c.teal,
    borderRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  stars: { position: 'absolute', top: -2 },
  charm: { position: 'absolute', bottom: 1, right: 0, borderRadius: 12, backgroundColor: c.cream },
  pressed: { opacity: 0.72 },
  combo: {
    position: 'absolute',
    top: '7%',
    borderRadius: 15,
    backgroundColor: c.navy,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  comboText: { fontSize: 15, color: c.goldLight, fontWeight: '900', fontVariant: ['tabular-nums'] },
  coast: { position: 'absolute', bottom: '3%', width: '50%', height: '84%' },
  fighter: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  body: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  shield: {
    position: 'absolute',
    top: -5,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.blue,
    paddingHorizontal: 3,
    borderRadius: 9,
    gap: 1,
  },
  shieldValue: { fontSize: 11, fontWeight: '900', color: c.light },
  flag: { position: 'absolute', bottom: 0 },
  combatStats: { position: 'absolute', top: '94%', alignItems: 'center', gap: 2 },
  namePlate: {
    fontSize: 11,
    color: c.light,
    backgroundColor: c.navy,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
    fontWeight: '800',
    overflow: 'hidden',
  },
  aura: {
    position: 'absolute',
    left: '-5%',
    top: '-5%',
    width: '110%',
    height: '110%',
    borderRadius: 200,
    backgroundColor: c.sun,
    borderWidth: 1.5,
    borderColor: c.goldLight,
  },
  hit: { borderColor: c.light, backgroundColor: c.mist },
  perch: { position: 'absolute', width: '110%', height: '100%', top: '13%', opacity: 0.94 },
  float: {
    position: 'absolute',
    top: '-8%',
    minWidth: 42,
    alignItems: 'center',
    zIndex: 15,
    borderRadius: 11,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  delta: { fontVariant: ['tabular-nums'], fontSize: 13, fontWeight: '900', color: c.light },
});
