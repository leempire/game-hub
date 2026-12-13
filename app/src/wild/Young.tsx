import React from 'react';
import { View, Text } from 'react-native';
import { wildColors as c } from '../theme';
import { Key, Meter, s, type Layout } from './ui';
import { tasks } from './young';

export function Young({ state, game }: Layout) {
  const p = state.wolf,
    q = p.pup,
    book = game.v.data.cycle.pup;
  if (!q || !book) return null;
  const current = book.stages[Math.max(0, q.stage - 1)],
    next = book.stages[q.stage];
  const goals = next ? tasks(p, next).filter(([, , goal]) => goal > 0) : [];
  const ready = goals.every(([, n, goal]) => n >= goal);
  return (
    <>
      <View style={s.surface}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text
            testID="wild-child-name"
            numberOfLines={1}
            style={[s.heading, s.num, { flexShrink: 1, color: c.honey }]}
          >
            {book.name}　{q.stage ? current.title : '初遇'} {q.stage}/{book.stages.length}
          </Text>
          <Text testID="wild-child-stock" style={[s.label, s.num]} numberOfLines={1}>
            余粮 {p.stock - q.fed}
          </Text>
        </View>
        <Text style={s.desc}>
          {q.stage === book.stages.length
            ? '它已经可以独自觅食了。你可以继续和它一起上路，也可以让它留在家里。'
            : book.note}
        </Text>
        {next && (
          <>
            <Text style={s.label} numberOfLines={1}>
              下一阶段 · {next.title}
            </Text>
            {goals.map(([name, n, goal], i) => (
              <View key={name} style={[s.row, { height: 22 }]}>
                <Text style={[s.label, { width: 74, fontSize: 13 }]}>{name}</Text>
                <View style={{ flex: 1 }}>
                  <Meter value={Math.min(1, n / goal)} color={n >= goal ? c.leaf : c.honey} />
                </View>
                <Text
                  style={[s.num, s.label, { width: 71, fontSize: 13, textAlign: 'right' }]}
                  numberOfLines={1}
                  testID={'wild-child-goal-' + i}
                >
                  {Math.min(n, goal)}/{goal}
                </Text>
              </View>
            ))}
            <Key
              id="nurture"
              label={(q.stage ? '喂养' : '结伴') + ' · ' + next.cost + ' 口粮　+' + book.xp + ' 经验'}
              icon="heart-outline"
              main={ready}
              disabled={!ready || state.busy}
              press={() => game.nurture(-1)}
            />
          </>
        )}
        <Text style={s.note}>回到任一地点交存口粮。喂养只动用余粮，故事的储粮进度照常累计。</Text>
      </View>
      {q.stage > 0 && (
        <>
          <Text style={[s.heading, { fontSize: 16 }]} numberOfLines={1} testID="wild-child-mode">
            {['留在家中', '一起觅食', '同行助力'][q.mode]}
          </Text>
          <View style={[s.row, { gap: 5 }]}>
            {['留巢', '觅食', '同行'].map((label, i) => (
              <Key
                key={i}
                id={'young-mode-' + i}
                label={label}
                main={q.mode === i}
                press={() => game.nurture(i)}
                disabled={state.busy}
                style={{ flex: 1, paddingHorizontal: 4 }}
              />
            ))}
          </View>
          <Text style={s.desc}>
            觅食时每捕获 {current.every} 只猎物，多带回 {current.food} 份口粮。同行时每走 {current.stride}{' '}
            米恢复 {current.energy} 体力。留巢期间暂停两项训练。
          </Text>
          <Text numberOfLines={1} testID="wild-young-gain" style={[s.label, s.num, { color: c.leaf }]}>
            觅食 +{q.extra}　恢复 {q.restores} 次
          </Text>
          <Text style={s.note} testID="wild-child-kills">
            {game.v.data.species.map((k, i) => k.name + ' ' + q.observed[i]).join('　')}
          </Text>
        </>
      )}
    </>
  );
}
