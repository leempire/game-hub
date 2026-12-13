import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { harvestColors as c } from '../theme';
import { meters } from '../ridge/world';
import { Key, Label, Meter, s, type Layout, type Glyph } from './ui';

export function Hunt({ game, state, width }: Layout) {
  const info = game.v.data.relics,
    r = state.match.relics,
    p = state.me;
  if (!info || !r || !p.mods) return null;
  const left = p.gears ?? 0;
  const wide = width >= 548;
  const done = r.count === info.names.length;
  const next = info.milestones.find(([n]) => n > r.count);
  return (
    <>
      <View style={s.row}>
        <Label style={[s.fill, s.gold]} id="harvest-treasures">
          {done ? '风仪已修复' : '寻宝 ' + r.count + '/' + info.names.length} · 全队收割 +{r.bonus}%
        </Label>
        <Label style={h.pad} id="harvest-gears">
          铜齿 {left}
        </Label>
      </View>
      <Meter p={r.count / info.names.length} />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 12 }}>
        <View style={[wide && s.fill, h.list]}>
          <Label>{done ? '车队收藏' : '点选线索追踪'}</Label>
          <View style={h.tiles}>
            {r.pieces.map((piece, i) => {
              const got = piece.by != null,
                seen = piece.x != null && piece.z != null;
              const pt = game.v.center(piece.field);
              const d = meters(p, seen ? { x: piece.x!, z: piece.z! } : pt);
              const name = info.names[i];
              const from = got
                ? (state.match.players.find((x) => x.id === piece.by)?.name ?? '已回收')
                : pt.name;
              const active = state.seek === i;
              const color = got ? c.mint : active || seen ? c.gold : c.paper;
              return (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={name + ' ' + from}
                  disabled={got}
                  testID={'harvest-piece-' + i}
                  onPress={() => game.seekPiece(i)}
                  style={({ pressed }) => [
                    s.box,
                    h.tile,
                    { borderColor: active ? c.gold : c.border, opacity: pressed ? 0.72 : 1 },
                  ]}
                >
                  <View style={s.row}>
                    <Ionicons
                      name={
                        got ? 'checkmark-circle' : seen ? 'locate' : active ? 'navigate' : 'compass-outline'
                      }
                      size={18}
                      color={color}
                    />
                    <Label style={[s.fill, { color }]}>{name}</Label>
                  </View>
                  <Label small style={{ color: c.dim }}>
                    {from}
                  </Label>
                  <Label small style={{ color }} id={'harvest-distance-' + i}>
                    {got ? '已经找回' : (seen ? '发现 · ' : '田心 · ') + Math.round(d) + ' m'}
                  </Label>
                </Pressable>
              );
            })}
          </View>
          {state.seek >= 0 && <Key label="停止追踪" id="stop-hunt" press={() => game.seekPiece(-1)} />}
        </View>
        <View style={[wide && s.fill, h.list]}>
          <Label>风仪改造 · 每级用一枚铜齿</Label>
          {info.tracks.map(({ icon, name, hint, rates }, i) => {
            const n = p.mods![i],
              full = n === rates.length - 1;
            const can = left > 0 && !full && state.connected && state.pending === -1;
            return (
              <View key={i} style={[s.row, s.box, h.mod]}>
                <Ionicons name={icon as Glyph} size={20} color={c.gold} />
                <View style={s.fill}>
                  <Label>
                    {name} · {n}/{rates.length - 1}
                  </Label>
                  <Label small style={{ color: c.dim }}>
                    {hint} +{rates[n]}%
                  </Label>
                </View>
                <Key
                  id={'modify-' + i}
                  style={{ width: 78, paddingHorizontal: 4 }}
                  label={full ? '满级' : '升至 ' + rates[n + 1] + '%'}
                  press={() => game.modify(i)}
                  main={can}
                  disabled={!can}
                />
              </View>
            );
          })}
          <Text style={s.note}>
            {next
              ? '再找 ' + (next[0] - r.count) + ' 件，全队收割加成升至 ' + next[1] + '%。'
              : '全部零件都已找回。'}
            每件让全队每人各得一枚铜齿。
          </Text>
        </View>
      </View>
      {!done && (
        <Text style={s.note}>
          先开往目标田心。靠近 {info.reveal} 米就能看到金色风仪。点方向箭头对准，开到 {info.radius}{' '}
          米内自动回收。收过的田也能寻宝。
        </Text>
      )}
    </>
  );
}
const h = StyleSheet.create({
  pad: { color: c.gold, width: 65, textAlign: 'center' },
  list: { gap: 7 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tile: {
    minWidth: '47%',
    flexBasis: 112,
    flexGrow: 1,
    paddingHorizontal: 9,
    height: 70,
    justifyContent: 'center',
  },
  mod: { height: 60, paddingHorizontal: 8 },
});
