import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  StyleSheet,
  Keyboard,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors as c, libraryColors as ink } from './theme';
import { useAuth } from './auth';
import { fetchMyStats, type MyStats } from './api';
import { HOME_GAME_CATEGORIES, type HomeGameEntry } from './games';
import { gameIndex, knownGames, useHomeLibrary } from './homeLibrary';
import { recentKeys } from './gameLibrary';
import { findGames, type Category, type Shelf } from './gameFinder';
import { CategoryRow, GameTile, LibraryHeader, Shortcuts } from './homeSections';

type Actions = {
  onPick: (game: HomeGameEntry) => void;
  create: () => void;
  join: () => void;
  browse: () => void;
  daily: () => void;
};

function useRecent() {
  const { token, user } = useAuth();
  const id = user?.id;
  const focused = useIsFocused();
  const [data, setData] = useState<{ id: number; items: MyStats['recent_games'] }>();
  useEffect(() => {
    if (!focused || !token || !id) return;
    let active = true;
    fetchMyStats(token)
      .then(stats => {
        if (active) setData({ id, items: stats.recent_games });
      })
      .catch(() => {}); // 服务不可用时也可以查看这台设备上的记录。
    return () => {
      active = false;
    };
  }, [focused, token, id]);
  return data && data.id === id ? data.items : [];
}

const gap = 10;
const maxWidth = 1140;

export function HomeDirectory({ onPick, create, join, browse, daily }: Actions) {
  const { user } = useAuth();
  const lib = useHomeLibrary(user?.id ?? 0);
  const recent = recentKeys(knownGames, lib.played, useRecent());
  const scroll = useRef<ScrollView>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>('all');
  const [party, setParty] = useState(0);
  const [shelf, setShelf] = useState<Shelf>('all');
  const [measured, setMeasured] = useState(0);
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const area = Math.min(maxWidth, width - insets.left - insets.right);
  const compact = height < 490 && area >= 560 && fontScale <= 1.1;
  const padding = compact ? 10 : area < 560 ? 12 : 20;
  const available = measured || area - 2 * padding - (compact ? 270 : 0);
  const wide = area >= 740;
  const scope = shelf === 'stars' ? lib.stars : shelf === 'recent' ? recent : undefined;
  const games = findGames(gameIndex, query, category, party, scope);
  const searching = !!query.trim();
  const filtered = searching || category !== 'all' || !!party;
  const grouped = !filtered && shelf === 'all';
  const grid = lib.layout === 'grid';
  const columns = grid
    ? available < 294 || fontScale > 1.35
      ? 1
      : Math.max(2, Math.min(5, Math.floor((available + gap) / 176)))
    : available >= 830
      ? 2
      : 1;
  const tileWidth = Math.floor((available - gap * (columns - 1)) / columns);
  const selected = HOME_GAME_CATEGORIES.find(g => g.key === category);
  const emptyShelf = scope?.length === 0;
  const canExpand = searching && (!!scope || category !== 'all' || !!party);
  const resultLabel = [selected?.name, games.length + ' 款游戏'].filter(Boolean).join(' · ');

  const top = () => scroll.current?.scrollTo({ y: 0, animated: false });
  function reset(next: Shelf, keepQuery = false) {
    Keyboard.dismiss();
    setCategory('all');
    setParty(0);
    if (!keepQuery) setQuery('');
    setShelf(next);
    top();
  }
  function tiles(items: HomeGameEntry[]) {
    return (
      <View style={s.tiles}>
        {items.map(game => (
          <GameTile
            key={game.key}
            game={game}
            width={items.length === 1 && !grouped ? Math.min(available, 520) : tileWidth}
            starred={lib.stars.includes(game.key)}
            large={tileWidth >= 205 || (items.length === 1 && !grouped)}
            grid={grid}
            open={onPick}
            toggle={lib.toggle}
          />
        ))}
      </View>
    );
  }

  return (
    <View style={[s.frame, { marginLeft: insets.left, marginRight: insets.right }]}>
      <View style={[s.content, { paddingHorizontal: padding }, compact && s.split]}>
        <View style={compact && s.sidebar}>
          <LibraryHeader
            query={query}
            setQuery={v => {
              setQuery(v);
              top();
            }}
            party={party}
            setParty={n => {
              setParty(n);
              top();
            }}
            shelf={shelf}
            setShelf={reset}
            stars={lib.stars.length}
            layout={lib.layout}
            setLayout={v => {
              lib.setLayout(v);
              top();
            }}
            daily={daily}
            wide={wide && !compact}
            compact={compact}
          />
          {compact && <Shortcuts create={create} join={join} browse={browse} small />}
        </View>
        <KeyboardAvoidingView
          style={s.frame}
          enabled={Platform.OS !== 'web'}
          behavior="padding"
          keyboardVerticalOffset={insets.top}
        >
          <ScrollView
            ref={scroll}
            testID="home-scroll"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={s.scroll}
          >
            <View onLayout={e => setMeasured(e.nativeEvent.layout.width)}>
              {lib.temporary && <Text style={s.warning}>本机存储不可用，收藏和最近记录只能暂时保留。</Text>}
              {!compact && grouped && (
                <Shortcuts create={create} join={join} browse={browse} small={available < 350} />
              )}
              {shelf === 'all' && !searching && (
                <CategoryRow
                  current={category}
                  change={v => {
                    setCategory(v);
                    top();
                  }}
                  wide={available >= 685}
                />
              )}
              {grouped ? (
                HOME_GAME_CATEGORIES.map(group => {
                  const items = games.filter(g => g.category === group.key);
                  if (!items.length) return null;
                  return (
                    <View key={group.key}>
                      <View style={s.group}>
                        <View style={[s.line, { backgroundColor: ink[group.key][0] }]} />
                        <Text accessibilityRole="header" style={s.heading}>
                          {group.name}
                        </Text>
                        <Text style={s.sub}>{items.length} 款</Text>
                        {available >= 450 && <Text style={s.summary}>{group.blurb}</Text>}
                      </View>
                      {tiles(items)}
                    </View>
                  );
                })
              ) : (
                <>
                  <View style={s.resultRow}>
                    <Text testID="home-count" accessibilityLiveRegion="polite" style={s.count}>
                      {resultLabel}
                    </Text>
                    {filtered && (
                      <TouchableOpacity
                        onPress={() => reset(shelf)}
                        style={s.reset}
                        accessibilityRole="button"
                        testID="home-reset"
                      >
                        <Ionicons name="refresh-outline" size={16} color={c.primary} />
                        <Text style={s.link}>清除筛选</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  {!!games.length ? (
                    tiles(games)
                  ) : (
                    <View style={s.empty} testID="home-empty">
                      <Ionicons
                        name={emptyShelf ? (shelf === 'stars' ? 'star-outline' : 'time-outline') : 'search-outline'}
                        size={36}
                        color={c.textMuted}
                      />
                      <Text style={s.heading}>
                        {emptyShelf ? (shelf === 'stars' ? '还没有收藏' : '还没有玩过游戏') : '没有找到匹配的游戏'}
                      </Text>
                      <Text style={s.hint}>
                        {emptyShelf
                          ? shelf === 'stars'
                            ? '点游戏卡上的星标，就能在这里找到它。'
                            : '开始对局后，这里会保留最近玩过的 8 款游戏。'
                          : '试试游戏名、拼音首字母或玩法，比如「推塔」。'}
                      </Text>
                      <TouchableOpacity
                        style={s.showAll}
                        onPress={() => reset('all', canExpand)}
                        accessibilityRole="button"
                        testID="home-show-all"
                      >
                        <Text style={s.link}>{canExpand ? '在全部游戏中搜索' : '浏览全部游戏'}</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  frame: { flex: 1 },
  split: { flexDirection: 'row', gap: 10 },
  sidebar: { width: 260 },
  content: { flex: 1, width: '100%', maxWidth, alignSelf: 'center' },
  scroll: { paddingTop: 10, paddingBottom: 32 },
  warning: { fontSize: 13, lineHeight: 20, color: c.warning, paddingVertical: 6 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap },
  group: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, marginTop: 6 },
  line: { width: 4, height: 17, borderRadius: 2 },
  heading: { fontSize: 17, fontWeight: '800', color: c.text },
  sub: { fontSize: 13, color: c.textSecondary },
  summary: { fontSize: 13, color: c.textSecondary, marginLeft: 'auto' },
  resultRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginBottom: 5 },
  count: { color: c.textSecondary, fontSize: 14, flex: 1, fontWeight: '600' },
  reset: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 5 },
  link: { fontSize: 14, fontWeight: '700', color: c.primary },
  empty: { alignItems: 'center', paddingVertical: 24, gap: 10 },
  hint: { fontSize: 14, lineHeight: 22, color: c.textSecondary, textAlign: 'center' },
  showAll: {
    minHeight: 46,
    justifyContent: 'center',
    borderRadius: 12,
    marginTop: 8,
    paddingHorizontal: 16,
    borderColor: c.primary,
    borderWidth: 1,
    backgroundColor: c.card,
  },
});
