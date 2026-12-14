import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { HOME_GAMES } from './games';
import { transfer } from './PackGate';
import { packs } from './packManifest';
import { packStorage } from './packSource';
import { packError, packInventory, packSize, type Progress } from './packTransfer';
import { colors } from './theme';
import { AppModal } from './ui';

type Inventory = ReturnType<typeof packInventory>;
type Row = Inventory['rows'][number];
const files = [...new Set(Object.values(packs).flatMap(items => Object.keys(items)))];
const title = (key: string) => HOME_GAMES.find(g => g.key === key)?.title ?? key;

async function inspect() {
  if (!packStorage) throw Error('PACK_STORAGE');
  return packInventory(packs, await packStorage.missing(files));
}

function Library({ close }: { close: () => void }) {
  const [info, update] = useState<Inventory>();
  const [problem, fail] = useState('');
  const [confirm, ask] = useState<Row>();
  const [busy, select] = useState('');
  const [progress, report] = useState<Progress>();
  const active = useRef(false);
  const lock = useRef(false);
  useEffect(() => {
    active.current = true;
    void inspect().then(next => { if (active.current) update(next); })
      .catch(err => { if (active.current) fail(packError(err)); });
    return () => { active.current = false; };
  }, []);

  const dismiss = () => confirm ? ask(undefined) : close();
  async function prepare(row: Row, remove = false) {
    if (!packStorage || !transfer || lock.current) return;
    lock.current = true;
    ask(undefined);
    select(row.game);
    fail('');
    report(undefined);
    try {
      if (remove) await packStorage.remove(row.exclusive);
      else await transfer(row.game, report, () => !active.current);
    } catch (err) {
      if (active.current) fail(title(row.game) + '　' + packError(err));
    } finally {
      if (active.current) {
        try {
          const next = await inspect();
          if (active.current) update(next);
        } catch (err) {
          if (active.current) fail(packError(err));
        }
        lock.current = false;
        if (active.current) select('');
      }
    }
  }

  return <AppModal visible onClose={dismiss} testID="pack-library">
    <View style={s.row}>
      <Text style={[s.title, s.flex]}>游戏资源</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="关闭" style={s.icon} onPress={dismiss}>
        <Ionicons name="close" size={24} color={colors.text} />
      </Pressable>
    </View>
    {confirm ? <>
      <Text style={s.title}>清理《{title(confirm.game)}》</Text>
      <Text style={s.hint}>可以释放 {packSize(confirm.reclaim)}。共用文件和游戏进度会保留，下次打开时会补回所需资源。</Text>
      <View style={s.row}>
        <Pressable accessibilityRole="button" onPress={dismiss} style={[s.action, s.flex]}>
          <Text style={s.actionText}>取消</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => void prepare(confirm, true)}
          style={[s.action, s.flex, { backgroundColor: colors.danger }]}>
          <Text style={s.actionText}>确认清理</Text>
        </Pressable>
      </View>
    </> : <>
      {!!problem && <Text style={s.error} accessibilityRole="alert">{problem}</Text>}
      {!info && !problem && <ActivityIndicator color={colors.primary} />}
      {info && <>
        <Text numberOfLines={1} style={s.summary}>已保存 {packSize(info.installed)} · 共用文件只计一次</Text>
        <Text style={s.hint}>{busy ? '关闭后停止下载后续文件，已完成的文件会保留。' :
          '首次玩时自动下载，也可以提前下载。更新安装包后只需补齐变化的文件。'}</Text>
        {info.rows.map(row => {
          const here = busy === row.game;
          const name = title(row.game);
          const action = row.needed === row.total ? '下载' : '补齐';
          const status = here ? progress ? '下载中 ' + Math.floor(progress.done / progress.total * 100) + '%' : '检查中…'
            : !row.needed ? '已就绪' : '还需 ' + packSize(row.needed);
          return <View key={row.game} style={[s.row, s.item]}>
            <View style={s.flex}>
              <Text numberOfLines={1} style={s.name}>{name}</Text>
              <Text numberOfLines={1} style={[s.detail, !row.needed && s.ready]}>{status}</Text>
            </View>
            {here ? <ActivityIndicator color={colors.primary} /> :
              !!row.needed && <Pressable accessibilityRole="button" accessibilityLabel={action + name}
                disabled={!!busy} style={[s.action, !!busy && s.muted]}
                onPress={() => void prepare(row)}>
                <Text style={s.actionText}>{action}</Text>
              </Pressable>}
            {!!row.reclaim && !here &&
              <Pressable accessibilityRole="button" accessibilityLabel={'清理' + name} disabled={!!busy}
                onPress={() => ask(row)} style={[s.icon, !!busy && s.muted]}>
                <Ionicons name="trash-outline" size={20} color={colors.textSecondary} />
              </Pressable>}
          </View>;
        })}
      </>}
      <Pressable accessibilityRole="button" style={s.action} onPress={close}>
        <Text style={s.actionText}>{busy ? '暂停并关闭' : '完成'}</Text>
      </Pressable>
    </>}
  </AppModal>;
}

export function PackLibrary() {
  const [visible, show] = useState(false);
  if (!packStorage || !files.length) return null;
  return <>
    <Pressable testID="open-packs" accessibilityRole="button" style={({ pressed }) => [s.entry, pressed && s.muted]}
      onPress={() => show(true)}>
      <Ionicons name="file-tray-stacked-outline" size={20} color={colors.text} />
      <Text style={s.entryLabel}>游戏资源</Text>
      <Text style={s.arrow}>›</Text>
    </Pressable>
    {visible && <Library close={() => show(false)} />}
  </>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  item: { minHeight: 61, borderTopWidth: 1, borderColor: colors.border },
  title: { color: colors.text, fontSize: 19, fontWeight: '700' },
  flex: { flex: 1, minWidth: 0 },
  muted: { opacity: .54 },
  icon: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 16, color: colors.text, fontWeight: '600' },
  summary: { fontSize: 14, fontWeight: '600', color: colors.primary },
  hint: { fontSize: 14, color: colors.textSecondary, lineHeight: 21 },
  detail: { fontSize: 13, color: colors.textSecondary, fontVariant: ['tabular-nums'], marginTop: 3 },
  ready: { color: colors.success },
  action: { borderRadius: 10, minWidth: 62, minHeight: 44, backgroundColor: colors.primary,
    paddingHorizontal: 9, justifyContent: 'center', alignItems: 'center' },
  actionText: { color: colors.white, fontSize: 15, fontWeight: '700' },
  error: { color: colors.danger, lineHeight: 21, fontSize: 14 },
  entry: { padding: 16, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 16,
    borderBottomColor: colors.border, borderBottomWidth: 1 },
  entryLabel: { color: colors.text, flex: 1, fontSize: 16, fontWeight: '500' },
  arrow: { fontSize: 22, color: colors.textMuted },
});
