import React from 'react';
import { Pressable, View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { harvestColors as c } from '../theme';
import { amount, clock } from './farm';
import { Label, Key, s, Meter, type Layout, type Glyph } from './ui';

const icons: Glyph[] = ['leaf', 'receipt', 'cog'];
const tones = [c.mint, c.gold, c.paper];
export function Rally({ game, state, width }: Layout) {
  const d = state.me.draft,
    config = game.v.data.rush,
    m = state.match,
    r = m.rush;
  if (!d || !config || !r) return null;
  const remaining = Math.ceil((r.limit - m.frame) / game.v.data.rules.rate);
  const busy = !d.available || !state.connected || state.pending !== -1;
  const landscape = width >= 560;
  return (
    <>
      <View style={s.row}>
        <View style={s.fill}>
          <Label id="harvest-rush-time" style={s.gold}>
            {clock(remaining)}　{r.grade ? r.name : '磨坊 ' + m.mills + '/5'}
          </Label>
          <Label id="harvest-rush-count" small>
            {d.available ? '可选 ' + d.available + ' 次 · 三选一' : '暂无改装机会'}
          </Label>
        </View>
        <Key
          id="reroll"
          icon="shuffle"
          label={'换牌 ' + d.rerolls}
          disabled={busy || !d.rerolls}
          press={() => game.draft(-1)}
        />
      </View>
      {d.available > 0 && (
        <View style={{ flexDirection: landscape ? 'row' : 'column', gap: 6 }}>
          {d.offer.map((id, k) => {
            const card = config.cards[id],
              track = config.tracks[k];
            const trigger = d.branches[k] + 1 === config.combo;
            return (
              <Pressable
                testID={'harvest-draft-' + k}
                key={k}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={track.name + ' ' + card.name + ' ' + card.note}
                onPress={() => game.draft(k)}
                style={({ pressed }) => [
                  s.box,
                  {
                    flex: landscape ? 1 : undefined,
                    minWidth: 0,
                    height: landscape ? 102 : 82,
                    padding: 9,
                    justifyContent: 'space-between',
                    opacity: pressed || busy ? 0.68 : 1,
                    borderColor: tones[k],
                  },
                ]}
              >
                <View style={s.row}>
                  <Ionicons name={icons[k]} size={18} color={tones[k]} />
                  <Label style={[s.fill, { color: tones[k] }]}>
                    {track.name} · {card.name}
                  </Label>
                  <Label small>
                    {d.levels[id] + 1}/{config.maxLevel}
                  </Label>
                </View>
                <Label id={'harvest-effect-' + k} small>
                  {card.note}
                </Label>
                <Label small style={{ color: tones[k] }}>
                  {trigger
                    ? '本次解锁组合'
                    : d.branches[k] >= config.combo
                      ? '组合生效中'
                      : '同系 ' + d.branches[k] + '/' + config.combo}
                  　＋
                </Label>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={[s.box, { padding: 10, gap: 8 }]}>
        <View style={s.row}>
          <Label id="harvest-rush-score" style={[s.fill, s.gold]}>
            全队 {amount(m.stock)} 份
          </Label>
          <Key id="rally-team" press={() => game.open('score')} label="车队" />
        </View>
        {r.thresholds.map((v, i) => (
          <View key={i} style={s.row}>
            <Label small style={{ width: 46, color: m.stock >= v ? c.mint : c.paper }}>
              {config.grades[i + 1]}
            </Label>
            <View style={s.fill}>
              <Meter p={Math.min(1, m.stock / v)} />
            </View>
            <Label small id={'harvest-rush-tier-' + i} style={{ width: 82, textAlign: 'right' }}>
              {amount(v, true)} 份
            </Label>
          </View>
        ))}
      </View>
      {config.tracks.map((t, i) => (
        <View key={i} style={[s.box, { padding: 10, gap: 4 }]}>
          <Label style={{ color: d.branches[i] >= config.combo ? c.mint : c.paper }}>
            {t.name} · {d.branches[i]} 次
          </Label>
          <Label small>
            同系 {config.combo} 次 · {t.perk}
          </Label>
          {config.cards.map((card, j) =>
            d.levels[j] && Math.floor(j / 4) === i ? (
              <Label small key={j}>
                {card.name} {d.levels[j]} 级 · 每级{card.note}
              </Label>
            ) : null,
          )}
        </View>
      ))}
      <Text style={s.note}>
        三分钟内修复五座磨坊即可获得铜穗。达标后继续积累产量。每人开局一次改装，之后每座磨坊各一次，交满{' '}
        {config.orders.join('、')} 单再各加一次。改装只对自己生效，可留着以后选。打开面板时比赛仍在继续。
      </Text>
    </>
  );
}
