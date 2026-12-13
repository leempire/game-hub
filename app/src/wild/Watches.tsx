import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { wildColors as c } from '../theme';
import { meters } from '../ridge/world';
import { Key, s, type Glyph, type Layout } from './ui';
import { timeOfDay, marked } from './cycle';

export const faces: Glyph[] = [
  'sunny-outline',
  'partly-sunny-outline',
  'moon-outline',
  'cloudy-night-outline',
];

export function WatchKey({ game, state }: Pick<Layout, 'game' | 'state'>) {
  const w = game.v,
    p = state.wolf;
  const i = Math.floor(timeOfDay(w, p));
  return (
    <Key
      id="cycle-entry"
      icon={faces[i]}
      press={() => game.open('cycle')}
      label={
        '晨昏追迹　' +
        w.data.cycle.phases[i].name +
        '　' +
        p.cycle.marks.length +
        '/' +
        w.data.cycle.phases.length
      }
    />
  );
}

export function Watches({ game, state, width }: Layout) {
  const w = game.v,
    p = state.wolf,
    cals = w.data.cycle;
  const day = timeOfDay(w, p),
    phase = Math.floor(day);
  const [selected, pick] = useState(phase);
  const now = cals.phases[phase],
    chosen = cals.phases[selected];
  const pins = p.cycle.marks;
  const prey = p.beasts[chosen.target];
  const found = pins.includes(selected);
  const kind = w.data.spawns[chosen.target][0];
  const paused = Math.max(0, Math.ceil((prey.down - p.tick) / w.rules.rate));
  const den = p.found.reduce(
    (best, i) => (meters(w.data.places[i], prey) < meters(w.data.places[best], prey) ? i : best),
    p.found[0],
  );
  const left = Math.ceil(((phase + 1 - day) * cals.duration) / w.rules.rate);
  const small = width < 401;
  const markedNow = marked(w, p);
  return (
    <>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text style={[s.label, s.num, { color: c.honey }]} numberOfLines={1} testID="wild-watch">
          {now.name}　{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </Text>
        <Text style={[s.label, s.num]} numberOfLines={1} testID="wild-stamps">
          印记 {pins.length}/{cals.phases.length}
        </Text>
      </View>
      <View style={[s.row, { gap: 6 }]}>
        {cals.phases.map((entry, i) => {
          const selectedHere = selected === i,
            earned = pins.includes(i);
          const ink = selectedHere ? c.ink : earned ? c.leaf : c.bone;
          return (
            <Pressable
              key={i}
              testID={'wild-watch-' + i}
              onPress={() => pick(i)}
              accessibilityRole="button"
              accessibilityLabel={entry.name + (earned ? ' 已完成' : '')}
              accessibilityState={{ selected: selectedHere }}
              style={[
                s.center,
                {
                  flex: 1,
                  gap: 4,
                  minHeight: small ? 55 : 62,
                  borderRadius: 12,
                  backgroundColor: selectedHere ? c.honey : c.card,
                },
              ]}
            >
              <Ionicons name={earned ? 'checkmark-circle' : faces[i]} color={ink} size={20} />
              <Text numberOfLines={1} style={[s.label, { color: ink, fontSize: small ? 12 : 14 }]}>
                {entry.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={s.surface}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={[s.label, { flex: 1 }]} numberOfLines={1} testID="wild-watch-prey">
            {chosen.title} · {w.data.species[kind].name}
          </Text>
          <Text style={[s.desc, s.num, { color: found ? c.leaf : c.honey }]} numberOfLines={1}>
            {found ? '已取得' : paused ? '约 ' + paused + ' 秒后出现' : w.data.places[chosen.place].name}
          </Text>
        </View>
        <Text style={s.desc}>
          回到{w.data.places[den].name}交粮，休息至{chosen.name}。{p.trail?.run ? '选时会放弃本次试炼。' : ''}
          {found
            ? '可以自由活动。'
            : paused
              ? '猎物还在恢复，选时不会让它提前回来。'
              : '起身后沿金色线索寻找带斑纹的目标。'}
        </Text>
        <Key
          id="rest"
          icon="time-outline"
          main
          label={'回巢至' + chosen.name}
          press={() => game.travel(den, selected)}
          disabled={state.busy}
        />
        {phase === selected && !found && !paused && markedNow >= 0 && (
          <Key
            id="pursue"
            icon="locate-outline"
            label={'就地追踪' + chosen.title}
            press={() => game.pursue()}
            disabled={state.busy}
          />
        )}
      </View>
      <Text style={[s.desc, { color: c.leaf }]}>
        {pins.length === cals.phases.length
          ? '四枚印记已集齐。此后每次捕获额外获得 ' + cals.extra + ' 份口粮。'
          : '每段首次捕获指定猎物，获得 ' +
            cals.xp +
            ' 经验和 ' +
            cals.supply +
            ' 份口粮。四印齐全后，每次捕获再加 ' +
            cals.extra +
            ' 份口粮。'}
      </Text>
      <Text style={s.desc}>
        时段会自然轮换。点选上方的时段可预览猎物，打开地图查看当前目标的星标。休息不扣口粮。再次使用地图导航可取消指定追踪。
      </Text>
    </>
  );
}
