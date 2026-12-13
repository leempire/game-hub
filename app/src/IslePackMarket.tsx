import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isleColors as c } from './theme';
import { Gold, IsleButton, Sprite, StatStrip } from './IslePackArt';
import { offset, opposite, position, targets } from './islePack';
import type { Action, Focus, PackView } from './islePack';

type Props = {
  game: PackView;
  focus: Focus | null;
  blocked: boolean;
  buy: (action: Action) => void;
  select: (focus: Focus) => void;
  width: number;
  compact: boolean;
  guide: () => void;
};

export function subject(g: PackView, focus: Focus | null) {
  if (!focus) return;
  const { from, index } = focus;
  if (from === 'market') return g.market[index]?.key;
  if (from === 'team') return g.team[index]?.key;
  return g.last?.lineup[offset(opposite(g.side)) + index]?.key;
}

function expander(g: PackView, focus: Focus) {
  const id = subject(g, focus);
  if (!id) return;
  const { from, index } = focus;
  const trait = g.guide.pets[id];
  if (from === 'market') {
    const item = g.market[index]!;
    const good = g.guide.supplies[id];
    const options = g.team.flatMap((_, i) => targets(g.legal, focus, i));
    const skills = trait ? trait.levels[0].detail : good.detail;
    const action = options.some(m => m.op === 'upgrade')
      ? '可升星'
      : options.some(m => m.op === 'replace')
        ? '点队员换将'
        : options.length
          ? trait
            ? '点空位招募'
            : '点队员使用'
          : item.cost > g.gold
            ? '金币不足'
            : '暂无合适位置';
    return {
      title: (trait ? trait.name + ' · ' + trait.ability : good.name + ' · ' + good.kind) + '　' + action,
      body: skills,
    };
  }
  const unit = from === 'team' ? g.team[index] : g.last?.lineup[offset(opposite(g.side)) + index];
  if (!unit) return;
  const gear = unit.charm ? ' · ' + g.guide.supplies[unit.charm].name : '';
  return {
    title: (from === 'team' ? '' : '上轮') + position(index) + ' · ' + unit.name + ' ' + unit.stars + '星' + gear,
    body: trait.ability + '　' + trait.levels[unit.stars - 1].detail,
  };
}

function Information({ game: g, focus, blocked, buy, compact, guide }: Props) {
  const info = focus && expander(g, focus);
  const ready = g.ready[g.side];
  const freeze = focus?.from === 'market' && g.legal.find(m => m.op === 'freeze' && m.source === focus.index);
  const sell = focus?.from === 'team' && g.legal.find(m => m.op === 'sell' && m.source === focus.index);
  const members = g.team.filter(Boolean).length;
  const wait = g.ready[opposite(g.side)];
  const id = subject(g, focus);
  const first = g.market[0]?.key,
    second = g.market[1]?.key;
  const link = id
    ? g.links?.find(l => l.keys.includes(id))
    : ((!members && first && second
        ? g.links?.find(l => l.keys.includes(first) && l.keys.includes(second))
        : undefined) ?? g.links?.[0]);
  const partner = link && id && link.keys.find(k => k !== id);
  const duo = link?.keys.map(k => g.guide.pets[k].name).join(' + ');
  const coins =
    g.next_income == null
      ? '最后一轮，余钱不再保留。'
      : '下轮发放 ' + g.next_income + ' 金币，余钱最多保留 ' + g.guide.carry + ' 枚。';
  const title = ready
    ? '已锁定，等对方出战'
    : !members
      ? '招募你的第一位伙伴'
      : wait
        ? '对方已就绪'
        : '调整阵容，准备出战';
  const body = ready
    ? '对方就绪前仍可撤回，双方锁定后自动交锋。'
    : !members
      ? '点集市伙伴，再点队伍空位招募。'
      : members === 1 && g.number === 1
        ? '选伙伴继续招募，或点队员再点另一格换位。'
        : coins;
  return (
    <View style={[s.info, compact && s.slimInfo]}>
      <Pressable
        style={s.grow}
        testID="isle-detail"
        onPress={guide}
        accessibilityRole="button"
        accessibilityHint="打开图鉴"
      >
        <Text
          accessibilityLiveRegion="polite"
          maxFontSizeMultiplier={1.12}
          style={[s.heading, compact && s.slimHeading]}
        >
          {info?.title ?? ((!ready && g.notice) || title)}
        </Text>
        <Text maxFontSizeMultiplier={1.15} style={[s.body, compact && s.slimBody]}>
          {info?.body ?? body}
        </Text>
        {!!link && !ready && focus?.from !== 'rival' && (
          <Text
            testID="isle-hint"
            style={[s.link, compact && s.slimBody]}
            maxFontSizeMultiplier={1.1}
            numberOfLines={compact ? 1 : 2}
          >
            {partner ? '搭配 ' + g.guide.pets[partner].name : duo} · {link.name}
          </Text>
        )}
      </Pressable>
      {freeze && (
        <IsleButton
          id="isle-freeze"
          press={() => buy(freeze)}
          mini
          tone="navy"
          disabled={blocked}
          icon={g.market[focus!.index]?.frozen ? 'lock-open-outline' : 'lock-closed-outline'}
          label={g.market[focus!.index]?.frozen ? '解锁' : '锁货'}
          style={s.small}
        />
      )}
      {sell && (
        <IsleButton
          id="isle-sell"
          press={() => buy(sell)}
          mini
          tone="danger"
          disabled={blocked}
          label={'送别 +' + g.team[focus!.index]!.refund}
          style={s.small}
        />
      )}
    </View>
  );
}

export default function Market(props: Props) {
  const { game: g, focus, select, blocked, buy, width, compact } = props;
  const roll = g.legal.find(m => m.op === 'roll');
  const w = Math.floor((width - 34) / g.market.length);
  const size = Math.floor(Math.min(w - 6, compact ? 43 : width < 420 ? 72 : 94));
  const small = width < 345;
  return (
    <View style={s.paper} testID="isle-market">
      <View style={[s.awning, compact && { height: 4 }]} pointerEvents="none">
        {Array.from({ length: 16 }, (_, i) => (
          <View key={i} style={[s.stripe, { backgroundColor: i % 2 ? c.sand : c.coral }]} />
        ))}
      </View>
      <View style={[s.toolbar, compact && { marginVertical: 0 }]}>
        <Text style={[s.title, { fontSize: small ? 15 : 18 }]}>{small ? '集市' : '云间集市'}</Text>
        <View style={s.wallet} accessible accessibilityLabel={'剩余 ' + g.gold + ' 金币'} testID="isle-money">
          <Gold value={g.gold} />
        </View>
        <View style={s.grow} />
        <IsleButton
          id="isle-roll"
          icon="refresh"
          label={'刷新 −' + g.guide.refresh}
          tone="paper"
          mini
          press={() => roll && buy(roll)}
          disabled={blocked || !roll}
          style={s.refresh}
        />
      </View>
      <View style={s.stock}>
        {g.market.map((offer, index) => {
          const selected = focus?.from === 'market' && focus.index === index;
          const trait = offer && g.guide.pets[offer.key];
          const snack = offer && g.guide.supplies[offer.key];
          const name = trait?.name ?? snack?.name;
          const stats = trait?.levels[0];
          const match = g.legal.some(m => m.op === 'upgrade' && m.source === index);
          const pair =
            offer &&
            g.links?.some(
              link =>
                link.keys.includes(offer.key) &&
                g.team.some(unit => unit && unit.key !== offer.key && link.keys.includes(unit.key)),
            );
          const description =
            trait && stats
              ? '攻击 ' + stats.attack + '，生命 ' + stats.health + '，' + stats.detail
              : snack?.detail;
          const label = offer
            ? name + '，' + offer.cost + ' 金币，' + (offer.frozen ? '已锁货，' : '') + description
            : '已售出';
          return (
            <Pressable
              key={index}
              testID={'isle-offer-' + index}
              accessibilityRole="button"
              accessibilityLabel={label}
              disabled={!offer}
              aria-pressed={selected}
              accessibilityState={{ selected, disabled: !offer }}
              onPress={() => select({ from: 'market', index })}
              style={({ pressed }) => [
                s.card,
                { minHeight: size + (compact ? 49 : 58) },
                compact && s.slimCard,
                snack && s.supply,
                selected && s.selected,
                !offer && s.empty,
                pressed && s.pressed,
              ]}
            >
              {offer ? (
                <>
                  <View style={s.cost}>
                    <Gold value={offer.cost} small />
                  </View>
                  {offer.frozen ? (
                    <View style={s.lock}>
                      <Ionicons name="lock-closed" color={c.light} size={13} />
                    </View>
                  ) : (
                    (match || pair) && (
                      <View style={s.up}>
                        <Ionicons name={match ? 'arrow-up' : 'link'} color={c.light} size={14} />
                      </View>
                    )
                  )}
                  <Sprite id={offer.key} size={size} />
                  <Text maxFontSizeMultiplier={1.2} style={[s.name, compact && { fontSize: 12 }]} numberOfLines={1}>
                    {name}
                  </Text>
                  {stats ? (
                    <StatStrip attack={stats.attack} health={stats.health} small={w < 82} />
                  ) : (
                    <Text maxFontSizeMultiplier={1.18} style={s.kind}>
                      {snack?.kind}
                    </Text>
                  )}
                </>
              ) : (
                <>
                  <Ionicons name="checkmark-circle-outline" color={c.wood} size={20} />
                  <Text style={s.sold}>售出</Text>
                </>
              )}
            </Pressable>
          );
        })}
      </View>
      <Information {...props} />
    </View>
  );
}

const s = StyleSheet.create({
  paper: {
    overflow: 'hidden',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: c.cream,
    borderColor: c.wood,
    borderWidth: 1.5,
    borderBottomWidth: 0,
  },
  awning: { height: 8, flexDirection: 'row', overflow: 'hidden', backgroundColor: c.paper },
  stripe: { flex: 1, borderBottomLeftRadius: 6, borderBottomRightRadius: 6 },
  toolbar: { paddingHorizontal: 9, marginVertical: 2, gap: 8, alignItems: 'center', flexDirection: 'row' },
  title: { fontWeight: '900', color: c.bark },
  wallet: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: c.goldLight,
    borderColor: c.amber,
    borderWidth: 1.3,
    borderRadius: 20,
  },
  grow: { flex: 1, minWidth: 0 },
  refresh: { paddingHorizontal: 10 },
  stock: { flexDirection: 'row', paddingHorizontal: 6, gap: 4 },
  card: {
    flex: 1,
    minWidth: 0,
    borderRadius: 11,
    borderWidth: 1.6,
    borderColor: c.brass,
    backgroundColor: c.paper,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
    gap: 1,
  },
  cost: { alignSelf: 'flex-start', marginLeft: 3 },
  lock: { position: 'absolute', right: 1, top: 2, backgroundColor: c.blue, borderRadius: 7, padding: 2 },
  up: { position: 'absolute', right: 1, top: 2, backgroundColor: c.sea, borderRadius: 7, padding: 1 },
  kind: { textAlign: 'center', color: c.blue, fontWeight: '800', fontSize: 12, lineHeight: 18 },
  supply: { backgroundColor: c.plate, borderColor: c.wind },
  selected: { borderWidth: 2, borderColor: c.teal, backgroundColor: c.mintFog },
  name: { fontSize: 13, color: c.bark, fontWeight: '900' },
  empty: { backgroundColor: c.sand, borderColor: c.cream },
  sold: { color: c.wood, fontWeight: '700', fontSize: 13 },
  pressed: { opacity: 0.7 },
  slimCard: { paddingVertical: 1, gap: 0 },
  slimInfo: { minHeight: 57, marginTop: 3, paddingVertical: 2, paddingHorizontal: 5 },
  slimHeading: { fontSize: 13, lineHeight: 17 },
  slimBody: { fontSize: 12, lineHeight: 16 },
  info: {
    minHeight: 86,
    minWidth: 0,
    marginHorizontal: 7,
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 13,
    backgroundColor: c.paper,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
  },
  link: { color: c.blue, fontSize: 12, fontWeight: '700', lineHeight: 18 },
  heading: { fontWeight: '900', fontSize: 14, lineHeight: 20, color: c.teal },
  body: { color: c.ink, fontSize: 13, lineHeight: 18 },
  small: { paddingHorizontal: 7 },
});
