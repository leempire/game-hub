import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { harvestColors as c } from '../theme';
import { Key, Label, Meter, s, type Layout, type Glyph } from './ui';

// 等级、岗位效果、达标线和本季可得穗星均跟随服务端。选择卡片时只做预览。
export function License({ game, state, width, height }: Pick<Layout, 'game' | 'state' | 'width' | 'height'>) {
  const { match: m, me } = state;
  const { career: b } = me;
  const { career: book } = game.v.data;
  const [picked, inspect] = useState(Math.max(0, b?.job ?? -1));
  if (!book || !b) return null;
  const job = book.jobs[picked],
    current = book.jobs[b.job];
  const rank = book.ranks[b.rank],
    next = book.ranks[b.rank + 1];
  const seconds = Math.max(0, Math.ceil((b.ready - m.frame) / game.v.rules.rate));
  const full = picked === b.job;
  const locked = b.stars < job.need;
  const spare = job.need - b.stars;
  const label = full
    ? '已上岗 · ' + job.name
    : locked
      ? '再获 ' + spare + ' 穗星解锁'
      : seconds
        ? seconds + ' 秒后可以换岗'
        : state.pending !== -1
          ? '正在确认'
          : (current ? '换岗 · ' : '上岗 · ') + job.name;
  const active = me.area - (me.guided ?? 0);
  const wide = width >= 512 && height < 510;
  const short = height < 352;
  const badge = (
    <View style={[s.box, { gap: 7, padding: 11 }]}>
      <View style={s.row}>
        <Ionicons name="ribbon-outline" size={20} color={c.gold} />
        <Label id="harvest-rank" style={[s.fill, s.gold]}>
          {rank.title} · {current?.name ?? '未选岗'}
        </Label>
        <Label id="harvest-stars" small>
          {b.stars}
          {next ? ' / ' + next.need : ''} 穗星
        </Label>
      </View>
      <Meter p={!next ? 1 : (b.stars - rank.need) / (next.need - rank.need)} />
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Label small style={[s.fill, { color: c.dim }]}>
          {next ? '下一阶 · ' + next.title : '执照已满级'}
        </Label>
        <Label small id="harvest-projected" style={{ color: c.mint }}>
          {!next
            ? '全部岗位已解锁'
            : me.area < book.required
              ? '还需 ' + (book.required - me.area) + ' 格'
              : '完赛预计 +' + b.gain + ' 穗星'}
        </Label>
      </View>
    </View>
  );
  return (
    <>
      {!short && badge}
      <View style={wide ? [s.row, { gap: 10 }] : { gap: 10 }}>
        <View
          style={[s.row, { gap: 5 }, wide && { flex: 1, flexWrap: 'wrap', justifyContent: 'space-between' }]}
        >
          {book.jobs.map((role, i) => {
            const focus = picked === i,
              unavailable = role.need > b.stars;
            const ink = focus ? c.ink : unavailable ? c.dim : c.paper;
            return (
              <Pressable
                key={i}
                testID={'harvest-job-' + i}
                accessibilityRole="button"
                accessibilityLabel={role.name + (i === b.job ? ' 已上岗' : unavailable ? ' 待解锁' : '')}
                accessibilityState={{ selected: focus }}
                onPress={() => inspect(i)}
                style={[
                  s.center,
                  {
                    ...(wide ? { width: '48%' as const } : { flex: 1 }),
                    minHeight: wide ? 55 : 62,
                    borderRadius: 12,
                    gap: 4,
                    backgroundColor: focus ? c.gold : c.light,
                  },
                ]}
              >
                <Ionicons
                  name={
                    i === b.job
                      ? 'checkmark-circle'
                      : unavailable
                        ? 'lock-closed-outline'
                        : (role.icon as Glyph)
                  }
                  color={ink}
                  size={19}
                />
                <Label small={width < 450} style={{ color: ink }}>
                  {role.name}
                </Label>
              </Pressable>
            );
          })}
        </View>
        <View style={[s.box, { gap: wide ? 5 : 7, padding: wide ? 8 : 10 }, wide && { flex: 1.25 }]}>
          <Label small={wide || width < 455} style={s.gold} id="harvest-job-effect">
            {job.effects[b.rank]}
          </Label>
          <Text style={[s.note, wide && { fontSize: 12, lineHeight: 16, minHeight: 32 }]}>{job.hint}</Text>
          <Key
            id="assign"
            main={!full && !locked}
            press={() => game.assign(picked)}
            label={label}
            disabled={full || locked || seconds > 0 || state.pending !== -1}
          />
        </View>
      </View>
      {short && badge}
      <Label small style={{ color: c.dim }}>
        每季任选一岗，换岗间隔 {book.switch} 秒
      </Label>
      {next && (
        <>
          <Label>本季穗星</Label>
          {[
            [me.area, book.required, book.season[m.mode], '收割并完赛'],
            [active, book.manual, 1, '驾驶或巡航'],
            [me.rare, book.rare, 1, '收获珍稀麦'],
          ].map(([v, t, n, name]) => (
            <View style={s.row} key={name}>
              <Label small style={s.fill}>
                {name}
              </Label>
              <Label small style={{ width: 92, textAlign: 'right', color: v >= t ? c.mint : c.dim }}>
                {Math.min(Number(v), Number(t))} / {t} 格
              </Label>
              <Label small style={{ width: 41, textAlign: 'right', color: c.gold }}>
                +{n}
              </Label>
            </View>
          ))}
          <Text style={s.note}>
            修好全部磨坊且收割至少 {book.required}{' '}
            格才会计星。穗星随账号保留，下一季提升执照等级，已完成的收获季也算。
          </Text>
        </>
      )}
    </>
  );
}
