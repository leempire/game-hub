import React from 'react';
import { View } from 'react-native';
import { wingColors as p } from '../theme';
import { difference, duration } from './ghost';
import { Action, Line, u, type Props } from './ui';

export function Splits({ s, g, w }: Props) {
  const { run, reference } = s;
  if (run.route === 'free') return null;
  const route = g.c.routes[run.route];
  const hz = g.c.rules.hz;
  const best = s.progress.records[run.route]?.fast;
  const tiny = w < 403;
  const size = tiny ? 11 : 13;
  const number = { width: tiny ? 56 : 72, textAlign: 'right' as const };
  const diff = { width: tiny ? 71 : 87, textAlign: 'right' as const };
  const pb =
    run.result &&
    best &&
    best.ticks === run.ticks &&
    (!reference || reference[reference.length - 1] > run.ticks);
  return (
    <>
      <View style={[u.dark, { gap: 7, padding: 12 }]}>
        <View style={u.spread}>
          <Line size={16} color={p.paper}>
            {route.name}
          </Line>
          <Line name="fastest" color={p.amber}>
            {best ? (pb ? '新纪录  ' : '最快  ') + duration(best.ticks, hz) : '首次挑战'}
          </Line>
        </View>
        <Line size={12} color={p.muted}>
          {reference ? '按过环时刻，对照本次起飞前的最快航迹' : '完成后记录全程，下次可与自己同飞'}
        </Line>
      </View>
      <View style={u.row}>
        <Line style={u.fill} size={size} color={p.navy}>
          航段终点
        </Line>
        <Line style={number} size={size} color={p.navy}>
          本次
        </Line>
        <Line style={number} size={size} color={p.navy}>
          此前最快
        </Line>
        <Line style={diff} size={size} color={p.navy}>
          时间差
        </Line>
      </View>
      <View>
        {route.rings.map((ring, i) => {
          const now = run.splits?.[i],
            before = reference?.[i];
          const dt = now && before ? now - before : undefined;
          const key = i + 1;
          return (
            <View
              key={key}
              style={[u.row, { height: 34, borderTopWidth: 1, borderTopColor: p.lineDark }]}
            >
              <Line size={size} style={u.fill}>
                {String(key).padStart(2, '0') + ' ' + ring[4]}
              </Line>
              <Line size={size} style={number} name={'split-' + key}>
                {now ? duration(now, hz) : '—'}
              </Line>
              <Line size={size} style={number} color={p.blue}>
                {before ? duration(before, hz) : '—'}
              </Line>
              <Line
                size={size}
                style={diff}
                name={'delta-' + key}
                color={dt === undefined || dt === 0 ? p.navy : dt < 0 ? p.jade : p.red}
              >
                {dt === undefined ? '—' : difference(dt, hz)}
              </Line>
            </View>
          );
        })}
      </View>
      <Action
        name="split-ghost"
        icon="trail-sign-outline"
        tone={s.opts.ghost ? 'ink' : 'paper'}
        selected={s.opts.ghost}
        title={s.opts.ghost ? '同飞已开启' : '同飞已关闭'}
        onPress={() => g.setOption({ ghost: !s.opts.ghost })}
      />
    </>
  );
}
