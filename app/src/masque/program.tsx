import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { masqueColors as p } from '../theme';
import { Pair } from './Pair';
import { MaskCard, PlayingCard, rarity, Suit } from './cards';
import { useRun, useStage } from './director';
import { exact, factor, short, title } from './format';
import type { Catalog, Receipt } from './types';
import { Badge, Button, Line, Note, Sheet, ui } from './ui';

export const allMasks = { timing: '', rarity: -1, owned: 0, dual: false };
type Filter = typeof allMasks;

function matching(c: Catalog, found: string[], filter: Filter) {
  return Object.keys(c.masks).filter(k => {
    const a = c.masks[k];
    return (!filter.dual || !!a.reverse)
      && (!filter.timing || a.timing === filter.timing)
      && (filter.rarity < 0 || a.rarity === filter.rarity)
      && (!filter.owned || found.includes(k) === (filter.owned === 1));
  });
}

export function AlbumFilter({ filter, change }: { filter: Filter; change: (next: Filter) => void }) {
  const { c, book, close } = useStage();
  const count = matching(c, book.found, filter).length;
  const timings = ['', ...new Set(Object.values(c.masks).map(a => a.timing))];
  const status = ['全部', '已收录', '未收录'];
  return <Sheet title={'筛选戏面　' + count + ' 张'} full wide actions={<>
    <Button id="masque-filter-reset" text="清空条件" onPress={() => change(allMasks)} />
    <Button id="masque-filter-apply" text={'看结果　' + count} onPress={close} tone="gold" />
  </>}>
    <Line color={p.pale}>触发时机</Line>
    <View style={[ui.wrap, { justifyContent: 'flex-start' }]}>
      {timings.map((key,i) => <Button key={key} id={'masque-timing-' + i}
        text={key || '全部'} onPress={() => change({ ...filter, timing: key })}
        tone={key === filter.timing ? 'mint' : 'dark'} />)}
    </View>
    <Line color={p.pale}>稀有度</Line>
    <View style={[ui.wrap, { justifyContent: 'flex-start' }]}>
      {['全部', ...c.rarity].map((v,i) => <Button key={i} id={'masque-rarity-' + i} text={v}
        onPress={() => change({ ...filter, rarity: i - 1 })} tone={filter.rarity === i - 1 ? 'mint' : 'dark'} />)}
    </View>
    <Line color={p.pale}>巡演收录情况</Line>
    <View style={[ui.wrap, { justifyContent: 'flex-start' }]}>
      <Button id="masque-only-dual" text="只看双面" onPress={() => change({ ...filter, dual: !filter.dual })}
        tone={filter.dual ? 'mint' : 'dark'} />
      {status.map((v,i) => <Button key={i} id={'masque-owned-' + i} text={v}
        onPress={() => change({ ...filter, owned: i })} tone={filter.owned === i ? 'mint' : 'dark'} />)}
    </View>
  </Sheet>;
}

export function Album({ page: requested, view, filter }: { page: number; view: (index: number) => void; filter: Filter }) {
  const { book, c, open, shape: { u, h } } = useStage();
  const tile = Math.min(u(105, 75), Math.max(73, Math.floor((h - u(98, 78) - 112) / 2)));
  const keys = matching(c, book.found, filter);
  const active = [filter.dual && '双面', filter.timing, c.rarity[filter.rarity], ['', '已收录', '未收录'][filter.owned]].filter(Boolean);
  const n = 16;
  const pages = Math.max(1, Math.ceil(keys.length / n));
  const page = Math.min(requested, pages - 1);
  const shown = keys.slice(n * page, n * (page + 1));
  return <Sheet title={active.length ? active.join(' · ') + '　' + keys.length + ' 张' : '戏面图鉴　' + book.found.length + ' / ' + keys.length} wide full
    actions={<>
      <Button icon="chevron-back" text="上一页" disabled={page === 0} onPress={() => view(page - 1)} />
      <Line style={{ minWidth: 74, textAlign: 'center' }}>{page + 1} / {pages}</Line>
      <Button icon="chevron-forward" text="下一页" id="masque-page-next" disabled={page >= pages - 1}
        onPress={() => view(page + 1)} />
      <Button text="筛选" icon="options-outline" id="masque-filter" onPress={() => open('albumFilter')}
        tone={active.length ? 'mint' : 'teal'} />
      <Button text="记录" onPress={() => open('stats')} />
    </>}>
    <View style={[ui.wrap, { alignSelf: 'center', maxWidth: 8 * Math.round(tile * .76) + 57 }]}>
      {!shown.length && <Note title="没有符合条件的戏面" text="点下方的筛选，试试减少一个条件。" />}
      {shown.map(key => {
        const a = c.masks[key];
        return <Pressable key={key} style={ui.center} testID={'masque-album-' + key}
          accessibilityRole="button" accessibilityLabel={a.name} onPress={() => open({ mask: key, album: true })}>
          <MaskCard h={tile} a={a} />
          <Line color={book.found.includes(key) ? p.gold : p.pale} size={12} style={{ marginTop: 4 }}>
            {book.found.includes(key) ? '已收录' : a.timing}</Line>
        </Pressable>;
      })}
    </View>
  </Sheet>;
}

function Arrows({ kind, index, count }: { kind: 'mask' | 'card'; index: number; count: number }) {
  const { reorder } = useRun();
  return <>
    <Button label="左移一位" icon="arrow-back" id="masque-left" disabled={index === 0}
      onPress={() => reorder(kind, index, index - 1)} />
    <Button label="右移一位" icon="arrow-forward" id="masque-right" disabled={index === count - 1}
      onPress={() => reorder(kind, index, index + 1)} />
  </>;
}

export function AboutMask({ mask, album }: { mask: string; album?: boolean }) {
  const { c, r, lead, data, setLead, send, open, shape: { u } } = useStage();
  const a = c.masks[mask];
  const idx = r?.masks.findIndex(m => mask === m.key) ?? -1;
  const held = album ? undefined : r?.masks[idx];
  const growth = held?.grow;
  const changes = growth && [growth[0] && ('底分 +' + growth[0]), growth[1] && ('倍率 +' + growth[1]),
    growth[2] !== 100 && '倍率 ×' + factor(growth[2])].filter(Boolean).join('　');
  return <Sheet title={a.reverse ? a.name + '　/　' + a.reverse.name : a.name} wide={!!a.reverse}
    actions={held && r && <>
    {!!data?.allowed.includes('reorder') && r.masks.length > 1 &&
      <Arrows kind="mask" index={idx} count={r.masks.length} />}
    {r.phase === 'show' && !!a.reverse && <Button text={held.flip ? held.night ? '翻至昼面' : '翻至夜面' : '本场已翻'}
      id="masque-flip" icon="sync-outline" tone="mint" disabled={!held.flip}
      onPress={() => void send({ op: 'flip', key: mask })} />}
    {r.phase === 'show' && a.lead && <Button text={lead === mask ? '取消领演' : '设为领演'}
      id="masque-lead" disabled={!held.lead} tone="gold" onPress={() => setLead(mask)} />}
    {r.phase === 'store' && <Button text={'出售 +' + held.price} id="masque-sell"
      tone="wine" onPress={() => open({ sell: mask })} />}
    <Button text="图鉴" onPress={() => open('album')} />
  </>}>
    {a.reverse ? <Pair mask={mask} held={held} /> : <View style={[ui.row, { gap: 16 }]}>
      <MaskCard a={a} h={u(169, 120)} foil={held?.foil} />
      <View style={[ui.fill, { gap: 9 }]}>
        <View style={[ui.row, { gap: 7 }]}>
          <Badge color={rarity[a.rarity]} text={c.rarity[a.rarity]} /><Badge color={p.mint} text={a.timing} />
        </View>
        <Text style={ui.paragraph}>{a.text}</Text>
        {!!growth && <Line color={p.gold}>当前　{changes || '尚未成长'}</Line>}
        {!!held?.foil && <Text style={ui.sub}>{c.finishes[held.foil].join('　')}</Text>}
        <Text style={[ui.paragraph, { color: p.pale, fontSize: 13, lineHeight: 19 }]}>
          {!a.lead ? '常驻效果，不能领演' : held && r?.phase === 'show' && !held.lead
            ? '当前回声不足或本场禁止领演' : '领演消耗 1 回声，重复本手的戏面效果。'}</Text>
      </View>
    </View>}
  </Sheet>;
}

export function AboutCard({ id }: { id: number }) {
  const { c, r, toggle, picks, clear, shape: { u } } = useRun();
  const idx = r.hand.findIndex(card => card.id === id);
  const card = r.deck.find(card => card.id === id)!;
  return <Sheet title={title(c, card)} actions={idx >= 0 && r.phase === 'show' && <>
    <Arrows kind="card" index={idx} count={r.hand.length} />
    <Button text={picks.includes(id) ? '取消选择' : '选这张'} tone="gold" onPress={() => { toggle(id); clear(); }} />
  </>}>
    <View style={[ui.row, { gap: 16 }]}>
      <PlayingCard card={card} rank={c.ranks[card.rank]} h={u(151, 102)}
        mark={card.mark && c.marks[card.mark][0]} sealed={r.sealed.includes(id)} />
      <View style={[ui.fill, { gap: 9 }]}>
        <Line size={17} color={p.blue}>底分 +{c.rules.cardPoints[card.rank]}</Line>
        {card.mark ? <Note title={c.marks[card.mark][0]} text={c.marks[card.mark][1]} /> :
          <Text style={ui.sub}>普通牌，没有印记</Text>}
        {!!r.boss && <Note title={c.bosses[r.boss][0]} text={c.bosses[r.boss][1]} color={p.pink} />}
      </View>
    </View>
  </Sheet>;
}

export function Deck({ inspect }: { inspect?: boolean }) {
  const { c, r, picks, open, shape: { u } } = useRun();
  const [all, toggle] = useState(r.phase !== 'show');
  const cards = inspect ? r.hand : r.deck.filter(v => all || r.remaining.includes(v.id))
    .sort((a, b) => a.suit - b.suit || b.rank - a.rank);
  return <Sheet wide full title={(inspect ? '手牌' : all ? '完整牌组' : '剩余牌库') + ' · ' + cards.length + ' 张'}
    actions={!inspect && r.phase === 'show' && <>
      <Button tone={all ? 'dark' : 'mint'} text={'剩余 ' + r.remaining.length} onPress={() => toggle(false)} />
      <Button tone={all ? 'mint' : 'dark'} text={'全部 ' + r.deck.length} onPress={() => toggle(true)} />
    </>}>
    {inspect ? <Text style={ui.sub}>点牌查看印记、选牌或移动顺序。</Text> :
      <View style={[ui.row, ui.center, { gap: u(22) }]}>
        {c.suits.map((name, i) => <View key={name} style={[ui.row, { gap: 6 }]}>
          <Suit size={18} suit={i} /><Line>{name} {cards.filter(v => v.suit === i).length}</Line>
        </View>)}
      </View>}
    <View style={ui.wrap}>
      {cards.map(card => <Pressable key={card.id} testID={'masque-view-' + card.id}
        accessibilityRole="button" accessibilityLabel={title(c, card)} onPress={() => open({ card: card.id })}>
        <PlayingCard card={card} rank={c.ranks[card.rank]} h={u(inspect ? 134 : 82, 68)}
          chosen={picks.includes(card.id)} mark={card.mark && c.marks[card.mark][0]} sealed={r.sealed.includes(card.id)} />
      </Pressable>)}
    </View>
  </Sheet>;
}

export function Hands() {
  const { r, c, preview } = useRun();
  return <Sheet wide full title="牌型 · 底分与倍率">
    {Object.entries(c.hands).map(([key, [name, , , chips, mult, example]]) => {
      const [base, rate] = r.bases[key];
      return <View key={key} style={[ui.slot, preview?.hand === key && { backgroundColor: p.sea }]}>
        <View style={[ui.between, { gap: 6 }]}>
          <Line style={{ width: '25%' }} color={p.gold}>{name} Lv.{r.levels[key]}</Line>
          <Line style={{ width: '20%' }}>{base} × {rate}</Line>
          <Line style={{ width: '31%' }} color={p.mint}>升级　+{chips} / +{mult}</Line>
          <Line style={{ flexShrink: 1 }}>已出 {r.counts[key]} 次</Line>
        </View>
        <Text style={ui.sub}>{example}</Text>
      </View>;
    })}
  </Sheet>;
}

export function Details() {
  const { r, preview } = useRun();
  const result = preview ?? r.last;
  return <Sheet wide full title={preview ? '本手预演' : '演出明细'}>
    {r.payout && ['store', 'clear'].includes(r.phase) && <View style={ui.slot}>
      <Line color={p.gold}>演出收入　+{Object.values(r.payout).reduce((s, n) => s + n, 0)} 金币</Line>
      <Text style={ui.paragraph}>{Object.entries(r.payout).map(([k, value]) => k + ' +' + value).join('　')}</Text>
    </View>}
    {result && <ScoreDetail result={result} preview={!!preview} />}
  </Sheet>;
}

export function ScoreDetail({result,preview=false}: {result: Receipt;preview?: boolean}) {
  const {c}=useStage();
  return <>
      <View style={[ui.slot, { gap: 6 }]}>
        <View style={ui.between}>
          <Line color={p.gold} size={17}>{c.hands[result.hand][0]} Lv.{result.level}</Line>
          <Line color={p.pale}>{result.events.length} 步</Line>
        </View>
        <Line size={21} color={p.mint} id="masque-full-score">得分 {exact(result.points)}</Line>
        {preview && result.gap !== undefined && <Line color={p.gold}>
          {result.passes ? '本手可以达成目标' : '本手打出后还差 ' + exact(result.gap)}
        </Line>}
      </View>
      <Line>底分 {exact(result.chips)}　×　倍率 {factor(result.mult, true)}</Line>
      <Line>亮灯 {result.lights} 张　·　结算后 {result.charge} 回声　·　金币 {result.income >= 0 ? '+' : ''}{result.income}</Line>
      {result.lead && !result.leadHit && <Line color={p.pink}>本手没有触发领演效果，仍会消耗回声</Line>}
      {result.events.map((e, i) => <View key={i} style={[ui.slot, ui.row, { gap: 6 }]}>
        <View style={{ width: '38%', gap: 2 }}>
          <Line color={e.key ? p.gold : p.pale}>{i + 1}. {e.label}</Line>
          <Line size={13}>{e.change}</Line>
        </View>
        <Line color={p.pale} style={{ flex: 1, textAlign: 'center' }}>{short(e.chips)} × {factor(e.mult)}</Line>
        {e.subtotal !== undefined && <Line style={{ width: '22%', textAlign: 'right' }}
          label={'累计 ' + exact(e.subtotal)} color={p.mint} id={'masque-subtotal-' + i}>{short(e.subtotal, 7)}</Line>}
      </View>)}
  </>;
}
