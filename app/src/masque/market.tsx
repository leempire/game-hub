import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { masqueColors as p } from '../theme';
import { Pair } from './Pair';
import { faceUp, MaskCard, PlayingCard, rarity } from './cards';
import { useRun } from './director';
import { title } from './format';
import { Company } from './rack';
import { Header } from './show';
import type { Catalog, Offer } from './types';
import { Badge, Button, Coin, type Icon, Line, Sheet, Star, ui } from './ui';

const designs = {
  level: ['曲谱', 'musical-notes', p.blue, p.lapis],
  tool: ['工具', 'color-palette', p.mint, p.clover],
  prop: ['道具', 'key', p.gold, p.sun],
  pack: ['礼匣', 'gift', p.pink, p.berry],
  finish: ['加饰', 'sparkles', p.lilac, p.violet],
} as const;

function article(c: Catalog, item: Offer, level: number) {
  const { kind, key, levels, foil } = item;
  if (kind === 'mask') {
    const a = c.masks[key];
    return {
      name: a.name, type: c.rarity[a.rarity] + ' · ' + a.timing, color: rarity[a.rarity],
      body: a.text + (foil ? '。' + c.finishes[foil].join('，') : ''),
    };
  }
  const list = kind === 'level' ? [c.hands[key][0], '升 ' + levels + ' 级，从 Lv.' + level + ' 到 Lv.' +
    (level + (levels ?? 0)) + '。每级底分 +' + c.hands[key][3] + '、倍率 +' + c.hands[key][4]] :
    kind === 'tool' ? c.tools[key] : kind === 'prop' ? c.props[key] :
      kind === 'finish' ? c.finishes[key] : c.packs[key];
  return { name: String(list[0]), type: designs[kind][0], color: designs[kind][2], body: String(list[1]) };
}

function Ticket({ item, h }: { item: Offer; h: number }) {
  const { c, r } = useRun();
  const { kind, key, foil } = item;
  if (kind === 'mask') return <MaskCard a={c.masks[key]} foil={foil} h={h} />;
  const [type, icon, color, field] = designs[kind];
  const { name } = article(c, item, r.levels[key]);
  const w = Math.round(h * .76);
  return <View style={[ui.center, { width: w, height: h, backgroundColor: field, borderRadius: w * .102 }]}>
    <Svg width={w} height={h} viewBox="0 0 76 100" style={StyleSheet.absoluteFill}>
      <Rect width={74} height={98} x={1} y={1} strokeWidth={2} stroke={color} fill="none" rx={7} />
      <Rect width={64} height={88} x={6} y={6} strokeWidth={1} stroke={color} fill="none" rx={4} />
      <Path d="M6 25L27 47L6 69M70 25L49 47L70 69M6 32H70M6 62H70" stroke={color} fill="none" />
      <Circle cx={38} cy={47} r={22} fill={field} stroke={color} />
      <Circle cx={38} cy={47} r={19} fill={p.ink} stroke={color} />
      <Rect x={3} y={73} width={70} height={21} fill={p.ink} rx={4} />
    </Svg>
    <View style={[StyleSheet.absoluteFill, ui.center, { paddingBottom: h * .055 }]}>
      <Ionicons name={icon as Icon} color={color} size={w * .305} />
    </View>
    <Line size={Math.max(10, w * .16)} style={{ position: 'absolute', top: h * .087 }}>{type}</Line>
    <Line size={Math.max(10, w * .181)} color={color}
      style={{ position: 'absolute', lineHeight: h * .21, top: h * .73, maxWidth: w * .85 }}>{name}</Line>
  </View>;
}

function Shelf({ item, i, h, width, price }: {
  item: Offer | null; i: number; h: number; width: number; price: number;
}) {
  const { r, c, open, shape: { u } } = useRun();
  if (!item) return <View style={[ui.center, { width, height: h + price, opacity: .8 }]}>
    <Star color={p.dim} size={u(24)} />
    <Line color={p.dim} size={u(14, 11)}>已售</Line>
  </View>;
  const { name, body } = article(c, item, r.levels[item.key]);
  return <Pressable testID={'masque-offer-' + i} accessibilityRole="button"
    accessibilityLabel={name + '，' + body + '，' + (item.price ? item.price + ' 金币' : '任选一件')}
    onPress={() => open({ offer: i })}
    style={({ pressed }) => [ui.center, { width, height: h + price }, pressed && ui.down]}>
    <Ticket item={item} h={h} />
    <View style={[ui.row, ui.center, { height: price, gap: 4 }]}>
      {!!item.price && <Coin size={u(16, 13)} />}
      <Line color={item.blocked ? p.pink : p.gold} size={u(17, 12)}>
        {item.price || (item.blocked ? '受限' : '选取')}</Line>
    </View>
  </Pressable>;
}

export function Market() {
  const { r, c, open, send, data, shape: { area, h, w, top, u, foot } } = useRun();
  const { pack } = r;
  const payout = Object.values(r.payout ?? {}).reduce((a, b) => a + b, 0);
  const offers = pack?.items ?? r.offers;
  const shelf = Math.min(area - u(26), u(pack ? 493 : 720));
  const width = Math.min(shelf / offers.length, u(126));
  const price = u(29, 20);
  const avail = Math.min(h - top - foot, u(350));
  const companyH = Math.floor(avail * .335);
  const tag = u(33, 22);
  const itemH = Math.floor(Math.min((width - 8) / .76, avail - companyH - tag - price - u(16)));
  const label = u(15, 12);
  return <View style={[ui.between, { width: w, height: h, flexDirection: 'column' }]}>
    <Header />
    <View style={[ui.row, { width: area, justifyContent: 'space-evenly', height: companyH + u(5) }]}>
      <Pressable testID="masque-payout" accessibilityRole="button" onPress={() => open('details')}
        style={[ui.center, ui.outline, { width: area * .185, height: companyH }]}>
        <Line size={label} color={p.mint}>过关 +{payout} ›</Line>
        {companyH > 52 && <Line size={label - 1} color={p.pale}>结算明细</Line>}
      </Pressable>
      <Company h={companyH} max={area * .56} />
      <Pressable accessibilityRole="button" onPress={() => open('props')}
        style={[ui.center, ui.outline, { width: area * .185, height: companyH }]}>
        <Line size={label}>道具 {r.props.length} ›</Line>
        {companyH > 52 && <Line size={label - 1} color={p.pale}>戏面 {r.masks.length}/{r.seats}</Line>}
      </Pressable>
    </View>
    <View style={[ui.center, ui.outline, { width: area - u(20), paddingBottom: 2 }]}>
      <View style={[ui.center, ui.row, { height: tag, gap: u(10) }]}>
        <Star size={u(15, 10)} />
        <Line size={label} style={ui.heading} id="masque-market">{pack
          ? c.packs[pack.key][0] + ' · 从中选一件'
          : '剧场夜市　·　点商品查看效果，点上方戏面可出售'}</Line>
        <Star size={u(15, 10)} />
      </View>
      <View style={ui.row}>
        {offers.map((item, i) => <Shelf key={i} item={item} i={i} h={itemH} width={width} price={price} />)}
      </View>
    </View>
    <View style={[ui.row, ui.center, { height: foot, gap: u(12) }]}>
      <Button text="牌库" size={label} icon="albums-outline" onPress={() => open('deck')} />
      <Button text="图鉴" size={label} icon="book-outline" onPress={() => open('album')} />
      {pack ? <Button text="放弃选择" tone="wine" size={label} onPress={() => open('pass')} id="masque-pass" /> :
        <>
          <Button text={r.cost ? '刷新　' + r.cost + ' 金币' : '免费刷新'} size={label}
            icon="refresh" id="masque-refresh" disabled={!data?.allowed.includes('refresh')}
            tone="teal" onPress={() => void send({ op: 'refresh' })} />
          <Button text="下一场" tone="gold" size={label + 2} icon="play" id="masque-next"
            style={{ width: area * .224 }} onPress={() => void send({ op: 'next' })} />
        </>}
    </View>
  </View>;
}

export function Product({ index }: { index: number }) {
  const { r, c, send, close, shape: { u } } = useRun();
  const item = (r.pack?.items ?? r.offers)[index];
  const [target, select] = useState<string | number>();
  if (!item) return null;
  const goods = article(c, item, r.levels[item.key]);
  const blocked = !!item.blocked || (!!item.target && target === undefined);
  const dual = item.kind === 'mask' && c.masks[item.key]?.reverse;
  const what = item.target === 'mask' && typeof target === 'string'
    ? faceUp(c.masks[target], r.masks.find(m => m.key === target)?.night).name :
    item.target === 'card' ? r.deck.find(f => f.id === target) : '';
  const buy = item.price ? '购买 · ' + item.price + ' 金币' : '确认选取';
  return <Sheet title={dual ? goods.name + '　/　' + dual.name : goods.name} wide={!!item.target || !!dual} actions={<>
    <Button text="返回" onPress={close} />
    <Button id="masque-buy" disabled={blocked} tone="gold"
      text={item.blocked || (what ? (typeof what === 'string' ? what : title(c, what)) + ' · ' + buy : buy)}
      onPress={() => void send({ op: 'buy', index, target })} style={{ minWidth: 135, maxWidth: '72%' }} />
  </>}>
    {dual ? <Pair mask={item.key} foil={item.foil} /> : <View style={[ui.row, { gap: 16 }]}>
      <Ticket h={u(119, 86)} item={item} />
      <View style={[ui.fill, { gap: 7 }]}>
        <View style={[ui.row, { gap: 8 }]}>
          <Badge text={goods.type} color={goods.color} />
          <Coin /><Line>{r.money}</Line>
        </View>
        <Text style={ui.paragraph}>{goods.body}</Text>
        {!!item.target && <Line color={p.mint}>{item.target === 'card'
          ? '选择要修改的牌' : '选择要加饰的戏面，会覆盖旧加饰'}</Line>}
      </View>
    </View>}
    {item.target === 'mask' && <View style={ui.wrap}>
      {r.masks.map(m => <Pressable key={m.key} disabled={!item.targets.includes(m.key)}
        accessibilityRole="button" accessibilityLabel={faceUp(c.masks[m.key], m.night).name} testID={'masque-to-' + m.key}
        style={!item.targets.includes(m.key) && ui.off} onPress={() => select(m.key)}>
        <MaskCard a={faceUp(c.masks[m.key], m.night)} h={u(109, 90)} foil={m.foil} active={target === m.key} />
        <Line style={{ textAlign: 'center' }} color={p.gold}>{target === m.key ? '已选' :
          m.foil ? c.finishes[m.foil][0] : ''}</Line>
      </Pressable>)}
    </View>}
    {item.target === 'card' && <View style={ui.wrap}>
      {r.deck.slice().sort((a, b) => a.suit - b.suit || b.rank - a.rank).map(card =>
        <Pressable key={card.id} accessibilityRole="button" accessibilityLabel={title(c, card)}
          testID={'masque-to-' + card.id} disabled={!item.targets.includes(card.id)}
          onPress={() => select(card.id)} style={!item.targets.includes(card.id) && ui.off}>
          <PlayingCard card={card} rank={c.ranks[card.rank]} h={u(87, 71)}
            mark={card.mark && c.marks[card.mark][0]} chosen={target === card.id} counts />
        </Pressable>)}
    </View>}
  </Sheet>;
}
