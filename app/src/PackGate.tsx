import React, { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors } from './theme';
import { API_BASE } from './config';
import { HOME_GAMES } from './games';
import { packs } from './packManifest';
import { packStorage } from './packSource';
import { makeTransfer, packError, packSize, type Progress } from './packTransfer';

export const transfer = packStorage && makeTransfer(packStorage, API_BASE, packs);

type PackProps = { game: string; children: ReactNode; onBack?: () => void };
export function PackGate({ game, children, onBack }: PackProps) {
  return packs[game] ? <Prepare key={game} game={game} onBack={onBack}>{children}</Prepare> : <>{children}</>;
}

// 同时覆盖常规入口与从链接直接回到对局的情形。
export function packLayout({ route, children }: { route: { name: string }; children: ReactNode }) {
  const game = route.name === 'IslePack' ? 'isle_pack' : route.name === 'RidgeParty' ? 'ridge' : route.name.toLowerCase();
  return <PackGate game={game}>{children}</PackGate>;
}

function Prepare({ game, children, onBack }: PackProps) {
  const navigation = useNavigation();
  const [attempt, retry] = useState(0);
  const [ready, setReady] = useState(false);
  const [progress, report] = useState<Progress>();
  const [error, fail] = useState(transfer ? '' : '需要安装完整的 GameHub 客户端才能下载资源');
  useEffect(() => {
    if (!transfer) return;
    let stopped = false;
    void transfer(game, report, () => stopped).then(
      () => { if (!stopped) setReady(true); },
      e => { if (!stopped) fail(packError(e)); },
    );
    return () => { stopped = true; };
  }, [game, attempt]);

  if (ready) return <>{children}</>;
  const pct = progress ? Math.floor(progress.done * 100 / progress.total) : 0;
  return (
    <ScrollView contentContainerStyle={s.center} style={s.screen}>
      <View style={s.block}>
        <Text style={s.title}>{HOME_GAMES.find(g => g.key === game)?.title ?? game}</Text>
        {progress ? <>
          <Text style={s.text} numberOfLines={1}>下载游戏资源　{progress.index} / {progress.count}</Text>
          <View style={s.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, now: pct, max: 100 }}>
            <View style={[s.bar, { width: `${pct}%` }]} />
          </View>
          <Text style={s.bytes} numberOfLines={1}>{packSize(progress.done)} / {packSize(progress.total)}　{pct}%</Text>
        </> : !error && <><ActivityIndicator color={colors.primary} /><Text style={s.text}>正在检查本地资源…</Text></>}
        {error ? <Text style={s.error} accessibilityRole="alert">{error}</Text>
          : !!progress && <Text style={s.note}>保存在本机，更新时只补变化的文件。</Text>}
        <View style={s.row}>
          {(onBack || navigation.canGoBack()) && <Pressable accessibilityRole="button" onPress={onBack ?? (() => navigation.goBack())}
              style={({ pressed }) => [s.action, pressed && s.pressed]}><Text style={s.back}>返回</Text></Pressable>}
          {!!error && !!transfer && <Pressable accessibilityRole="button" onPress={() => {
            fail('');
            report(undefined);
            retry(n => n + 1);
          }}
              style={({ pressed }) => [s.action, s.primary, pressed && s.pressed]}><Text style={s.white}>重试</Text></Pressable>}
        </View>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  block: { paddingVertical: 16, width: '100%', maxWidth: 352, gap: 12 },
  title: { color: colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center', marginBottom: 4 },
  text: { color: colors.textSecondary, textAlign: 'center', fontSize: 15 },
  bytes: { textAlign: 'center', color: colors.text, fontWeight: '600', fontVariant: ['tabular-nums'] },
  note: { color: colors.textSecondary, textAlign: 'center', lineHeight: 21 },
  track: { height: 9, backgroundColor: colors.border, borderRadius: 5, overflow: 'hidden' },
  bar: { height: 9, backgroundColor: colors.primary },
  error: { color: colors.danger, textAlign: 'center' },
  row: { flexDirection: 'row', justifyContent: 'center', gap: 12 },
  action: { minHeight: 48, minWidth: 100, justifyContent: 'center', alignItems: 'center',
    borderRadius: 12, borderColor: colors.borderStrong, borderWidth: 1 },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  pressed: { opacity: 0.68 },
  back: { color: colors.text, fontWeight: '600' },
  white: { color: colors.white, fontWeight: '700' },
});
