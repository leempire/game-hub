import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { harvestColors as c } from '../theme';
import { meters } from '../ridge/world';
import { License } from './License';
import { Years } from './Years';
import { amount } from './farm';
import { Key, Label, Meter, s, type Layout, type Glyph } from './ui';

// 田地名称、作物和所有研发信息均来自同一季的服务端。这里只做排序与导航。
export function Lab({ game, state, width, height }: Layout) {
  const [choice, setChoice] = useState(0);
  const [tab, selectTab] = useState<'tech' | 'annual' | 'career'>('tech');
  const { match: m, me } = state;
  const { v } = game;
  const { order } = m,
    { tech } = me,
    { research: r } = v.data;
  if (!order || !tech || !r) return null;
  const { crop, current, goal, until } = order;
  const focus = v.data.crops[crop];
  const annualMode = !!(m.years && v.data.years && me.seals);
  const license = !!(me.career && v.data.career);
  const left = Math.ceil((until - m.frame) / v.rules.rate);
  const papers = me.papers ?? 0;
  const compact = width < 460;
  const branch = r.tracks[choice];
  const level = tech[choice];
  const next = r.awards.find((n) => n > order.batch);
  function navigate() {
    let best = -1,
      cost = Infinity;
    v.data.fields.forEach((f, i) => {
      if (f.crop !== crop) return;
      const score =
        meters(v.center(i), me) +
        220 * (1 - v.uncut(i, m.frame)) +
        180 * m.players.filter((p) => p.id !== me.id && p.online && p.pilot?.field === i).length;
      if (score < cost) {
        cost = score;
        best = i;
      }
    });
    if (best >= 0) game.destination(best);
  }
  return (
    <>
      {(annualMode || license) && (
        <View style={[s.row, { gap: 6 }]}>
          <Key
            id="year-tech"
            label="图纸"
            press={() => selectTab('tech')}
            main={tab === 'tech'}
            style={[s.fill, { paddingHorizontal: 4, minHeight: 46 }]}
          />
          {annualMode && (
            <Key
              id="year-legacy"
              label={'丰收印 ' + (me.available ?? 0)}
              press={() => selectTab('annual')}
              main={tab === 'annual'}
              style={[s.fill, { paddingHorizontal: 4, minHeight: 46 }]}
            />
          )}
          {license && (
            <Key
              id="licenses"
              label="执照"
              press={() => selectTab('career')}
              main={tab === 'career'}
              style={[s.fill, { paddingHorizontal: 4, minHeight: 46 }]}
            />
          )}
        </View>
      )}
      {license && tab === 'career' ? (
        <License game={game} state={state} width={width} height={height} />
      ) : annualMode && tab === 'annual' ? (
        <Years game={game} state={state} />
      ) : (
        <>
          <View style={[s.box, { padding: 10, gap: 8 }]}>
            <View style={[s.row, { gap: 8 }]}>
              <View style={[s.fill, { gap: 3 }]}>
                <Label small id="harvest-delivery" style={s.gold}>
                  第 {order.batch + 1} 单　{focus.name} ×{r.priority}
                </Label>
                <Meter p={current / goal} />
                <Label small id="harvest-delivery-progress">
                  {current} / {goal}
                  {left > 0 && !compact ? '　丰收 ' + left + ' s' : ''}
                </Label>
              </View>
              <Key
                icon="navigate-outline"
                id="order-guide"
                label="带路"
                press={navigate}
                style={{ paddingHorizontal: 9 }}
              />
            </View>
          </View>
          <View style={s.row}>
            <Label id="harvest-papers" style={[s.fill, s.gold]}>
              图纸 {papers}
            </Label>
            <Label small id="harvest-next-paper">
              {next ? '第 ' + next + ' 单奖励图纸' : '订单图纸已领完'}
            </Label>
          </View>
          <View style={[s.row, { gap: 5 }]}>
            {r.tracks.map(({ name, icon, nodes }, i) => {
              const selected = choice === i;
              return (
                <Pressable
                  key={name}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  testID={'harvest-branch-' + i}
                  onPress={() => setChoice(i)}
                  style={[
                    s.fill,
                    s.center,
                    s.key,
                    s.row,
                    { gap: 4, paddingHorizontal: 3, backgroundColor: selected ? c.gold : c.light },
                  ]}
                >
                  {!compact && <Ionicons name={icon as Glyph} color={selected ? c.ink : c.gold} size={18} />}
                  <Label small={compact} style={{ color: selected ? c.ink : c.paper }}>
                    {name} {tech[i]}/{nodes.length}
                  </Label>
                </Pressable>
              );
            })}
          </View>
          {branch.nodes.map(([title, note], i) => {
            const learned = i < level,
              current = i === level,
              price = r.costs[i],
              can = current && papers > 0 && me.coins >= price;
            const cost = price ? amount(price, true) + ' 谷币' : '免谷币';
            const pending = state.pending === choice + v.data.upgrades.length;
            return (
              <View
                key={i}
                testID={'harvest-skill-row-' + i}
                style={[
                  s.box,
                  s.row,
                  {
                    paddingHorizontal: 10,
                    minHeight: compact ? 96 : 84,
                    paddingVertical: 7,
                    borderColor: can ? c.gold : c.border,
                  },
                ]}
              >
                <View style={s.fill}>
                  <Label style={{ color: learned ? c.mint : current ? c.gold : c.paper }}>
                    {i + 1}　{title}
                    {learned ? '　已掌握' : ''}
                  </Label>
                  <Text style={[s.note, { fontSize: compact ? 12 : 13, lineHeight: 18 }]}>{note}</Text>
                </View>
                {!learned ? (
                  <View style={{ width: compact ? 87 : 110, alignItems: 'stretch', gap: 2 }}>
                    <Label small style={{ textAlign: 'center', color: c.dim }}>
                      {cost}
                    </Label>
                    <Key
                      id={'research-' + i}
                      label={
                        !current
                          ? '需前置'
                          : pending
                            ? '研究中'
                            : !papers
                              ? '缺图纸'
                              : me.coins < price
                                ? '待攒币'
                                : '用 1 图纸'
                      }
                      disabled={!can || state.pending !== -1 || !state.connected}
                      main={can}
                      press={() => game.research(choice)}
                      style={{ paddingHorizontal: 4 }}
                    />
                  </View>
                ) : (
                  <View style={[s.center, { width: compact ? 87 : 110, height: 65 }]}>
                    <Ionicons name="checkmark-circle" size={24} color={c.mint} />
                  </View>
                )}
              </View>
            );
          })}
          <Text style={s.note}>
            一格作物算一份，指定作物算 {r.priority} 份。交货后全队丰收 {r.duration} 秒，收成与助手收入提升{' '}
            {r.festival}%。前四座磨坊复工及完成第 {r.awards.join('、')}{' '}
            单，每人各得一张图纸。研究只消耗自己的图纸与谷币，本季不能重选。
            {m.yields && '村庄还会送回改良种子。地图上选择田地可查看已提高的每格产量。'}
          </Text>
        </>
      )}
      <Key id="lab-garage" label="设备改良" icon="construct-outline" press={() => game.open('garage')} />
    </>
  );
}
