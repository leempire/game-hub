import React from 'react';
import { View } from 'react-native';
import { harvestColors as c } from '../theme';
import { amount } from './farm';
import { Key, Label, s, type Layout } from './ui';

export function Pilot({
  state,
  game,
  index,
}: {
  state: Layout['state'];
  game: Layout['game'];
  index: number;
}) {
  const { match, me, pending } = state,
    rules = game.v.data.pilot;
  const level = me.navigator;
  if (!rules || level == null || match.pilot_ready == null) return null;
  if (!match.pilot_ready)
    return (
      <Label small id="harvest-work-locked" style={s.gold}>
        {rules.unlock}后可自动作业
      </Label>
    );
  const stage = rules.stages[level],
    next = rules.stages[level + 1];
  const busy = pending !== -1 || !state.connected;
  const current = me.pilot?.field === index && !me.pilot?.follow;
  return (
    <>
      <View style={[s.row, { gap: 6 }]}>
        <Key
          icon={current ? 'pause' : 'play'}
          style={{ flex: 1, minWidth: 0, paddingHorizontal: 4 }}
          id="work"
          main
          disabled={busy}
          label={current ? '停止作业' : '自动收割'}
          press={() => (current ? game.brake() : game.work(index))}
        />
        {level >= rules.follow && (
          <Key
            icon={me.pilot?.follow ? 'pause' : 'list'}
            id="dispatch"
            label={me.pilot?.follow ? '停止跟单' : '自动跟单'}
            style={{ flex: 1, minWidth: 0, paddingHorizontal: 4 }}
            disabled={busy}
            press={() => (me.pilot?.follow ? game.brake() : game.work())}
          />
        )}
      </View>
      <View style={[s.box, { padding: 8, gap: 5 }]}>
        <View style={s.row}>
          <Label small id="harvest-stage" style={[s.fill, s.gold]}>
            导航仪 {level + 1}/{rules.stages.length} · {stage.speed}% 车速
          </Label>
          <Label small id="harvest-auto-area" style={{ textAlign: 'right', width: 75 }}>
            {amount(me.guided ?? 0)} 格
          </Label>
        </View>
        <Label small id="harvest-next-gear" style={{ color: c.dim }}>
          {state.notice || (next ? next.note : '已满级 · 顺风就绪会在田中发动')}
        </Label>
        {next && (
          <Key
            id="tune"
            label={next.name + ' · ' + amount(next.price, true) + ' 谷币'}
            icon="cog"
            main={me.coins >= next.price}
            disabled={busy || me.coins < next.price}
            press={() => game.tune()}
          />
        )}
      </View>
    </>
  );
}
