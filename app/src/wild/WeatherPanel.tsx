import React from 'react';
import { Text, View } from 'react-native';
import { wildColors as c } from '../theme';
import { Key, s, Meter, type Layout } from './ui';
import { duration } from './trails';
import { progressText } from './weather';

export function WeatherPanel({ game, state }: Layout) {
  const w = game.v,
    p = state.wolf,
    q = p.weather,
    b = w.data.cycle.weather;
  if (!q || !b) return null;
  const run = q.run,
    latest = q.last;
  const completed = q.best.filter(Boolean).length;
  return (
    <>
      <Text style={[s.label, s.num]} numberOfLines={1} adjustsFontSizeToFit testID="wild-weather-records">
        风雪印记 {completed}/{b.fronts.length}　集齐后每次捕获经验 +{b.bonus}
      </Text>
      {run && (
        <View style={s.surface}>
          <Text numberOfLines={1} style={[s.label, s.num]} testID="wild-weather-progress">
            {progressText(w, p)}
          </Text>
          <Meter color={c.honey} value={Math.min(1, run.progress / b.fronts[run.id].goal)} />
          <Text style={s.desc}>
            {b.fronts[run.id].task} ·{' '}
            {run.id === 0
              ? '跟随进度旁的箭头前进，打开面板时暂停。'
              : run.id === 1
                ? '同种猎物也计入。'
                : '追踪不同物种，可以在地图选猎物。'}
            传送回巢将结束挑战。
          </Text>
          <Key id="weather-end" label="结束挑战" press={() => game.forecast(-1)} disabled={state.busy} />
        </View>
      )}
      {!run && latest && (
        <Text style={[s.label, s.num]} numberOfLines={1} adjustsFontSizeToFit testID="wild-weather-last">
          {b.fronts[latest.id].title} ·{' '}
          {latest.fast
            ? '速通达成'
            : latest.first
              ? '首次完成'
              : latest.record
                ? '新纪录'
                : latest.win
                  ? '完成'
                  : '超时'}
          　{duration(latest.ticks, w.rules.rate, true)}
        </Text>
      )}
      {!!p.trail?.run && <Text style={s.note}>完成或结束归途试炼后再出发。</Text>}
      {!run &&
        b.fronts.map((t, i) => (
          <View key={i} style={s.surface}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text numberOfLines={1} style={[s.label, s.num]} testID={'wild-front-' + i}>
                {t.title}　{t.limit / w.rules.rate} 秒
              </Text>
              <Text numberOfLines={1} style={[s.num, { color: c.leaf }]}>
                {q.best[i]
                  ? (q.best[i] <= t.sprint ? '速通 ' : '最佳 ') + duration(q.best[i], w.rules.rate, true)
                  : '未挑战'}
              </Text>
            </View>
            <Text style={s.desc}>
              {i === 0
                ? t.task + ' ' + t.goal + ' 米。每 ' + b.step + ' 米回 ' + b.energy + ' 体力。'
                : t.task + '。挑战中每次捕获额外携带 ' + b.supply + ' 份口粮。'}
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              testID={'wild-sprint-' + i}
              style={[s.num, { color: c.honey }]}
            >
              {q.best[i] && q.best[i] <= t.sprint ? '已达成' : '速通目标'}　{t.sprint / w.rules.rate}{' '}
              秒内　经验 +{b.speed_xp}
            </Text>
            <Key
              id={'forecast-' + i}
              label={'出发 · ' + t.task}
              main={!q.best[i]}
              press={() => game.forecast(i)}
              disabled={state.busy || !!p.trail?.run}
            />
          </View>
        ))}
      <Text style={s.note}>
        首次完成每项挑战，获得 {b.xp} 经验和 {b.stock}{' '}
        份储粮。速通奖励每项可领一次。点击左上角进度可查看天气或取消挑战。
      </Text>
    </>
  );
}
