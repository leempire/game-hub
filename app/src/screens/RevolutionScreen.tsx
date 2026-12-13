import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ImageBackground, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackParamList } from '../navigation';
import { useAuth } from '../auth';
import { GameHelpButton } from '../help';
import { notify } from '../utils';
import { fontSize, radius, revolutionColors as c, spacing } from '../theme';
import { background } from '../revolutionArt';
import { useRevolution, type Unit, type Offer } from '../revolution';
import { useRevolutionSound } from '../revolutionSound';
import { Core, Illustration } from '../RevolutionArtView';
import { Batches, Overview, Reserves, SystemTabs, UnitCard } from '../RevolutionLab';
import { RevolutionDialogs, type Dialog } from '../RevolutionDialogs';

export default function RevolutionScreen() {
  const { token } = useAuth();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const safe = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const usableHeight = height - safe.top - safe.bottom;
  const small = height < 610 || usableHeight < 570;
  const usableWidth = width - safe.left - safe.right;
  const wide = (usableWidth >= 740 && fontScale < 1.5) || (small && usableWidth >= 568 && fontScale <= 1.15);
  const sound = useRevolutionSound();
  const { data, panel, setPanel, batch, setBatch, offline, clearOffline, error, reload, submit, loading, posting } =
    useRevolution(token);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [feedback, setFeedback] = useState<{ art: string; title?: string }>();
  const scroll = useRef<ScrollView | null>(null);
  const busy = loading || !!posting || !!error;
  const switchTo = (tab: string) => {
    sound.play('click');
    setFeedback(undefined);
    setPanel(tab);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  useEffect(() => {
    if (!feedback) return;
    const id = setTimeout(() => setFeedback(undefined), feedback.title ? 2100 : 460);
    return () => clearTimeout(id);
  }, [feedback]);
  const commit = async (action: string, revision?: number) => {
    setDialog(null);
    const next = await submit(action, revision !== undefined, revision);
    if (!next || !data) { sound.play('error'); return; }
    if (action === 'backup' || action === 'restore') {
      notify(action === 'backup' ? '已备份当前进度' : '已恢复备份');
      sound.play('confirm');
    } else if (action === 'restart') {
      sound.play('restart');
      notify('已重启，根权限已保留');
    } else {
      const current = data.cards.find(u => u.offers.some(o => o.key === action));
      const discovered = next.cards.find(u => !data.cards.some(old => old.art === u.art));
      const opened = next.resources.find(r => !r.locked && data.resources.some(old => old.tab === r.tab && old.locked));
      const unlocked = discovered ?? (action.startsWith('unlock:') ? current : undefined)
        ?? (opened && { art: opened.art, title: opened.label });
      if (unlocked) {
        sound.play('unlock');
        setFeedback({ art: unlocked.art, title: unlocked.title });
      } else {
        if (current) setFeedback({ art: current.art });
        if (action.startsWith('compile:')) sound.play('compile');
        else if (action.startsWith('build:')) sound.play('build');
        else if (action.startsWith('tech:')) sound.play('tech');
        else sound.play('upgrade');
      }
    }
    if (action === 'restart' || action === 'restore') {
      setFeedback(undefined);
      setPanel('items');
      scroll.current?.scrollTo({ y: 0, animated: false });
    }
  };
  const act = (offer: Offer, unit: Unit) => {
    if (!data || !offer.enabled || busy) return;
    if (offer.confirm) {
      sound.play('click');
      setDialog({ kind: 'confirm', action: offer.key, revision: data.revision, title: unit.title + ' · ' + offer.label,
        text: offer.confirm + ' ' + offer.costs.map(v => v.need + ' ' + v.label).join('、') });
    } else void commit(offer.key);
  };
  const open = (d: Dialog) => { sound.play('click'); setDialog(d); };
  const icon = (id: string, name: React.ComponentProps<typeof Ionicons>['name'], label: string, press: () => void) =>
    <Pressable testID={'evo-' + id} accessibilityRole="button" accessibilityLabel={label}
      disabled={id !== 'back' && !data} onPress={press} style={({ pressed }) => [s.tool, pressed && s.pressed]}>
      <Ionicons name={name} size={22} color={c.ink} />
    </Pressable>;
  const browse = () => open({ kind: 'gallery' });
  const batches = data?.cards.length ? <Batches data={data} batch={batch} disabled={!!posting}
    choose={b => { sound.play('click'); setBatch(b); }} /> : null;
  const cards = data && (data.panel !== panel && !error ? <ActivityIndicator color={c.cyan} style={s.spinner} /> : data.cards.length ? <>
    {data.cards.map(unit => <UnitCard key={unit.art} unit={unit} act={act} busy={busy} posting={posting}
      panel={data.panel} highlighted={feedback?.art === unit.art}
      inspect={selected => open({ kind: 'gallery', art: selected.art })} />)}
    <Text style={s.hint}>点物品查看详情 · 百分比按可购买数量计算</Text>
  </> : <View testID="evo-locked" style={s.locked}>
    {!small && <Core name={data.resources.find(t => t.tab === data.panel)!.art} panel={data.panel} size={116} />}
    <Text style={s.title}>尚未解锁</Text>
    <Text style={s.hint}>{data.goal.title} · {data.goal.detail}</Text>
    <Pressable accessibilityRole="button" style={s.unlockButton}
      onPress={() => switchTo(data.panel === 'dark' ? 'thunder' : 'items')}>
      <Text style={s.unlockText}>{data.panel === 'dark' ? '提高算力' : '编译程序'}</Text>
    </Pressable>
  </View>);
  return <ImageBackground style={s.scene} source={background} resizeMode="cover" testID="evo-screen">
    <StatusBar style="light" />
    <View style={[s.safe, { paddingTop: safe.top, paddingBottom: safe.bottom, paddingLeft: safe.left, paddingRight: safe.right }]}>
      <View style={s.container}>
        <View style={[s.header, small && s.shortHeader]}>
          {icon('back', 'chevron-back', '返回游戏大厅', () => nav.popTo('MainTabs'))}
          {feedback?.title ? <View pointerEvents="none" style={s.notice} accessibilityLiveRegion="polite"
            testID="evo-unlock">
            <Illustration name={feedback.art} size={32} />
            <View style={s.noticeLabel}>
              <Text style={s.sync}>已解锁</Text>
              <Text style={s.noticeText}>{feedback.title}</Text>
            </View>
          </View> : <View style={s.brand}>
            <Text accessibilityRole="header" numberOfLines={1} style={s.title}>数衍</Text>
            {width >= 378 && <Text style={[s.sync, !!error && s.red]} numberOfLines={1}>
              {error ? '等待重连' : posting || !data ? '同步中' : '自动保存'}
            </Text>}
          </View>}
          {icon('audio', sound.prefs.music || sound.prefs.effects ? 'volume-medium-outline' : 'volume-mute-outline',
            '声音设置', () => open({ kind: 'audio' }))}
          {icon('ranking', 'trophy-outline', '进化排行', () => open({ kind: 'ranking' }))}
          {icon('cloud', 'cloud-done-outline', '账号存档', () => open({ kind: 'cloud' }))}
          <View style={s.tool}><View style={s.help}><GameHelpButton game="revolution" size={28} /></View></View>
        </View>
        {!!error && <Pressable accessibilityRole="button" testID="evo-retry" onPress={reload} style={s.retry}>
          <Text style={s.red}>{data ? '连接中断，自动重试中' : error} · 点此重试</Text>
        </Pressable>}
        {data && token ? <>
          <SystemTabs resources={data.resources} panel={panel} disabled={!!posting} switchTo={switchTo} small={small} />
          {wide ? <View style={[s.layout, s.wide, small && s.compact]}>
            <ScrollView style={[s.sidebar, small && s.smallSidebar]} contentContainerStyle={s.group} bounces={false}>
              <Overview data={data} wide={!small} compact={small} slim={usableWidth < 700} browse={browse} />
              <Reserves data={data} wide={!small} />
            </ScrollView>
            <View style={[s.group, s.units]}>
              {batches}
              <ScrollView ref={scroll} style={s.scroll} contentContainerStyle={s.group} bounces={false}>{cards}</ScrollView>
            </View>
          </View> : <ScrollView ref={scroll} style={s.scroll} contentContainerStyle={s.layout}
            stickyHeaderIndices={[1]} bounces={false}>
            <Overview data={data} wide={false} compact={usableHeight < 660 || width < 355} browse={browse} />
            <View style={s.sticky}>
              <Reserves data={data} wide={false} />
              {batches}
            </View>
            <View style={s.group}>{cards}</View>
          </ScrollView>}
          <RevolutionDialogs token={token} data={data} dialog={dialog} setDialog={setDialog}
            report={offline} clearReport={clearOffline} busy={busy} commit={commit} sound={sound} />
        </> : !error && <ActivityIndicator size="large" color={c.cyan} style={s.spinner} />}
      </View>
    </View>
  </ImageBackground>;
}

const s = StyleSheet.create({
  scene: { flex: 1, width: '100%', height: '100%', backgroundColor: c.night },
  safe: { flex: 1, backgroundColor: c.shade },
  container: { flex: 1, width: '100%', alignSelf: 'center', maxWidth: 1050 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingHorizontal: 4 },
  shortHeader: { minHeight: 46 },
  tool: { width: 44, height: 46, justifyContent: 'center', alignItems: 'center' },
  brand: { flex: 1, flexDirection: 'row', gap: 10, alignItems: 'center' },
  title: { fontSize: fontSize.xl, color: c.ink, fontWeight: '800', letterSpacing: 2 },
  sync: { flexShrink: 1, color: c.cyan, fontSize: fontSize.xs },
  help: { backgroundColor: c.ink, borderRadius: radius.full },
  pressed: { backgroundColor: c.halo, borderRadius: radius.md },
  retry: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', backgroundColor: c.deep },
  red: { color: c.red },
  scroll: { flex: 1, minHeight: 0 },
  layout: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 10, padding: 10, paddingTop: 4, paddingBottom: 32 },
  sticky: { backgroundColor: c.deep, borderRadius: radius.md, overflow: 'hidden' },
  wide: { flex: 1, maxWidth: 1050, flexDirection: 'row', gap: 18, paddingTop: 10 },
  compact: { paddingTop: 0, paddingBottom: 6, gap: 10 },
  group: { gap: 10 },
  sidebar: { flex: 0.84, minWidth: 0 },
  smallSidebar: { flex: 0.95 },
  units: { flex: 1.2, minWidth: 0 },
  hint: { color: c.mist, fontSize: fontSize.sm, lineHeight: 21, textAlign: 'center',
    borderRadius: radius.md, backgroundColor: c.shadeStrong, padding: spacing.sm },
  locked: { padding: 24, borderRadius: radius.lg, backgroundColor: c.glass, borderWidth: 1, borderColor: c.line,
    gap: 10, justifyContent: 'center', alignItems: 'center' },
  unlockButton: { paddingHorizontal: spacing.lg, borderRadius: radius.md, minHeight: 48,
    alignItems: 'center', justifyContent: 'center', backgroundColor: c.cyan },
  unlockText: { fontSize: fontSize.md, color: c.night, fontWeight: '800' },
  notice: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 },
  noticeLabel: { flexShrink: 1 },
  noticeText: { fontWeight: '800', color: c.gold, fontSize: fontSize.sm },
  spinner: { flex: 1, minHeight: 100 },
});
