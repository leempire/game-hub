import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isleColors as c } from './theme';
import { Island, Mist, Sprite, Stars, StatStrip } from './IslePackArt';
import {
  laneLabel,
  offset,
  opLabel,
  opposite,
  opponentSlot,
  position,
  roleLabel,
  rowSlots,
  targets,
} from './islePack';
import type { Focus, Frame, PackView, Pet, Report, Side, Sides, Step } from './islePack';

export function Score({
  side,
  names,
  scores,
  title,
  subtitle,
  status,
  tight,
}: {
  side: Side;
  names: Sides<string>;
  scores: Sides<number>;
  title: string;
  subtitle: string;
  status: Sides<string>;
  tight: boolean;
}) {
  function banner(team: Side) {
    const mine = side === team;
    return (
      <View style={[s.team, { backgroundColor: mine ? c.navy : c.berry }, !mine && s.flip]}>
        <View style={s.name}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.25} style={[s.captain, !mine && s.right]}>
            {names[team]}
          </Text>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={[s.status, { color: mine ? c.mint : c.cream }, !mine && s.right]}
          >
            {status[team]}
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

type Ground = {
  width: number;
  height: number;
  flag: string;
  historicFlag?: string;
  lanes: (number | null)[];
  first?: number;
};
function grid(w: number, h: number) {
  const gap = w < 370 ? 42 : 52;
  const half = (w - gap) / 2,
    row = h / 2;
  const slot = half / 2;
  const size = Math.floor(Math.min(148, row * 0.71, slot * 0.98));
  return { gap, half, row, slot, size };
}

function Landscape({ width, height, lanes, flag, historicFlag, first }: Ground) {
  const { gap, half, row } = grid(width, height);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {[0, 1].map(lane => (
        <View key={lane} style={[s.lane, { height: row }]}>
          <View style={{ width: half }}>
            <Island flagged={lanes[0] === lane} />
          </View>
          <View style={[s.middle, { width: gap }]}>
            {lanes.includes(lane) && (
              <View style={s.flags}>
                {lanes.map((on, i) => (
                  <View key={i} style={s.flag}>
                    {on === lane && (
                      <Sprite id={i === 1 && historicFlag ? historicFlag : flag} size={gap / 2} flip={!!i} />
                    )}
                  </View>
                ))}
              </View>
            )}
            <Text
              maxFontSizeMultiplier={1.15}
              style={[s.label, (lanes[0] === lane || (!historicFlag && lanes[1] === lane)) && s.on]}
            >
              {laneLabel(lane)}
            </Text>
            {first === lane && (
              <Text maxFontSizeMultiplier={1.15} style={s.lead}>
                先战
              </Text>
            )}
          </View>
          <View style={{ width: half }}>
            <Island flagged={lanes[1] === lane} fog={lanes[1] === null} />
          </View>
        </View>
      ))}
    </View>
  );
}

function Portrait({ pet, size, flip, frame }: { pet: Pet; size: number; flip?: boolean; frame?: Frame }) {
  const shield = frame?.[2] ?? 0;
  return (
    <View pointerEvents="none" style={s.portrait}>
      <Sprite id={pet.key} size={size} flip={flip} />
      <View style={s.stars}>
        <Stars count={pet.stars} />
      </View>
      <View style={s.reading}>
        <StatStrip small={size < 78} attack={frame?.[0] ?? pet.attack} health={frame?.[1] ?? pet.health} />
      </View>
      {pet.charm && (
        <View style={s.charm}>
          <Sprite id={pet.charm} size={size < 77 ? 17 : 23} />
        </View>
      )}
      {shield > 0 && (
        <View style={s.shield}>
          <Ionicons name="shield" size={11} color={c.light} />
          <Text style={s.shieldText}>{shield}</Text>
        </View>
      )}
    </View>
  );
}

type DraftProps = {
  width: number;
  height: number;
  game: PackView;
  focus: Focus | null;
  tap: (slot: number, rival: boolean) => void;
};

export function DraftField({ game, width, height, focus, tap }: DraftProps) {
  const { half, row, slot, size, gap } = grid(width, height);
  const rival = offset(opposite(game.side));
  const before = game.last;
  const historic = before?.lanes[rival / 4] ?? null;
  function square(index: number, peer: boolean) {
    const unit = peer ? before?.lineup[rival + index] : game.team[index];
    const selected = focus?.from === (peer ? 'rival' : 'team') && focus.index === index;
    const moves = peer ? [] : targets(game.legal, focus, index);
    const action = moves.find(m => m.op === 'merge') ?? moves[0];
    const hint =
      action && (action.op === 'replace' ? '换将 ' + game.team[index]?.replace_cost : opLabel[action.op]);
    const role = roleLabel(index);
    const stats = unit
      ? unit.name + '，' + unit.stars + ' 星，攻击 ' + unit.attack + '，生命 ' + unit.health
      : '空位';
    return (
      <Pressable
        key={index}
        accessibilityRole="button"
        aria-pressed={selected}
        accessibilityState={{ selected, disabled: !!(peer && !unit) }}
        testID={(peer ? 'isle-rival-' : 'isle-slot-') + index}
        onPress={() => tap(index, peer)}
        disabled={peer && !unit}
        accessibilityLabel={
          (peer ? '对手上轮' : '我方') + position(index) + '，' + stats + (hint ? '，' + hint : '')
        }
        style={({ pressed }) => [s.square, { width: slot, height: row }, pressed && s.pressed]}
      >
        {(selected || action) && (
          <View
            style={[
              s.ring,
              row > 120 && s.largeRing,
              selected ? s.chosen : action?.op === 'replace' ? s.caution : s.valid,
            ]}
          />
        )}
        {unit ? (
          <Portrait pet={unit} size={size} flip={peer} />
        ) : (
          <View style={s.vacant}>
            <View style={[s.cross, action && s.ready]}>
              <Ionicons
                name={peer ? 'remove' : 'add'}
                size={size < 60 ? 17 : 22}
                color={action ? c.light : c.teal}
              />
            </View>
            <Text
              maxFontSizeMultiplier={1.18}
              style={[s.role, !!hint && { backgroundColor: c.teal, color: c.light }]}
            >
              {role}
            </Text>
          </View>
        )}
        {!!hint && (unit || row > 103) && (
          <Text
            style={[s.target, row > 120 && { top: '8%' }, action.op === 'replace' && s.replace]}
            maxFontSizeMultiplier={1.2}
          >
            {hint}
          </Text>
        )}
      </Pressable>
    );
  }
  return (
    <View testID="isle-field" style={{ width, height }}>
      <Landscape
        width={width}
        height={height}
        flag={game.flag}
        historicFlag={before?.flag}
        lanes={[game.lane, historic]}
        first={game.first_lane}
      />
      {[0, 1].map(lane => (
        <View key={lane} style={[s.lane, { height: row }]}>
          {square(lane * 2 + 1, false)}
          {square(lane * 2, false)}
          <View style={{ width: gap }} />
          {before ? (
            <>
              {square(lane * 2, true)}
              {square(lane * 2 + 1, true)}
            </>
          ) : (
            <View style={[s.cover, { width: half }]}>
              <Mist size={Math.min(row * 0.77, half * 0.66)} />
            </View>
          )}
        </View>
      ))}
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
  if (!from || !now) return '';
  const diff = (n: number) => (n > 0 ? '+' + n : String(n));
  if (now[1] !== from[1]) return diff(now[1] - from[1]);
  if (now[2] !== from[2]) return '盾' + diff(now[2] - from[2]);
  if (now[0] !== from[0]) return '攻' + diff(now[0] - from[0]);
  return '';
}

function motion(side: Side, slot: number, step: Step, w: number, h: number, value: Animated.Value) {
  const { half, row, gap, slot: cell } = grid(w, h);
  const lane = Math.floor((slot % 4) / 2);
  const col = rowSlots(side, lane).indexOf(slot);
  const x = col * cell + (col >= 2 ? gap : 0);
  const target = opponentSlot(step, slot);
  const direction = col < 2 ? 1 : -1;
  const contact = half + gap / 2 - cell / 2 - direction * cell * 0.35 - x;
  const dx = target != null ? contact : 0;
  const dy = target != null ? (Math.floor((target % 4) / 2) - lane) * row * 0.5 : 0;
  const hit = step.targets.includes(slot) && (step.kind === 'clash' || step.kind === 'spark');
  // 两只出击伙伴沿抛物线在两路之间碰面。支援者留在原位。
  const arc = target != null ? Math.min(row * 0.19, 26) : step.sources.includes(slot) ? 6 : 0;
  const t = [0, 0.1, 0.22, 0.34, 0.46, 0.55, 0.68, 0.84, 1];
  const distance = [0, -0.04, 0.26, 0.72, 1, 0.96, 0.63, 0.21, 0];
  const X = value.interpolate({
    inputRange: t,
    outputRange: distance.map((p, i) => dx * p + (hit && i === 5 ? -direction * 4 : 0)),
  });
  const Y = value.interpolate({
    inputRange: t,
    outputRange: distance.map((p, i) => dy * p - arc * 4 * t[i] * (1 - t[i])),
  });
  return {
    left: x,
    top: row * lane,
    width: cell,
    height: row,
    zIndex: target != null ? 5 : 1,
    transform: [{ translateX: X }, { translateY: Y }],
  };
}

export function BattleField({ side, report, width, height, index, duration, animate }: DuelProps) {
  const { size } = grid(width, height);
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
  return (
    <View testID="isle-battle-field" style={{ width, height }}>
      <Landscape
        width={width}
        height={height}
        flag={report.flag}
        lanes={side === 'black' ? report.lanes : [...report.lanes].reverse()}
      />
      {report.lineup.map((pet, i) => {
        const frame = step.state[i];
        if (!pet || !frame) return null;
        const prior = previous?.state[i];
        const delta = change(prior, frame);
        const active = step.sources.includes(i) || step.targets.includes(i);
        const dead = !frame[1];
        if (dead && !prior?.[1] && !active) return null;
        const label = pet.name + '，攻击 ' + frame[0] + '，生命 ' + frame[1] + '，护盾 ' + frame[2];
        return (
          <Animated.View
            key={i}
            style={[s.combatant, motion(side, i, step, width, height, progress)]}
            accessible
            accessibilityLabel={label}
          >
            <Animated.View style={[s.body, dead && { opacity: fade }]}>
              {active && <View style={[s.aura, step.kind === 'clash' && s.hit]} />}
              <Portrait pet={pet} size={size} flip={i < offset(side) || i >= offset(side) + 4} frame={frame} />
            </Animated.View>
            {!!delta && (
              <Animated.View
                style={[
                  s.float,
                  { opacity: show, transform: [{ translateY: rise }] },
                  { backgroundColor: delta.includes('-') ? c.red : c.teal },
                ]}
              >
                <Text maxFontSizeMultiplier={1.15} style={s.delta}>
                  {delta}
                </Text>
              </Animated.View>
            )}
          </Animated.View>
        );
      })}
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
  lane: { flexDirection: 'row' },
  middle: { alignItems: 'center', justifyContent: 'center', gap: 3 },
  flags: { flexDirection: 'row', marginBottom: -3 },
  flag: { flex: 1, alignItems: 'center' },
  label: {
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '900',
    borderRadius: 8,
    backgroundColor: c.dim,
    color: c.light,
    paddingHorizontal: 5,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  on: { backgroundColor: c.gold, color: c.bark },
  lead: {
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: c.tint,
    borderRadius: 6,
    paddingHorizontal: 4,
    color: c.navy,
    overflow: 'hidden',
  },
  square: { justifyContent: 'center', alignItems: 'center' },
  pressed: { opacity: 0.72 },
  ring: { position: 'absolute', left: 1, top: 1, right: 1, bottom: 3, borderRadius: 16, borderWidth: 2 },
  largeRing: { top: '8%', bottom: '12%' },
  chosen: { backgroundColor: c.sun, borderColor: c.brass },
  valid: { backgroundColor: c.mist, borderColor: c.teal, borderStyle: 'dashed' },
  caution: { backgroundColor: c.mist, borderColor: c.wood },
  portrait: { alignItems: 'center', justifyContent: 'center', position: 'relative', marginBottom: '9%' },
  stars: { position: 'absolute', top: -7, alignSelf: 'center' },
  reading: { position: 'absolute', bottom: -12 },
  charm: {
    backgroundColor: c.cream,
    borderWidth: 1,
    borderColor: c.brass,
    borderRadius: 20,
    right: -2,
    top: 2,
    position: 'absolute',
  },
  shield: {
    position: 'absolute',
    bottom: 8,
    right: 0,
    borderWidth: 1,
    borderColor: c.light,
    borderRadius: 9,
    backgroundColor: c.blue,
    paddingHorizontal: 3,
    flexDirection: 'row',
    alignItems: 'center',
  },
  shieldText: { fontWeight: '800', fontSize: 12, color: c.light },
  vacant: { alignItems: 'center', gap: 2, marginBottom: '9%' },
  cross: {
    width: 29,
    height: 29,
    borderRadius: 15,
    borderColor: c.teal,
    borderStyle: 'dashed',
    borderWidth: 1.6,
    backgroundColor: c.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ready: { backgroundColor: c.sea, borderColor: c.light, borderStyle: 'solid' },
  role: {
    color: c.navy,
    backgroundColor: c.tint,
    fontWeight: '800',
    fontSize: 12,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 7,
    overflow: 'hidden',
  },
  target: {
    position: 'absolute',
    top: 1,
    backgroundColor: c.teal,
    color: c.light,
    borderRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 2,
    fontWeight: '800',
    fontSize: 12,
    overflow: 'hidden',
  },
  replace: { backgroundColor: c.wood },
  cover: { alignItems: 'center', justifyContent: 'center', paddingBottom: 8 },
  combatant: { position: 'absolute', justifyContent: 'center', alignItems: 'center' },
  body: { justifyContent: 'center', alignItems: 'center', height: '100%', width: '100%' },
  aura: {
    width: '90%',
    aspectRatio: 1,
    borderRadius: 150,
    borderWidth: 2,
    borderColor: c.light,
    backgroundColor: c.sun,
    position: 'absolute',
  },
  hit: { borderColor: c.gold },
  float: {
    position: 'absolute',
    alignSelf: 'center',
    top: '20%',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 12,
    borderColor: c.light,
    borderWidth: 1.5,
  },
  delta: { fontSize: 17, color: c.light, fontWeight: '900' },
});
