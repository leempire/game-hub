import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { harvestColors as c } from '../theme';
import { amount } from './farm';
import { Key, Label, Meter, s, type Layout, type Glyph } from './ui';

export function KitchenPanel({ game, state, width }: Layout) {
  const v = game.v,
    p = state.me,
    m = state.match,
    mill = m.millhouse,
    spec = v.data.kitchen,
    k = p.kitchen;
  const [index, choose] = useState(Math.max(0, k?.next ?? -1));
  if (!k || !spec || !mill) return null;
  const { recipes, mastery } = spec;
  const r = recipes[index],
    rate = v.rules.rate;
  const active = k.active >= 0 ? recipes[k.active] : null;
  const secs = Math.max(0, Math.ceil((k.until - m.frame) / rate));
  const level = mastery.filter((n) => n <= k.made[index] + 1).length - 1;
  const next = mastery.find((n) => n > k.made[index]);
  const all = r.needs.map((indices) => ({ indices, ready: indices.some((i) => k.stock[i] > 0) }));
  const have = all.every((a) => a.ready);
  const queued = k.next === index;
  const off = state.pending !== -1 || !state.connected || p.departed;
  const wide = width >= 554;
  const rows = width < 404;
  const status = active ? active.name + ' · ' + secs + ' 秒' : k.next >= 0 ? '等待备料' : '尚未开工';
  const labels = (ids: number[]) =>
    ids.length === v.data.crops.length ? '任意一种' : ids.map((i) => v.data.crops[i].name).join('或');
  const reward = (field: number, helper: number) =>
    field === helper
      ? '收割与助手 +' + field + '%'
      : field
        ? '收割 +' + field + '%'
        : '助手 +' + helper + '%';
  return (
    <>
      <View style={s.row}>
        <Label id="harvest-batch" style={[s.fill, s.gold]}>
          {status}
        </Label>
        <Label id="harvest-queue" small style={{ color: c.mint }}>
          下批　{k.next < 0 ? '停机' : recipes[k.next].name}
        </Label>
      </View>
      <Meter p={active ? Math.max(0, (k.until - m.frame) / (active.duration * rate)) : 0} />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 10 }}>
        <View style={[wide ? { width: '38%' } : null, a.list]}>
          <Label small style={{ color: c.dim }}>
            个人配方　·　点选查看效果
          </Label>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {recipes.map((recipe, i) => {
              const selected = index === i,
                making = k.active === i;
              return (
                <Pressable
                  key={i}
                  testID={'harvest-recipe-' + i}
                  accessibilityRole="button"
                  accessibilityLabel={recipe.name}
                  accessibilityState={{ selected }}
                  onPress={() => choose(i)}
                  style={[
                    s.box,
                    s.row,
                    a.tile,
                    {
                      width: wide ? '100%' : '48%',
                      borderColor: selected ? c.gold : c.border,
                      backgroundColor: selected ? c.light : c.glass,
                    },
                  ]}
                >
                  <Ionicons
                    name={recipe.icon as Glyph}
                    color={selected ? c.gold : c.dim}
                    size={rows ? 16 : 21}
                  />
                  <View style={s.fill}>
                    <Label style={selected ? s.gold : undefined}>{recipe.name}</Label>
                    <Label small id={'harvest-made-' + i} style={{ color: making ? c.mint : c.dim }}>
                      {making ? '生效中' : '完成 ' + amount(k.made[i]) + ' 批'}
                    </Label>
                  </View>
                  {selected && <Ionicons name="checkmark" color={c.gold} size={15} />}
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={[wide && { flex: 1, minWidth: 0 }, a.list]}>
          <View style={[s.box, a.card]}>
            <View style={s.row}>
              <Label style={[s.fill, s.gold]}>
                {r.name} · 下批 {level + 1} 级
              </Label>
              <Label id="harvest-recipe-duration" small>
                {r.duration} 秒
              </Label>
            </View>
            <Label id="harvest-recipe-effect" style={{ color: c.mint }}>
              {reward(r.field[level], r.helper[level])}
            </Label>
            <View style={[s.row, { flexWrap: 'wrap' }]}>
              {all.map(({ indices, ready }, i) => (
                <View key={i} style={[s.row, { gap: 2 }]}>
                  <Ionicons
                    name={ready ? 'checkmark-circle' : 'remove-circle-outline'}
                    size={15}
                    color={ready ? c.mint : c.coral}
                  />
                  <Label small style={{ color: ready ? c.mint : c.coral }}>
                    {labels(indices)} ×1
                  </Label>
                </View>
              ))}
            </View>
            <Label small style={{ color: c.dim }}>
              熟练度　{next ? k.made[index] + ' / ' + next + ' 批' : '已满级'}
            </Label>
          </View>
          <Key
            id="cook"
            main={!queued}
            press={() => game.cook(queued ? -1 : index)}
            disabled={off}
            icon={queued ? 'pause-circle-outline' : 'restaurant-outline'}
            label={
              queued ? '下批停机' : active ? '下批改做' + r.name : have ? '开始连续制作' : '备齐后自动制作'
            }
          />
          <Label small id="harvest-mill-dose" style={{ color: c.dim }}>
            全队收 {mill.dose} 格磨 1 袋 · 每人一袋
          </Label>
          <View style={[s.row, { gap: 4 }]}>
            {v.data.crops.map((crop, i) => {
              const time = Math.max(0, mill.until[i] - m.frame);
              return (
                <Pressable
                  key={i}
                  style={[s.box, s.fill, a.crop]}
                  testID={'harvest-flour-' + i}
                  accessibilityRole="button"
                  accessibilityLabel={'导航至' + crop.name}
                  onPress={() => game.fieldFor(i)}
                >
                  <Label small style={{ color: c.crops[i] }}>
                    {crop.name}
                  </Label>
                  <Label small id={'harvest-bags-' + i}>
                    {amount(k.stock[i])}袋
                  </Label>
                  <Meter p={time ? 1 - time / (spec.seconds * rate) : Math.min(1, mill.raw[i] / mill.dose)} />
                  <Label small style={{ color: time ? c.mint : c.dim }}>
                    {time ? '磨 ' + Math.ceil(time / rate) + 's' : mill.raw[i] + '格'}
                  </Label>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
      <Text style={s.note}>
        点谷物可导航至对应田地。收够一种就会开磨，{spec.seconds}{' '}
        秒后每人各拿一袋。制作用自己的库存，当前效果结束后才消耗下一批。连续制作会提升熟练度。
      </Text>
    </>
  );
}
const a = StyleSheet.create({
  list: { gap: 6 },
  tile: { paddingHorizontal: 8, minHeight: 48 },
  card: { gap: 5, padding: 9 },
  crop: { minHeight: 73, paddingHorizontal: 3, paddingVertical: 4, gap: 2 },
});
