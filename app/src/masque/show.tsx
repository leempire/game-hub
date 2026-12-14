import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { masqueColors as p } from '../theme';
import { useRun } from './director';
import { exact, factor, short } from './format';
import { Hand, Rack } from './rack';
import { Button, Coin, Line, Star, ui } from './ui';

export function Header() {
  const { r, c, shape: { w, area, u, top }, open, clip } = useRun();
  const boss = c.bosses[r.boss];
  const score = r.score;
  const percent = Math.min(100, Math.floor(100 * Number(score) / Number(r.target)));
  const size = u(16, 12), small = area < 670;
  return <View style={[s.header, ui.center, { width: w, height: top }]}>
    <View style={[ui.row, { width: area, gap: u(7, 3), paddingHorizontal: u(5) }]}>
      <Button label="返回游戏库" id="masque-leave" icon="chevron-back" tone="plain"
        onPress={() => open('leave')} size={size} />
      <Pressable onPress={() => open('route')} accessibilityRole="button" testID="masque-route"
        style={{ width: area * .189, height: top, justifyContent: 'center' }}>
        <Line size={size} color={p.gold} style={ui.heading}>{r.city} · {r.scene}</Line>
        <Line size={u(12, 11)} color={boss ? p.pink : p.pale}>
          {boss?.[0] ?? ('第 ' + r.station + ' 站　' + c.troupes[r.troupe][0])}  ›</Line>
      </Pressable>
      <Pressable style={[ui.fill, { justifyContent: 'center', gap: u(4), height: top }]}
        accessibilityRole="button" accessibilityLabel={'已得 ' + score + '，目标 ' + r.target}
        onPress={() => open('route')}>
        <View style={[ui.row, { justifyContent: 'center', gap: u(8) }]}>
          <Line size={u(21, 15)} color={p.mint} id="masque-score" style={{ flexShrink: 1 }}>{short(score, 7)}</Line>
          <Line color={p.dim} size={size}>/</Line>
          <Line size={u(20, 14)} color={p.ivory} id="masque-target" style={{ flexShrink: 1 }}>{short(r.target, 7)}</Line>
        </View>
        <View style={s.track}><View style={[s.bar, { width: `${percent}%` }]} /></View>
      </Pressable>
      <Pressable onPress={() => open('props')} style={[ui.center, ui.row, { height: top, width: u(90, 65), gap: 4 }]}
        accessibilityRole="button" accessibilityLabel={'金币 ' + r.money + '，道具 ' + r.props.length}>
        <Coin size={u(22, 16)} />
        <Line size={u(20, 15)} color={p.gold} id="masque-gold" style={{ flexShrink: 1 }}>{short(r.money, 5)}</Line>
      </Pressable>
      <Button tone="plain" size={size} text="牌型" id="masque-hands" onPress={() => open('hands')}
        icon={small ? undefined : 'layers-outline'} />
      <Button tone="plain" size={size} label="剧场菜单" icon="menu" id="masque-menu" onPress={() => open('menu')} />
    </View>
    {clip && <View style={StyleSheet.absoluteFill} />}
  </View>;
}

function Counter({ text, value, mult }: { text: string; value: string; mult?: boolean }) {
  const { shape: { u, area, strip } } = useRun();
  return <View style={[ui.row, ui.center, { width: area * .167, gap: u(7),
    height: strip - u(12), borderRadius: u(9), backgroundColor: mult ? p.berry : p.lapis }]}>
    {area > 704 && <Line size={u(12, 11)}>{text}</Line>}
    <Line id={mult ? 'masque-mult' : 'masque-chips'} size={u(22, 15)} style={{ flexShrink: 1 }}>{value}</Line>
  </View>;
}

function Equation() {
  const { picks, preview, previewError, retryPreview, r, c, clip, open, shape: { u, area, strip } } = useRun();
  const result = clip?.receipt ?? (picks.length ? preview : undefined);
  const event = clip?.receipt.events[clip.step];
  const size = u(15, 12);
  const last = r.last;
  const prompt = picks.length ? picks.length > r.maxPlay ? '本场最多出 ' + r.maxPlay + ' 张牌' :
    previewError || '正在预演…' : '选 1 到 ' + r.maxPlay + ' 张牌，预演得分';
  return <Pressable testID="masque-equation" style={[ui.row, ui.center, s.equation,
    { width: area * .94, gap: u(10, 4), height: strip, paddingHorizontal: u(7, 3) }]}
    accessibilityRole="button" onPress={() => {
      if (clip) return;
      if (picks.length && previewError) retryPreview();
      else if (result || (!picks.length && last)) open('details');
      else open('rules');
    }}>
    {result ? <>
      <View style={[ui.center, { width: area * .168 }]}>
        <Line size={size} color={p.gold} id="masque-combo" style={{ maxWidth: '100%' }}>
          {c.hands[result.hand][0]} Lv.{result.level}</Line>
        <Line size={u(12, 10)} color={p.pale}>{clip ? '结算中' : result.cards.length + ' 张计分 ›'}</Line>
      </View>
      <Counter text="底分" value={short((event ?? result).chips)} />
      <Line size={u(20, 14)}>×</Line>
      <Counter text="倍率" value={factor((event ?? result).mult)} mult />
      <Line size={u(20, 14)}>=</Line>
      <Line style={{ width: area * .134, textAlign: 'center' }} size={u(23, 16)}
        id="masque-points" color={p.gold} label={'得分 ' + exact(result.points)}>
        {event ? '···' : short(result.points, 7)}</Line>
      <View style={[ui.fill, ui.center]}>
        {event ? <>
          <Line size={size} color={p.gold}>{event.label}</Line>
          <Line size={u(12, 10)} color={p.mint}>{event.change}</Line>
        </> : <Line size={size} color={result.lead && !result.leadHit ? p.pink : p.mint}>
          {result.lead && !result.leadHit ? '领演未触发' : result.passes
            ? '达成目标' : '明细 ›'}</Line>}
      </View>
    </> : <>
      <Star size={u(17, 13)} />
      <Line size={size} style={{ flexShrink: 1 }} color={previewError ? p.pink : p.ivory}>{prompt}</Line>
      {!picks.length && <Line size={size} style={{ flexShrink: 1 }} color={p.gold}>{last
        ? '上手 · ' + c.hands[last.hand][0] + ' +' + short(last.points) + ' ›'
        : '玩法 ›'}</Line>}
    </>}
  </Pressable>;
}

function Controls() {
  const { shape: { area, w, foot, u }, picks, r, clip, skip, send, reset, open, busy,
    canPlay, canDiscard, play, discard } = useRun();
  const size = u(16, 12);
  const rank = r.sort === 'rank';
  const narrow = area < 630;
  const primary = { width: area * .212, height: Math.max(44, foot - u(9)), paddingHorizontal: u(8, 3) };
  return <View style={[ui.center, { height: foot, width: w, backgroundColor: p.shade }]}>
    {clip ? <Button tone="gold" icon="play-skip-forward" id="masque-skip" text="跳过结算"
      size={size} onPress={skip} style={{ width: area * .33 }} /> :
      <View style={[ui.row, { width: area, gap: u(10, 4), justifyContent: 'center', paddingHorizontal: 3 }]}>
        <Button text={narrow ? undefined : '手牌'} size={size} label="查看手牌" icon="eye-outline"
          id="masque-inspect" onPress={() => open('inspect')} />
        <Button icon={narrow ? undefined : 'swap-vertical'} text={rank ? '按花色' : '按点数'} size={size}
          disabled={busy} id="masque-sort" onPress={() => void send({ op: 'arrange', kind: rank ? 'suit' : 'rank' })} />
        <Button text={'弃牌  ' + r.discards} size={size + 1} icon="refresh" disabled={!canDiscard}
          id="masque-discard" tone="wine" style={primary} onPress={discard} />
        <Button text={'出牌  ' + r.plays} size={size + 1} icon="play" disabled={!canPlay}
          id="masque-play" tone="gold" style={primary} onPress={play} />
        <Button text={'清选 ' + picks.length} size={size} onPress={reset} disabled={busy || !picks.length}
          id="masque-reset" />
        <Button label="玩法" id="masque-help" size={size} icon="help-circle-outline" tone="plain" onPress={() => open('rules')} />
      </View>}
  </View>;
}

export function Show() {
  const { shape: { w, h, foot }, clip, skip } = useRun();
  return <View style={[ui.between, { width: w, height: h, flexDirection: 'column' }]}>
    <Header />
    <Rack />
    <Equation />
    <Hand />
    <Controls />
    {!!clip && <Pressable onPress={skip} accessibilityLabel="跳过" style={[StyleSheet.absoluteFill, { bottom: foot }]} />}
  </View>;
}

const s = StyleSheet.create({
  header: { backgroundColor: p.rail, borderBottomWidth: 1, borderColor: p.brass },
  track: { height: 5, borderRadius: 4, backgroundColor: p.sea, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: 4, backgroundColor: p.mint },
  equation: { borderRadius: 12, backgroundColor: p.rail, borderColor: p.brass, borderWidth: 1 },
});
