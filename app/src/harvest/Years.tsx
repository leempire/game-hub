import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { harvestColors as c } from '../theme';
import { amount } from './farm';
import { Key, Label, s, type Layout, type Glyph } from './ui';

type Props = Pick<Layout, 'game' | 'state'>;

export function YearInfo({ game, state }: Props) {
  const { years: y } = state.match,
    { years: book, crops } = game.v.data;
  if (!y || !book) return null;
  const stage = book.stages[y.index];
  return (
    <View style={[s.box, { padding: 10, gap: 8 }]} testID="harvest-year-info">
      <View style={s.row}>
        <Label style={[s.fill, s.gold]} small>
          第 {y.index + 1} 年 · {stage.name}
        </Label>
        <Label id="harvest-year-gate" small>
          {y.remaining ? '再交 ' + y.remaining + ' 单' : stage.orders ? '订单已齐' : stage.verb + '磨坊'}
        </Label>
      </View>
      <Label small>
        {crops[y.crop].name}丰产 +{book.premium}%　轮作 +{y.rotation}%
      </Label>
      <View style={[s.row, { gap: 4 }]}>
        {crops.map((crop, i) => {
          const active = y.varieties[i] > state.match.frame;
          return (
            <View
              key={crop.name}
              style={[
                s.row,
                s.center,
                s.fill,
                { gap: 1, backgroundColor: active ? c.crops[i] : c.light, height: 26, borderRadius: 6 },
              ]}
            >
              {active && <Ionicons name="checkmark" color={c.ink} size={11} />}
              <Label small style={{ fontSize: 11, color: active ? c.ink : c.paper }}>
                {crop.name}
              </Label>
            </View>
          );
        })}
      </View>
      <Text style={s.note}>
        全队近 {book.duration} 秒每收一种作物，产量加 {book.rotation}%。
        {stage.orders
          ? '本年交付 ' + stage.orders + ' 单并达成产量，完成第五座磨坊。'
          : '修复五座磨坊后进入下一年。'}
      </Text>
    </View>
  );
}

export function Years({ game, state }: Props) {
  const { match: m, me, pending } = state;
  const y = m.years,
    catalog = game.v.data.years;
  if (!y || !catalog || !me.seals) return null;
  const available = me.available ?? 0;
  const busy = pending !== -1 || !state.connected;
  const price = catalog.costs[me.extra_seals ?? 0];
  return (
    <>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Label id="harvest-stamps" style={s.gold}>
          可用 {available} 枚
        </Label>
        <Label small>已投入 {me.seals.reduce((n, k) => n + k, 0)} 枚</Label>
      </View>
      <Text style={s.note}>每年第二座磨坊和跨年各得一枚。每次投入一枚，三年内一直生效。</Text>
      {catalog.tracks.map((t, i) => {
        const n = me.seals![i];
        const next = t.nodes[n];
        return (
          <View key={t.name} style={[s.box, { padding: 10, gap: 6 }]}>
            <View style={[s.row, { gap: 6 }]}>
              <Ionicons name={t.icon as Glyph} size={20} color={c.gold} />
              <Label style={[s.fill, s.gold]}>
                {t.name} {n}/{t.nodes.length}
              </Label>
              <Key
                id={'invest-' + i}
                main={!!next && !!available}
                disabled={busy || !next || !available}
                label={next ? '投入 1 枚' : '已完成'}
                press={() => game.invest(i)}
                style={{ paddingHorizontal: 9, minWidth: 92 }}
              />
            </View>
            {t.nodes.map(([title, desc], j) => (
              <View key={title} style={[s.row, { gap: 7, alignItems: 'flex-start' }]}>
                <Ionicons
                  name={j < n ? 'checkmark-circle' : j === n ? 'arrow-forward-circle' : 'ellipse-outline'}
                  color={j < n ? c.mint : j === n ? c.gold : c.dim}
                  size={16}
                />
                <Text style={[s.note, s.fill, { color: j < n ? c.mint : j === n ? c.paper : c.dim }]}>
                  {title}　{desc}
                </Text>
              </View>
            ))}
          </View>
        );
      })}
      {price != null && (
        <Key
          id="seal-buy"
          icon="add-circle-outline"
          disabled={busy || price > me.coins}
          press={() => game.invest()}
          label={'增购一枚 · ' + amount(price, true) + ' 谷币'}
        />
      )}
      <YearInfo game={game} state={state} />
    </>
  );
}
