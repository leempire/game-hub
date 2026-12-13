import React, { memo, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, Keyboard, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppModal } from './ui';
import { colors as c, libraryColors as ink } from './theme';
import { HOME_GAMES, HOME_GAME_CATEGORIES, type GameCategoryKey, type HomeGameEntry } from './games';
import { GameHelpButton } from './help';
import type { Category, Shelf } from './gameFinder';
import type { Layout } from './gameLibrary';

type Icon = React.ComponentProps<typeof Ionicons>['name'];
const groupIcon: Record<GameCategoryKey, [string, Icon]> = {
  board: ['棋类', 'grid-outline'],
  table: ['桌游', 'albums-outline'],
  solo: ['竞速', 'speedometer-outline'],
  arena: ['竞技', 'diamond-outline'],
  coop: ['合作', 'people-outline'],
  single: ['单机', 'planet-outline'],
};
const shelves: [Shelf, string][] = [
  ['all', '全部游戏'],
  ['stars', '收藏'],
  ['recent', '最近玩过'],
];
const people = (n: number) => (n === 0 ? '不限' : n === 10 ? '10 人及以上' : n + ' 人');

export function PartyButton({ value, change }: { value: number; change: (value: number) => void }) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  return (
    <>
      <TouchableOpacity
        testID="home-players"
        accessibilityRole="button"
        accessibilityLabel={'按人数筛选，' + people(value)}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
        style={[s.people, !!value && s.chosen]}
      >
        <Ionicons name="people-outline" size={17} color={value ? c.white : c.textSecondary} />
        <Text style={[s.label, !!value && s.white]}>
          {value === 10 ? '10+ 人' : value ? people(value) : '人数'}
        </Text>
        <Ionicons name="chevron-down" size={13} color={value ? c.white : c.textSecondary} />
      </TouchableOpacity>
      <AppModal visible={open} onClose={() => setOpen(false)} testID="home-party-sheet" insets={insets}>
        <Text style={s.heading}>有几个人玩？</Text>
        <Text style={s.hint}>选择在场人数，筛出无需人机就能开局的游戏。</Text>
        <View style={s.partyRows}>
          {Array.from({ length: 11 }, (_, n) => (
            <TouchableOpacity
              key={n}
              testID={'home-party-' + n}
              accessibilityRole="button"
              accessibilityState={{ selected: value === n }}
              style={[s.party, n === 10 && s.lastParty, n === value && s.chosen]}
              onPress={() => {
                change(n);
                setOpen(false);
              }}
            >
              {value === n && <Ionicons name="checkmark" size={16} color={c.white} />}
              <Text style={[s.label, n === value && s.white]}>{people(n)}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={s.cancel} onPress={() => setOpen(false)} accessibilityRole="button">
          <Text style={s.label}>取消</Text>
        </TouchableOpacity>
      </AppModal>
    </>
  );
}

type SearchProps = {
  query: string;
  setQuery: (value: string) => void;
  party: number;
  setParty: (n: number) => void;
  shelf: Shelf;
  setShelf: (shelf: Shelf) => void;
  stars: number;
  layout: Layout;
  setLayout: (value: Layout) => void;
  daily: () => void;
  compact: boolean;
  wide: boolean;
};

export function LibraryHeader({
  query,
  setQuery,
  party,
  setParty,
  shelf,
  setShelf,
  stars,
  layout,
  setLayout,
  daily,
  compact,
  wide,
}: SearchProps) {
  const [focus, setFocus] = useState(false);
  const grid = layout === 'grid';
  const { width, fontScale } = useWindowDimensions();
  const tight = compact || width < 360 || fontScale > 1.15;
  const partyButton = <PartyButton value={party} change={setParty} />;
  const dailyButton = (
    <TouchableOpacity accessibilityRole="button" testID="home-daily" style={s.daily} onPress={daily}>
      <Ionicons name="flash" color={c.warning} size={17} />
      <Text style={s.dailyLabel}>每日挑战</Text>
    </TouchableOpacity>
  );
  return (
    <View style={s.header}>
      <View style={[s.titleBar, wide && s.wideTitle]}>
        {!compact && (
          <View style={s.brand}>
            <View style={s.mark}>
              <Ionicons name="game-controller" size={22} color={c.white} />
            </View>
            <Text style={s.heading}>游戏库</Text>
            <Text style={s.total}>{HOME_GAMES.length} 款小游戏</Text>
            {!wide && dailyButton}
          </View>
        )}
        <View style={[s.searchRow, wide && s.grow]}>
          <View style={[s.search, focus && s.focus]}>
            <Ionicons name="search" size={18} color={focus ? c.primary : c.textSecondary} />
            <TextInput
              testID="home-search"
              style={s.input}
              placeholder={tight ? '搜游戏或拼音' : '搜索游戏、拼音或玩法'}
              placeholderTextColor={c.textMuted}
              autoCorrect={false}
              autoCapitalize="none"
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => Keyboard.dismiss()}
              onFocus={() => setFocus(true)}
              onBlur={() => setFocus(false)}
              accessibilityLabel="搜索游戏"
              returnKeyType="search"
              maxLength={64}
            />
            {!!query && (
              <TouchableOpacity
                style={s.iconButton}
                accessibilityLabel="清空搜索"
                testID="home-clear"
                accessibilityRole="button"
                onPress={() => setQuery('')}
              >
                <Ionicons name="close-circle" size={19} color={c.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
          {!compact && partyButton}
          {wide && !compact && dailyButton}
        </View>
      </View>
      <View style={[s.shelves, tight && s.tight]}>
        {shelves.map(([key, name]) => (
          <TouchableOpacity
            key={key}
            testID={'home-' + key}
            accessibilityRole="button"
            accessibilityState={{ selected: key === shelf }}
            style={[s.shelf, key === shelf && s.selectedShelf]}
            onPress={() => setShelf(key)}
          >
            <Text style={[s.shelfTitle, key === shelf && s.accent]}>{name}</Text>
            {key === 'stars' && !!stars && <Text style={s.badgeCount}>{stars}</Text>}
          </TouchableOpacity>
        ))}
        <TouchableOpacity
          onPress={() => setLayout(grid ? 'list' : 'grid')}
          accessibilityRole="button"
          accessibilityLabel={grid ? '切换列表视图' : '切换网格视图'}
          testID="home-layout"
          style={s.layout}
        >
          <Ionicons name={grid ? 'list' : 'grid-outline'} size={20} color={c.textSecondary} />
        </TouchableOpacity>
      </View>
      {compact && (
        <View style={s.compactActions}>
          {partyButton}
          {dailyButton}
        </View>
      )}
    </View>
  );
}

export function Shortcuts({
  create,
  join,
  browse,
  small,
}: {
  create: () => void;
  join: () => void;
  browse: () => void;
  small: boolean;
}) {
  const links: [Icon, string, () => void][] = [
    ['add-circle-outline', '立即开房', create],
    ['key-outline', '输入房间号', join],
    ['home-outline', '浏览房间', browse],
  ];
  return (
    <View style={s.actions}>
      {links.map(([icon, name, press], i) => (
        <TouchableOpacity
          accessibilityRole="button"
          key={name}
          onPress={press}
          style={[s.action, i === 0 && s.chosen]}
        >
          {!small && <Ionicons name={icon} color={i === 0 ? c.white : c.primary} size={17} />}
          <Text style={[s.label, i === 0 ? s.white : s.accent, small && s.shortLabel]}>{name}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export function CategoryRow({
  current,
  change,
  wide,
}: {
  current: Category;
  change: (next: Category) => void;
  wide: boolean;
}) {
  return (
    <View style={[s.categories, wide && s.gapped]} testID="home-categories">
      {HOME_GAME_CATEGORIES.map(({ key, name }) => {
        const [label, icon] = groupIcon[key];
        const [color, bg] = ink[key];
        const active = current === key;
        return (
          <TouchableOpacity
            key={key}
            testID={'home-category-' + key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={name}
            style={[s.category, wide && s.wideCategory, active && s.activeCategory]}
            onPress={() => change(active ? 'all' : key)}
          >
            <View style={[s.smallMark, { backgroundColor: active ? c.primary : bg }]}>
              <Ionicons name={active ? 'checkmark' : icon} size={17} color={active ? c.white : color} />
            </View>
            <Text style={[s.categoryLabel, wide && s.label, active && s.accent]}>{wide ? name : label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

type TileProps = {
  game: HomeGameEntry;
  starred: boolean;
  grid: boolean;
  width: number;
  large: boolean;
  open: (g: HomeGameEntry) => void;
  toggle: (key: HomeGameEntry['key']) => void;
};
export const GameTile = memo(function GameTile({ game: g, starred, grid, width, large, open, toggle }: TileProps) {
  const [, bg] = ink[g.category];
  const showDescription = !grid || large;
  return (
    <View style={[s.tile, { width }]} testID={'game-tile-' + g.key}>
      <TouchableOpacity
        testID={'game-card-' + g.key}
        accessibilityRole="button"
        accessibilityLabel={g.title + '，' + g.badge + '，' + g.desc}
        activeOpacity={0.72}
        style={[s.open, !grid && s.openList]}
        onPress={() => open(g)}
      >
        <View style={[s.icon, { backgroundColor: bg }, !grid && s.iconList]}>
          <g.Icon size={grid ? 38 : 42} />
        </View>
        <View style={!grid && s.grow}>
          <Text style={s.gameTitle}>{g.title}</Text>
          <Text style={s.gameBadge}>{g.badge}</Text>
          {showDescription && <Text style={s.desc}>{g.desc}</Text>}
        </View>
      </TouchableOpacity>
      <View style={[s.tools, !grid && s.toolsList]} pointerEvents="box-none">
        <TouchableOpacity
          testID={'game-star-' + g.key}
          accessibilityRole="button"
          accessibilityState={{ selected: starred }}
          accessibilityLabel={(starred ? '取消收藏' : '收藏') + g.title}
          style={s.iconButton}
          onPress={() => toggle(g.key)}
        >
          <Ionicons name={starred ? 'star' : 'star-outline'} size={20} color={starred ? c.warning : c.textMuted} />
        </TouchableOpacity>
        <GameHelpButton game={g.key} roomy />
      </View>
    </View>
  );
});

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  header: { paddingTop: 6 },
  titleBar: { gap: 6 },
  wideTitle: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  mark: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.primary,
  },
  heading: { color: c.text, fontSize: 21, fontWeight: '900' },
  total: { color: c.textSecondary, fontSize: 12, marginRight: 'auto', flexShrink: 1 },
  daily: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
    minHeight: 44,
  },
  dailyLabel: { color: c.warning, fontWeight: '700', fontSize: 14 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderRadius: 14,
    paddingLeft: 12,
    borderWidth: 1,
    borderColor: c.borderStrong,
    backgroundColor: c.card,
    gap: 6,
  },
  focus: { borderWidth: 2, paddingLeft: 11, borderColor: c.primary },
  input: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 6,
    minHeight: 44,
    color: c.text,
    fontSize: 16,
    outlineWidth: 0,
    outlineStyle: 'solid',
    outlineColor: 'transparent',
  },
  people: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: c.borderStrong,
    backgroundColor: c.card,
    gap: 4,
  },
  label: { fontWeight: '700', fontSize: 14, color: c.text, flexShrink: 1, textAlign: 'center' },
  hint: { lineHeight: 20, marginTop: 8, color: c.textSecondary, fontSize: 14 },
  white: { color: c.white },
  accent: { color: c.primary },
  partyRows: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14, gap: 8 },
  party: {
    width: '30%',
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
    flexDirection: 'row',
    borderRadius: 12,
    borderColor: c.borderStrong,
    borderWidth: 1,
    flexGrow: 1,
  },
  lastParty: { width: '62%' },
  cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  shelves: { flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' },
  tight: { gap: 7 },
  compactActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 10,
  },
  shelf: {
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 44,
    borderBottomColor: 'transparent',
    borderBottomWidth: 3,
    paddingTop: 3,
  },
  selectedShelf: { borderBottomColor: c.primary },
  shelfTitle: { fontWeight: '700', fontSize: 15, color: c.textSecondary },
  badgeCount: {
    color: c.primaryDark,
    backgroundColor: ink.board[1],
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 8,
  },
  layout: { marginLeft: 'auto', alignItems: 'center', justifyContent: 'center', width: 44, minHeight: 44 },
  shortLabel: { fontSize: 13 },
  actions: { flexDirection: 'row', gap: 7 },
  action: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: c.borderStrong,
    borderRadius: 13,
    flexDirection: 'row',
    gap: 4,
    backgroundColor: c.card,
    minHeight: 46,
  },
  chosen: { backgroundColor: c.primary, borderColor: c.primary },
  categories: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  gapped: { gap: 8 },
  category: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 5,
    minHeight: 48,
    gap: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.bg,
  },
  wideCategory: { flexDirection: 'row', gap: 7, backgroundColor: c.card, borderColor: c.border },
  activeCategory: { backgroundColor: ink.board[1], borderColor: c.primary },
  smallMark: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  categoryLabel: { fontSize: 13, fontWeight: '600', color: c.textSecondary },
  tile: { borderRadius: 17, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, overflow: 'hidden' },
  open: { flex: 1, paddingHorizontal: 11, paddingVertical: 11, justifyContent: 'flex-start' },
  openList: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 96, paddingRight: 53 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  iconList: { width: 52, height: 52, marginBottom: 0 },
  gameTitle: { fontSize: 16, fontWeight: '800', color: c.text, lineHeight: 22 },
  gameBadge: { fontSize: 12, color: c.textSecondary, lineHeight: 18, marginTop: 3, fontWeight: '500' },
  desc: { fontSize: 13, lineHeight: 19, color: c.textSecondary, marginTop: 4 },
  tools: { position: 'absolute', right: 0, top: 0, flexDirection: 'row' },
  toolsList: { flexDirection: 'column', top: 3 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
