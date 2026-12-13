/** 通用「点一下弹窗选一个值」的字段与弹窗。
 *
 * 建房和排行榜共用游戏搜索，默认按分类显示候选。
 * 这里把「当前值」收成一行字段，点开才显示候选；候选按分类分组。建房弹窗是
 * 嵌套在 Modal 里的，所以那一处用内联展开的 `GameChoiceGrid`（不叠第二层 Modal）。
 */
import React, { useState } from 'react';
import {
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppModal } from './ui';
import { GAMES, GAME_CATEGORIES, type GameKey } from './games';
import { colors, fontSize, radius, spacing } from './theme';
import { findGames, indexGames } from './gameFinder';

// 只索引可以建房的游戏，排行榜的额外排除项在下方统一过滤。
const roomIndex = indexGames(GAMES, GAME_CATEGORIES);

export interface ChoiceOption<K extends string | number = string> {
  key: K;
  label: string;
  hint?: string;
}

export interface ChoiceGroup<K extends string | number = string> {
  title?: string;
  options: ChoiceOption<K>[];
}

/** 一行字段：标签 + 当前值 + 向下箭头。整行都是 44pt 以上的触控目标。 */
export function ChoiceField({ label, value, onPress, testID, style }: {
  label: string;
  value: string;
  onPress: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <TouchableOpacity
      testID={testID}
      style={[styles.field, style]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}，当前${value}，点击更改`}
    >
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue} numberOfLines={1}>{value}</Text>
      <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

/** 分组候选弹窗。`closeOnPick=false` 时用于「一次改多项」的筛选面板。 */
export function ChoiceModal<K extends string | number>({ visible, title, hint, groups, value, activeKeys, onPick, onClose, closeOnPick = true, testID }: {
  visible: boolean;
  title: string;
  hint?: string;
  groups: ChoiceGroup<K>[];
  value?: K;
  /** 多组共用一个弹窗时，用这组键标出各组的当前值（不传则只比 `value`）。 */
  activeKeys?: K[];
  onPick: (key: K) => void;
  onClose: () => void;
  closeOnPick?: boolean;
  testID?: string;
}) {
  return (
    <AppModal visible={visible} onClose={onClose} testID={testID}>
      <Text style={styles.title}>{title}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {groups.map((group, index) => (
        <View key={group.title ?? `group-${index}`} style={styles.group}>
          {group.title ? <Text style={styles.groupTitle}>{group.title}</Text> : null}
          <View style={styles.options}>
            {group.options.map((option) => {
              const active = activeKeys ? activeKeys.includes(option.key) : option.key === value;
              return (
                <TouchableOpacity
                  key={String(option.key)}
                  testID={`choice-${String(option.key)}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.option, active && styles.optionActive]}
                  onPress={() => {
                    onPick(option.key);
                    if (closeOnPick) onClose();
                  }}
                >
                  <Text style={[styles.optionText, active && styles.optionTextActive]}>
                    {active ? '✓ ' : ''}{option.label}
                  </Text>
                  {option.hint ? (
                    <Text style={[styles.optionHint, active && styles.optionHintActive]}>{option.hint}</Text>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ))}
      <TouchableOpacity style={styles.close} onPress={onClose} accessibilityRole="button">
        <Text style={styles.closeText}>完成</Text>
      </TouchableOpacity>
    </AppModal>
  );
}

/** 游戏候选（弹窗版，按分类分组）。 */
export function GameChoiceModal({ visible, value, onPick, onClose, exclude }: {
  visible: boolean;
  value: GameKey;
  onPick: (key: GameKey) => void;
  onClose: () => void;
  exclude?: readonly GameKey[];
}) {
  return (
    <AppModal visible={visible} onClose={onClose} testID="game-choice-modal">
      <Text style={styles.title}>选择游戏</Text>
      {visible && <GameChoiceGrid value={value} exclude={exclude} prefix="choose"
        onPick={key => { onPick(key); onClose(); }} />}
      <TouchableOpacity style={styles.close} onPress={onClose} accessibilityRole="button">
        <Text style={styles.closeText}>取消</Text>
      </TouchableOpacity>
    </AppModal>
  );
}

/** 游戏候选（内联版，建房弹窗里展开用；不叠第二层 Modal）。 */
export function GameChoiceGrid({ value, onPick, exclude, prefix = 'create' }: {
  value: GameKey;
  onPick: (key: GameKey) => void;
  exclude?: readonly GameKey[];
  prefix?: 'choose' | 'create';
}) {
  const [query, setQuery] = useState('');
  const hits = new Set(findGames(roomIndex, query, 'all', 0).map(game => game.key));
  const candidates = GAMES.filter(game => hits.has(game.key) && !exclude?.includes(game.key));
  return (
    <View style={styles.grid}>
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.textSecondary} />
        <TextInput value={query} onChangeText={setQuery} testID={prefix + '-search'}
          accessibilityLabel="搜索可选游戏" returnKeyType="search"
          placeholder="游戏名、拼音或玩法" placeholderTextColor={colors.textMuted}
          maxLength={64} autoCorrect={false} autoCapitalize="none" style={styles.input}/>
        {!!query && <TouchableOpacity testID={prefix + '-clear'} onPress={() => setQuery('')}
          accessibilityRole="button" accessibilityLabel="清空搜索" style={styles.clear}>
          <Ionicons name="close-circle" color={colors.textSecondary} size={18}/>
        </TouchableOpacity>}
      </View>
      {candidates.length === 0 && <Text style={styles.hint} accessibilityLiveRegion="polite">没有匹配的可选游戏</Text>}
      {GAME_CATEGORIES.map((category) => {
        const games = candidates.filter((game) => game.category === category.key);
        if (!games.length) return null;
        return (
          <View key={category.key} style={styles.group}>
            <Text style={styles.groupTitle}>{category.name}</Text>
            <View style={styles.options}>
              {games.map((game) => {
                const active = game.key === value;
                return (
                  <TouchableOpacity
                    key={game.key}
                    testID={`${prefix}-game-${game.key}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.gameOption, active && styles.optionActive]}
                    onPress={() => onPick(game.key)}
                  >
                    <Ionicons name={game.ionicon} size={18}
                      color={active ? colors.white : colors.textSecondary} />
                    <Text style={[styles.optionText, styles.gameText, active && styles.optionTextActive]}>{game.short}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  fieldLabel: { color: colors.textSecondary, fontSize: fontSize.sm, fontWeight: '600' },
  fieldValue: { flex: 1, minWidth: 0, textAlign: 'right', color: colors.text, fontSize: fontSize.md, fontWeight: '600' },
  title: { fontSize: fontSize.xl, fontWeight: '700', color: colors.text, textAlign: 'center' },
  hint: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 20, textAlign: 'center' },
  group: { gap: spacing.xs },
  groupTitle: { color: colors.textSecondary, fontSize: fontSize.xs, fontWeight: '700' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  option: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '30%',
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
  },
  optionActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  optionText: { color: colors.text, fontSize: fontSize.sm, fontWeight: '600' },
  optionTextActive: { color: colors.white },
  optionHint: { color: colors.textMuted, fontSize: fontSize.xs },
  optionHintActive: { color: colors.white, opacity: 0.85 },
  gameOption: {
    // Provide room for the icon plus five Chinese characters. Larger modals can fit three.
    minWidth: 106,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '30%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
  },
  gameText: { flexShrink: 1, textAlign: 'center' },
  grid: { gap: spacing.sm },
  search: {
    flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingLeft: spacing.sm,
    borderWidth: 1, borderRadius: radius.md, borderColor: colors.borderStrong, gap: spacing.xs,
  },
  input: { flex: 1, minWidth: 0, minHeight: 44, color: colors.text, fontSize: 16, paddingHorizontal: spacing.xs },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  close: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.bg,
  },
  closeText: { color: colors.textSecondary, fontSize: fontSize.md, fontWeight: '600' },
});
