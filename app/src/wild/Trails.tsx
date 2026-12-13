import React, { useState } from 'react';
import { Text, View, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { wildColors as c } from '../theme';
import { s, Key, type Layout } from './ui';
import { grade, duration, medals, destination } from './trails';

const names = ['归巢', '折返', '迁徙'];

export function Trails({ game, state, width }: Layout) {
  const w = game.v,
    p = state.wolf,
    t = p.trail;
  const [index, pick] = useState(t?.run?.id ?? t?.last?.id ?? 0);
  if (!t) return null;
  const { run, last } = t;
  const { races, xp, supply, radius, home } = w.data.cycle.trails;
  const rate = w.rules.rate;
  const race = races[index];
  const active = run?.id === index;
  const next = destination(w, p);
  const best = t.best[index];
  const compact = width < 445;
  return (
    <>
      <View style={[s.row, { gap: 5 }]}>
        {races.map((r, i) => {
          const selected = i === index;
          const level = grade(r, t.best[i], rate);
          return (
            <Pressable
              testID={'wild-trial-' + i}
              accessibilityRole="button"
              accessibilityLabel={names[i] + medals[level]}
              accessibilityState={{ selected }}
              key={r.name}
              onPress={() => pick(i)}
              style={[
                s.center,
                s.box,
                {
                  flex: 1,
                  gap: 3,
                  height: 54,
                  borderColor: selected ? c.honey : c.line,
                  backgroundColor: selected ? c.faint : c.glass,
                },
              ]}
            >
              <View style={[s.row, { gap: 3 }]}>
                <Ionicons
                  name={run?.id === i ? 'timer-outline' : level ? 'medal' : 'flag-outline'}
                  size={15}
                  color={selected ? c.honey : c.stone}
                />
                <Text numberOfLines={1} style={[s.label, { color: selected ? c.honey : c.bone }]}>
                  {names[i]}
                </Text>
              </View>
              <Text
                numberOfLines={1}
                style={[s.note, s.num, { color: [c.stone, c.copper, c.mist, c.honey][level] }]}
              >
                {run?.id === i ? '进行中' : medals[level]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={s.surface}>
        <View style={s.row}>
          <Text numberOfLines={1} style={[s.heading, { flex: 1, fontSize: compact ? 16 : 18 }]}>
            {race.name}
          </Text>
          <Text
            testID="wild-trial-best"
            numberOfLines={1}
            style={[s.label, s.num, { fontSize: compact ? 12 : 14, color: c.honey }]}
          >
            {best ? '最佳 ' + duration(best, rate, true) : '尚未完赛'}
          </Text>
        </View>
        <Text numberOfLines={1} style={[s.num, s.desc]} testID="wild-trial-goal">
          金章 {duration(race.gold, 1)}　 银章 {duration(race.silver, 1)}
        </Text>
        {active && (
          <Text style={[s.num, s.label, { color: c.leaf }]} testID="wild-trial-time" numberOfLines={1}>
            已用 {duration(p.tick - run.since, rate, true)} · 已暂停
          </Text>
        )}
        {!run && last?.id === index && (
          <Text style={[s.num, s.label, { color: c.leaf }]} testID="wild-trial-result" numberOfLines={1}>
            上次 {duration(last.ticks, rate, true)} · {medals[last.medal]}
            {last.record ? ' · 新纪录' : ''}
          </Text>
        )}
        {race.legs.map((leg, i) => {
          const done = active && run.leg > i,
            now = active && run.leg === i;
          const color = done ? c.leaf : now ? c.honey : c.mist;
          return (
            <View key={i} style={s.row}>
              <Ionicons
                size={17}
                name={done ? 'checkmark-circle' : now ? 'navigate-circle' : 'ellipse-outline'}
                color={color}
              />
              <Text numberOfLines={1} style={[s.label, { flex: 1, color }]}>
                {leg.need && !(done || (now && next >= 0)) ? '捕猎一次，再' : ''}
                {leg.site ? '前往' : '返回'}
                {w.data.places[leg.site].name}
              </Text>
            </View>
          );
        })}
        <Text style={s.note}>
          靠近地标 {index ? radius : home} 米内{p.air ? '，注意降低高度' : p.water ? '，游回水面' : ''}。
          {index ? '到站恢复 ' + w.data.cycle.trails.energy + ' 体力。' : ''}
        </Text>
      </View>
      {active && (
        <Key
          id="trial-follow"
          icon="navigate"
          label={next === -1 ? '继续捕猎' : '继续前往' + w.data.places[next].name}
          press={() => game.followTrial()}
          disabled={state.busy}
          main
        />
      )}
      <Key
        id="trial-go"
        icon={run ? 'refresh-outline' : 'flag'}
        label={run ? (active ? '重新出发' : '改跑这条路线') : '从' + w.data.places[0].name + '出发'}
        main={!active}
        press={() => game.trial(index)}
        disabled={state.busy}
      />
      {run && <Key id="trial-stop" label="结束本次试炼" press={() => game.trial(-1)} disabled={state.busy} />}
      <Text style={s.desc}>
        完赛即可得铜章。每个新奖章加 {xp} 经验和 {supply}{' '}
        份储粮，直接拿金可领三份奖励。暂停、离线和切换动物时停止计时。
      </Text>
      <Text style={s.note}>出发时自动回巢交粮，沿途捕获照常保留。传送、选时或重新出发会结束当前试炼。</Text>
    </>
  );
}
