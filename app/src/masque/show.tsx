import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { masqueColors as p } from '../theme';
import { useRun } from './director';
import { exact, factor, short } from './format';
import { Hand, Rack } from './rack';
import { Button, Coin, Line, Star, ui } from './ui';

export function Header() {
  const { r, c, shape: { w, area, u, top }, open, clip, preview } = useRun();
  const boss = c.bosses[r.boss];
  const score = r.score;
  const percent = Math.min(100, Math.floor(1000 * Number(score) / Number(r.target)) / 10);
  const forecast = (clip?.receipt ?? preview)?.progress;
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
        <View style={s.track}>
          {forecast !== undefined && <View testID="masque-forecast" pointerEvents="none"
            style={[s.bar, { position: 'absolute', backgroundColor: p.gold, width: `${forecast / 10}%` }]} />}
          <View style={[s.bar, { width: `${percent}%` }]} />
        </View>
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

// 计分时只让框里的数字突出，外框、运算符和按钮的位置始终固定。
function Counter({ text, value, mult }: { text: string; value: string; mult?: boolean }) {
  const { clip, speed, shape: { u, area, strip } } = useRun();
  const [pulse] = useState(() => new Animated.Value(0));
  const playing = !!clip && !clip.paused && !!speed;
  useEffect(() => {
    if (!playing) {
      pulse.setValue(0);
      return;
    }
    pulse.setValue(1);
    const glow = Animated.timing(pulse, { toValue: 0, duration: 185 / speed,
      easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    glow.start();
    return () => glow.stop();
  }, [pulse, playing, value, speed]);
  const tight = area < 820;
  return <View style={[ui.row, ui.center, { width: area * .167, gap: u(7),
    height: strip - u(12), borderRadius: u(9), backgroundColor: mult ? p.berry : p.lapis }]}>
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: u(9),
      backgroundColor: p.paper, opacity: pulse.interpolate({ inputRange: [0,1], outputRange: [0,.23] }) }]} />
    {!tight && <Line size={u(12, 11)}>{text}</Line>}
    <Animated.View style={{ flexShrink: 1, transform: [{ scale: pulse.interpolate({
      inputRange: [0,1], outputRange: [1,tight ? 1.06 : 1.12],
    }) }] }}>
      <Line id={mult ? 'masque-mult' : 'masque-chips'} size={u(22, 15)}
        label={text + ' ' + value}>{value}</Line>
    </Animated.View>
  </View>;
}

function Equation() {
  const { picks, preview, previewError, retryPreview, r, c, clip, open, shape: { u, area, strip } } = useRun();
  const result = clip?.receipt ?? (picks.length ? preview : undefined);
  const event = clip?.receipt.events[clip.step];
  const points = event ? event.subtotal : result?.points;
  const gap = result?.gap === undefined ? '' : short(result.gap, 5);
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
        <Line size={u(12, 10)} color={p.pale}>{clip ? (event ? '第 ' + (clip.step + 1) + ' 步' : '本手得分') : result.cards.length + ' 张计分 ›'}</Line>
      </View>
      <Counter text="底分" value={short((event ?? result).chips)} />
      <Line size={u(20, 14)}>×</Line>
      <Counter text="倍率" value={factor((event ?? result).mult)} mult />
      <Line size={u(20, 14)}>=</Line>
      <Line style={{ width: area * .134, textAlign: 'center' }} size={u(23, 16)}
        id="masque-points" color={event ? p.ivory : p.gold} label={'得分 ' + exact(points ?? result.points)}>
        {points === undefined ? '···' : short(points, 7)}</Line>
      <View style={[ui.fill, ui.center]}>
        {event ? <>
          <Line id="masque-source" size={size} color={p.gold} style={s.reason}>{event.label}</Line>
          <Line id="masque-change" size={u(12, 10)} color={p.mint} style={s.reason}>{event.change}</Line>
        </> : result.lead && !result.leadHit
          ? <Line size={size} color={p.pink}>领演未触发</Line>
          : result.passes
            ? <Line size={size} color={p.mint}>达成目标</Line>
            : gap ? <>
              <Line size={u(12, 10)} color={p.pale}>还差 ›</Line>
              <Line size={size} color={p.gold} id="masque-gap" style={s.reason}>{gap}</Line>
            </> : <Line size={size} color={p.mint}>明细 ›</Line>}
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

function Playback() {
  const { clip, stepClip, pauseClip, skip, shape: { area, u } } = useRun();
  if (!clip) return null;
  const n = clip.receipt.events.length;
  const pen = clip.receipt.events[clip.step];
  return <View style={[ui.row, ui.center, { width: area, gap: u(10, 5), paddingHorizontal: 8 }]}>
    <Button id="masque-prev-step" label="上一步" icon="play-back" onPress={() => stepClip(-1)} disabled={!clip.step} />
    <Button id="masque-pause-step" tone="mint" size={u(15, 12)}
      icon={clip.paused ? 'play' : 'pause'} text={clip.paused ? '继续' : '暂停'}
      style={{ width: u(94, 78) }} onPress={pauseClip} />
    <Button id="masque-next-step" label="下一步" icon="play-forward" disabled={clip.step >= n} onPress={() => stepClip(1)} />
    <View style={[ui.fill, { maxWidth: u(340, 138), gap: 4 }]}>
      <View style={[ui.row, { gap: 4 }]}>
        <Line size={u(13, 11)} color={p.pale} id="masque-step">
          {Math.min(clip.step + 1, n)} / {n}
        </Line>
        <Line style={{ flex: 1, textAlign: 'right' }} color={p.gold} size={u(14, 11)}>
          {pen ? pen.label + '  ' + pen.change : '得分  ' + short(clip.receipt.points, 7)}
        </Line>
      </View>
      <View style={s.track}><View style={[s.bar, { width: `${Math.min(100, (clip.step + 1) * 100 / n)}%` }]} /></View>
    </View>
    <Button tone="gold" icon="play-skip-forward" id="masque-skip" text="跳过结算"
      size={u(15, 12)} onPress={skip} />
  </View>;
}

function Controls() {
  const { shape: { area, w, foot, u }, picks, r, clip, send, reset, open, busy,
    canPlay, canDiscard, play, discard } = useRun();
  const size = u(16, 12);
  const rank = r.sort === 'rank';
  const narrow = area < 630;
  const primary = { width: area * .212, height: Math.max(44, foot - u(9)), paddingHorizontal: u(8, 3) };
  return <View style={[ui.center, { height: foot, width: w, backgroundColor: p.shade }]}>
    {clip ? <Playback /> :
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
  reason: { width: '100%', textAlign: 'center' },
  equation: { borderRadius: 12, backgroundColor: p.rail, borderColor: p.brass, borderWidth: 1 },
});
