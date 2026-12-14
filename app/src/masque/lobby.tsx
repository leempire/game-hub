import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { masqueColors as p } from '../theme';
import { MaskCard, Portrait } from './cards';
import { useRun, useStage } from './director';
import { short } from './format';
import { Company } from './rack';
import { Header } from './show';
import type { Start } from './types';
import { Button, Coin, Line, Sheet, Star, ui } from './ui';

function Flourish({ text }: { text: string }) {
  const { shape: { u } } = useStage();
  return <View style={[ui.row, { gap: u(9), alignSelf: 'stretch' }]}>
    <View style={s.hairline} /><Star size={u(14, 10)} />
    <Line size={u(14, 11)} color={p.gold} style={{ letterSpacing: u(2) }}>{text}</Line>
    <Star size={u(14, 10)} /><View style={s.hairline} />
  </View>;
}

export function Foyer() {
  const { open, send, book, c, shape: { area, h, u, top } } = useStage();
  const size = u(17, 13), portraitH = Math.round(Math.min(h * .49, u(180)));
  return <View style={[ui.center, { width: area, height: h }]}>
    <View style={[ui.between, { position: 'absolute', top: 0, width: '100%', paddingHorizontal: u(8), height: top }]}>
      <Button icon="chevron-back" text="游戏库" size={size - 1} id="masque-leave" tone="plain" onPress={() => open('leave')} />
      <Button icon="settings-outline" label="剧场菜单" size={size} id="masque-menu" tone="plain" onPress={() => open('menu')} />
    </View>
    <View style={[ui.row, { gap: u(47), marginTop: u(8) }]}>
      <View style={[ui.center, { width: area * .45, gap: u(8) }]}>
        <View style={[ui.center, { height: portraitH + u(24), width: area * .45 }]}>
          {['rose', 'phoenix', c.masks.daybreak ? 'daybreak' : 'lantern'].map((key, i) => {
            const turn = [-1, 1, 0][i];
            return <View key={key} style={{ position: 'absolute', top: Math.abs(turn) * u(21),
              transform: [{ translateX: turn * portraitH * .50 }, { rotate: (turn * 15) + 'deg' }] }}>
              <MaskCard a={c.masks[key]} h={portraitH} wing={turn !== 0} />
            </View>;
          })}
        </View>
        <Line size={u(52, 29)} style={[ui.heading, s.title, { letterSpacing: u(8), marginLeft: u(8) }]}>奇面剧场</Line>
        <View style={{ width: '100%', paddingVertical: u(4), paddingHorizontal: 4, borderRadius: 8,
          backgroundColor: p.veil }}><Flourish text="六站巡演 · 十八场好戏" /></View>
      </View>
      <View style={[ui.outline, { width: area * .34, gap: u(9, 5), padding: u(17, 8) }]}>
        <Button tone="gold" size={size + 3} text="开始巡演" icon="play" id="masque-start"
          style={{ height: u(57, 44) }}
          onPress={() => void send({ op: 'start', troupe: 'light', difficulty: 'tour', mode: 'fresh' })} />
        <Button tone="teal" size={size} text="选择剧团与难度" id="masque-setup" onPress={() => open('setup')} />
        <Button tone="dark" size={size} text="一手试演" icon="sparkles-outline" id="masque-trials" onPress={() => open('trials')} />
        <View style={[ui.row, { gap: u(7) }]}>
          <Button text="图鉴" size={size} onPress={() => open('album')} style={{ flex: 1 }} id="masque-album" />
          <Button text="玩法" size={size} onPress={() => open('rules')} style={{ flex: 1 }} id="masque-help" />
        </View>
        {h > 330 && <Pressable accessibilityRole="button" onPress={() => open('stats')}
          style={[ui.center, { minHeight: 44 }]}>
          <Line color={p.pale} size={size - 1}>已收录 {book.found.length} / {Object.keys(c.masks).length} 张戏面　›</Line>
        </Pressable>}
      </View>
    </View>
  </View>;
}

export function Setup() {
  const { r, c, open, send, shape: { u, w } } = useStage();
  const [troupe, setTroupe] = useState(r?.troupe ?? 'light');
  const [difficulty, setDifficulty] = useState(r?.difficulty ?? 'tour');
  const [mode, setMode] = useState<Start['mode']>('fresh');
  const [seed, setSeed] = useState(r?.seed ?? '');
  const plan: Start = { op: 'start', troupe, difficulty, mode, seed: mode === 'seed' ? seed : undefined };
  const selected = c.troupes[troupe];
  const start = () => {
    if (r && r.phase !== 'end') open({ restart: plan });
    else void send(plan);
  };
  return <Sheet title="定制巡演" wide full actions={<>
    <Button id="masque-daily" size={14} tone={mode === 'daily' ? 'mint' : 'dark'}
      text="今日场" onPress={() => setMode(mode === 'daily' ? 'fresh' : 'daily')} />
    <Button id="masque-seed" size={14} tone={mode === 'seed' ? 'mint' : 'dark'}
      text="场次码" onPress={() => setMode(mode === 'seed' ? 'fresh' : 'seed')} />
    <Button id="masque-begin" tone="gold" text={mode === 'daily' ? '参加今日场' : '开始巡演'}
      disabled={mode === 'seed' && !seed} onPress={start} style={{ minWidth: w * .21 }} />
  </>}>
    {mode === 'seed' && <TextInput value={seed} onChangeText={s => setSeed(s.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
      style={[ui.outline, { height: 46, color: p.ivory, fontSize: 17, paddingHorizontal: 13 }]}
      accessibilityLabel="场次码" testID="masque-code" autoCapitalize="characters" autoCorrect={false}
      placeholder="输入 1 到 12 位字母或数字" placeholderTextColor={p.pale} maxLength={12} />}
    {mode === 'daily' && <Text style={ui.paragraph}>每天北京时间零点更换场次。相同剧团和难度从同一手牌开始。</Text>}
    <View style={[ui.row, { justifyContent: 'space-between' }]}>
      {Object.entries(c.troupes).map(([key, [name, mask]]) => {
        const active = key === troupe;
        return <Pressable key={key} onPress={() => setTroupe(key)} accessibilityRole="button" accessibilityLabel={name}
          accessibilityState={{ selected: active }} testID={'masque-troupe-' + key}
          style={[ui.center, ui.outline, { width: `${94 / Object.keys(c.troupes).length}%`, paddingVertical: u(5), gap: u(4),
            borderColor: active ? p.gold : p.ink, backgroundColor: active ? p.gold : p.ink }]}>
          <Portrait a={c.masks[mask]} size={Math.min(u(68, 49), w * .091)} />
          <Line size={u(15, 12)} color={active ? p.ink : p.pale}>{name}</Line>
        </Pressable>;
      })}
    </View>
    <View style={ui.slot}>
      <View style={[ui.row, { gap: 6 }]}>
        <Coin /><Line color={p.gold}>{selected[3]}　{selected[0]}</Line>
        <Line style={{ flexShrink: 1 }}>{selected[2]}</Line>
      </View>
      <Text style={[ui.paragraph, { color: p.mint }]}>{c.masks[selected[1]].name}　{c.masks[selected[1]].text}</Text>
      {!!c.masks[selected[1]].reverse && <Text style={[ui.paragraph, { color: p.lilac }]}>
        {c.masks[selected[1]].reverse?.name}　{c.masks[selected[1]].reverse?.text}</Text>}
    </View>
    <View style={[ui.row, { gap: 8 }]}>
      {Object.entries(c.difficulty).map(([key, [name]]) => <Button key={key} id={'masque-diff-' + key} text={name}
        style={{ flex: 1 }} tone={key === difficulty ? 'mint' : 'dark'} onPress={() => setDifficulty(key)} />)}
    </View>
    <Text style={ui.paragraph}>{c.difficulty[difficulty][1]}</Text>
  </Sheet>;
}

export function Poster() {
  const { r, c, open, send, shape: { area, u, w, h, foot } } = useRun();
  const { boss, finale, prize, invite, road, target } = r;
  const size = u(17, 13), line = c.bosses[finale];
  const company = Math.min(u(92), h * .22);
  return <View style={[ui.between, { width: w, height: h, flexDirection: 'column' }]}>
    <Header />
    <Company h={company} max={area * .68} />
    <View style={[ui.outline, ui.row, { width: area * .87, padding: u(17, 8), gap: u(18) }]}>
      <View style={[ui.center, { width: '40%', gap: u(6) }]}>
        <Flourish text={'第 ' + r.station + ' 站'} />
        <Line size={u(26, 16)} style={ui.heading}>{r.city} · {r.scene}</Line>
        <Line size={size} color={p.mint}>目标 {short(target, 8)}　奖金 {prize}</Line>
      </View>
      <View style={[ui.fill, { gap: u(4) }]}>
        <Line color={boss ? p.pink : p.gold} size={size + 1}>{boss ? '首演限制' : '本站首演预告'} · {line[0]}</Line>
        <Text numberOfLines={2} style={[ui.paragraph, { fontSize: size, lineHeight: size * 1.52 }]}>{line[1]}</Text>
        {!!road && <Line color={p.pale} size={size - 1}>路演会跳过本场和夜市，补满回声</Line>}
        {!!invite && <Line color={p.pale} size={size - 1}>加场目标 {short(invite, 8)}，奖金多 6 金币</Line>}
      </View>
    </View>
    <View style={[ui.row, { height: foot, gap: u(11) }]}>
      <Button text="牌库" size={size} onPress={() => open('deck')} />
      {(!!invite || !!road) && <Button tone="wine" id="masque-special" size={size}
        text={road ? '路演 +' + road + ' 金币' : '挑战加场'} icon="star"
        onPress={() => void send({ op: 'enter', choice: road ? 'road' : 'high' })} />}
      <Button tone="gold" id="masque-enter" size={size + 1} text="开演" icon="play"
        style={{ width: area * .25 }} onPress={() => void send({ op: 'enter', choice: 'normal' })} />
    </View>
  </View>;
}

export function Curtain() {
  const { r, c, open, send, shape: { area, h, u, foot } } = useRun();
  const success = r.phase === 'clear';
  const size = u(17, 13);
  return <View style={[ui.center, { width: area, height: h, gap: u(15) }]}>
    <View style={{ position: 'absolute', top: 0, right: 3 }}>
      <Button icon="menu" label="剧场菜单" tone="plain" id="masque-menu" onPress={() => open('menu')} />
    </View>
    <View style={[ui.outline, ui.center, { width: area * .82, padding: u(22), gap: u(11) }]}>
      <Flourish text={c.troupes[r.troupe][0] + ' · ' + c.difficulty[r.difficulty][0] + ' · ' + r.seed} />
      <Line color={p.gold} size={u(36, 26)} style={ui.heading} id="masque-curtain">
        {success ? '巡演圆满' : r.won ? '加演落幕' : '在' + r.city + '谢幕'}</Line>
      <Line size={size}>第 {r.stage + 1} 场　{short(r.score, 8)} / {short(r.target, 8)}　·　最高一手 {short(r.best, 8)}</Line>
      <View style={[ui.row, { gap: u(9) }]}>
        <Button text="结算明细" onPress={() => open('details')} />
        <Button text="巡演记录" onPress={() => open('stats')} />
        <Button text="戏面图鉴" onPress={() => open('album')} />
      </View>
    </View>
    <View style={[ui.row, { gap: u(12), height: foot }]}>
      <Button text="回游戏库" onPress={() => open('leave')} />
      <Button text="新巡演" size={size} onPress={() => open('setup')} id="masque-new" tone="teal" />
      {success ? <Button text="继续加演" id="masque-encore" tone="gold" size={size}
        onPress={() => void send({ op: 'encore' })} /> :
        <Button text="重试本场次" id="masque-restart" size={size} tone="gold"
          onPress={() => void send({ op: 'start', mode: 'seed', seed: r.seed, troupe: r.troupe, difficulty: r.difficulty })} />}
    </View>
  </View>;
}

const s = StyleSheet.create({
  hairline: { flex: 1, height: 1, backgroundColor: p.brass },
  title: { textShadowRadius: 5, textShadowColor: p.shadow, textShadowOffset: { width: 0, height: 2 } },
});
