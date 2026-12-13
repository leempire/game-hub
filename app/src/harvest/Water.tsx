import React from 'react';
import { View, Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { harvestColors as c } from '../theme';
import { Label, Meter, s, type Layout } from './ui';

type Props = Pick<Layout, 'game' | 'state'>;
export function Wheels({ game, state }: Props) {
  const { match } = state,
    { data } = game.v;
  const book = data.flow,
    flow = match.flow;
  if (!book || !flow) return null;
  return (
    <View style={[s.box, { padding: 10, gap: 7 }]}>
      <View style={s.row}>
        <Label id="harvest-flow" style={[s.fill, s.gold]}>
          云溪梯田　开闸 {flow.opened}/{book.wheels.length}
        </Label>
        <Label style={{ color: c.mint }}>收割 +{flow.bonus}%</Label>
      </View>
      {book.wheels.map(({ name }, i) => (
        <View style={[s.row, { height: 25 }]} key={i}>
          <Ionicons
            name={flow.progress[i] >= flow.goal ? 'checkmark-circle' : 'water-outline'}
            color={flow.progress[i] >= flow.goal ? c.mint : c.paper}
            size={16}
          />
          <Label small style={{ width: 55 }}>
            {name}
          </Label>
          <View style={s.fill}>
            <Meter p={flow.progress[i] / flow.goal} />
          </View>
          <Label small id={'harvest-water-' + i} style={{ width: 76, textAlign: 'right' }}>
            {flow.progress[i]}/{flow.goal}
          </Label>
        </View>
      ))}
      <Text style={s.note}>
        每区收满 {flow.goal} 格启动水车，全队收割增产 {book.step}%。四区全开再加 {book.connected}
        %。助手收入和交单数量保持原值。
      </Text>
    </View>
  );
}

// 选择水区后优先选择本区较近、成熟且无人作业的地块。车手决定是否派车。
export function Zones({ game, state, choose, zone }: Props & { choose: (n: number) => void; zone?: number }) {
  const map = game.v,
    book = map.data.flow,
    flow = state.match.flow;
  if (!book || !flow) return null;
  const target = (k: number) => {
    let best = Infinity,
      index = -1;
    map.data.fields.forEach((f, i) => {
      if (f.zone !== k) return;
      const center = map.center(i);
      const score =
        Math.hypot(center.x - state.me.x, center.z - state.me.z) +
        (1 - map.uncut(i, state.match.frame)) * 290 +
        state.match.players.filter((p) => p.id !== state.me.id && p.pilot?.field === i && p.online).length *
          211;
      if (score < best) {
        best = score;
        index = i;
      }
    });
    if (index >= 0) choose(index);
  };
  return (
    <View style={[s.row, { gap: 4 }]}>
      {book.wheels.map(({ name }, i) => {
        const fraction = flow.progress[i] / flow.goal;
        return (
          <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityLabel={'选择' + name + '水区'}
            accessibilityState={{ selected: zone === i }}
            aria-pressed={zone === i}
            onPress={() => target(i)}
            testID={'harvest-zone-' + i}
            style={[
              s.box,
              s.center,
              s.fill,
              { height: 48, gap: 3, paddingHorizontal: 2, borderColor: zone === i ? c.gold : c.border },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              {zone === i && <Ionicons name="checkmark" size={12} color={c.gold} />}
              <Label small style={zone === i ? s.gold : undefined}>
                {name}
              </Label>
            </View>
            <Label small style={{ fontSize: 10.5, color: fraction >= 1 ? c.mint : c.dim }}>
              {fraction >= 1 ? '已开闸' : Math.floor(fraction * 100) + '%'}
            </Label>
          </Pressable>
        );
      })}
    </View>
  );
}
