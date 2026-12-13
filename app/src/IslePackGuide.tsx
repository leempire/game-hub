import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LogbookButton } from './IslePackLogbook';
import { AppModal } from './ui';
import { isleColors as c } from './theme';
import { IsleButton, Sprite, Stars, StatStrip } from './IslePackArt';
import type { Guide } from './islePack';

export function IsleGuide({ guide, close, initial }: { guide: Guide; close: () => void; initial?: string }) {
  const pets = Object.entries(guide.pets);
  const stages = [...new Set(pets.map(([, pet]) => pet.unlock))].sort((a, b) => a - b);
  const [filter, setFilter] = useState<number | string>(
    initial ? (guide.pets[initial]?.unlock ?? (guide.flags[initial] ? '航标' : '补给')) : stages[0],
  );
  const [selected, setSelected] = useState(initial);
  const insets = useSafeAreaInsets();
  const choose = (key: number | string) => {
    setFilter(key);
    setSelected(undefined);
  };
  const list = pets.filter(([, entry]) => entry.unlock === filter);
  const active = list.find(([key]) => key === selected) ?? list[0];
  const items = filter === '补给' ? guide.supplies : guide.flags;
  return (
    <AppModal visible onClose={close} insets={insets} testID="isle-guide" cardStyle={s.modal}>
      <View style={s.bar}>
        <Text accessibilityRole="header" style={s.title}>
          浮岛图鉴
        </Text>
        <LogbookButton small />
        <IsleButton id="isle-guide-close" label="关闭图鉴" icon="close" iconOnly press={close} />
      </View>
      <View style={s.row}>
        {[...stages, '补给', '航标'].map(k => (
          <IsleButton
            key={k}
            id={'isle-tab-' + k}
            label={typeof k === 'number' ? k + ' 轮' : k}
            mini
            style={s.tab}
            press={() => choose(k)}
            tone={filter === k ? 'navy' : 'paper'}
          />
        ))}
      </View>
      {active ? (
        <View style={s.list}>
          <Text style={s.desc}>第 {filter} 轮起出现 · 点伙伴查看各星级效果</Text>
          <View style={s.grid}>
            {list.map(([k, pet]) => (
              <Pressable
                key={k}
                testID={'isle-guide-' + k}
                accessibilityRole="button"
                accessibilityLabel={pet.name}
                accessibilityState={{ selected: k === active[0] }}
                onPress={() => setSelected(k)}
                style={[s.cell, k === active[0] && s.mark]}
              >
                <Sprite id={k} size={54} />
                <Text style={s.name}>{pet.name}</Text>
              </Pressable>
            ))}
          </View>
          <View style={s.details} accessibilityLiveRegion="polite">
            <Text style={s.header}>
              {active[1].name} · {active[1].role} · {active[1].ability}
            </Text>
            {active[1].levels.map((v, i) => (
              <View key={i} style={s.info}>
                <View style={s.column}>
                  <Stars count={i + 1} />
                  <StatStrip attack={v.attack} health={v.health} small />
                </View>
                <Text style={s.body}>{v.detail}</Text>
              </View>
            ))}
          </View>
          {active[1].links?.length > 0 && (
            <>
              <Text style={s.header}>搭配建议</Text>
              {active[1].links.map(link => (
                <Pressable
                  key={link.other}
                  testID={'isle-link-' + link.other}
                  style={[s.info, s.details]}
                  accessibilityRole="button"
                  onPress={() => {
                    setFilter(guide.pets[link.other].unlock);
                    setSelected(link.other);
                  }}
                >
                  <Sprite id={link.other} size={40} />
                  <View style={s.content}>
                    <Text style={s.header}>
                      {guide.pets[link.other].name} · {link.name}
                    </Text>
                    <Text style={s.desc}>{link.detail}</Text>
                  </View>
                </Pressable>
              ))}
            </>
          )}
          <Text style={s.desc}>闪电表示攻击，爱心表示生命。这里展示基础值，已吃过的点心会额外计入实战数值。</Text>
        </View>
      ) : (
        <View style={s.list}>
          <Text style={s.desc}>
            {filter === '补给'
              ? '点心在本局一直生效。每名伙伴只能戴一件挂饰。'
              : '选择一名队员授旗。每轮双方航标相同，各自决定生效位置。'}
          </Text>
          {filter === '补给' && !!guide.summons && (
            <>
              <Text style={s.header}>战斗召唤物</Text>
              {Object.entries(guide.summons).map(([key, item]) => (
                <View key={key} style={[s.info, s.details]}>
                  <Sprite id={key} size={45} />
                  <View style={s.content}>
                    <Text style={s.header}>{item.name}</Text>
                    <Text style={s.desc}>{item.detail}</Text>
                  </View>
                </View>
              ))}
              <Text style={s.header}>点心与挂饰</Text>
            </>
          )}
          {Object.entries(items).map(([key, item]) => (
            <View key={key} style={[s.info, s.details, key === selected && s.mark]}>
              <Sprite id={key} size={52} />
              <View style={s.content}>
                <Text style={s.header}>
                  {item.name}
                  {guide.supplies[key] ? ' · ' + guide.supplies[key].kind : ''}
                </Text>
                <Text style={s.desc}>{item.detail}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
      <IsleButton id="isle-guide-return" label="返回备战" press={close} tone="green" />
    </AppModal>
  );
}
const s = StyleSheet.create({
  modal: { backgroundColor: c.cream, maxWidth: 498, padding: 12, gap: 9 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: c.ink, fontWeight: '900', fontSize: 22 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tab: { flexGrow: 1 },
  list: { gap: 9 },
  grid: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  cell: {
    flexGrow: 1,
    flexBasis: '29%',
    minHeight: 84,
    backgroundColor: c.paper,
    padding: 3,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: c.sand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { borderColor: c.teal, borderWidth: 2, backgroundColor: c.mintFog },
  name: { fontSize: 14, fontWeight: '700', color: c.ink },
  details: { borderRadius: 14, padding: 10, gap: 7, backgroundColor: c.paper },
  header: { fontSize: 16, color: c.teal, fontWeight: '900' },
  column: { gap: 3, alignItems: 'center', width: 54 },
  info: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  body: { flex: 1, fontSize: 14, lineHeight: 20, color: c.ink },
  desc: { fontSize: 13, lineHeight: 19, color: c.muted },
  content: { flex: 1, gap: 4 },
});
