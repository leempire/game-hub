import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppModal } from './ui';
import { Costs } from './RevolutionCosts';
import { RevolutionOrder, type Order } from './RevolutionOrder';
import { Readout } from './RevolutionReadout';
import { Core, Illustration, palette } from './RevolutionArtView';
import { ranking, type Progress, type Rank, type Report } from './revolution';
import { fontSize, radius, revolutionColors as c, spacing } from './theme';
import { volumeSteps, type useRevolutionSound } from './revolutionSound';

type Confirmation = { kind: 'confirm'; title: string; text: string; action: string; revision: number };
export type Dialog = { kind: 'ranking' | 'cloud' | 'audio' } | { kind: 'gallery'; art?: string } | Confirmation | Order;

function Button({ id, title, onPress, disabled, primary }: {
  id: string; title: string; onPress: () => void; disabled?: boolean; primary?: boolean;
}) {
  return <Pressable accessibilityRole="button" testID={'evo-' + id} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, primary && s.primary, (pressed || disabled) && s.dim]}>
    <Text style={[s.bold, primary && s.dark]}>{title}</Text>
  </Pressable>;
}

function Ranking({ token }: { token: string }) {
  const [rows, setRows] = useState<Rank[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    void ranking(token).then(r => { if (alive) setRows(r); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [token]);
  return <>
    <View style={s.row}><Illustration name="trophy" size={48} />
      <Text accessibilityRole="header" style={s.title}>进化排行</Text>
    </View>
    <Text style={s.body}>按已持有的最高阶程序排名，同阶比数量。展示前 50 名和你的名次。</Text>
    {failed ? <Text style={s.body}>暂时无法获取排行，请稍后再试。</Text> : !rows ?
      <ActivityIndicator color={c.cyan} /> : rows.map(p => <View key={p.place} style={[s.row, p.me && s.me]}>
        <Text style={s.rank}>{p.place}</Text>
        <Text numberOfLines={2} style={[s.bold, s.flex]}>{p.name}{p.me ? '（我）' : ''}</Text>
        <Illustration name={'item'+(p.tier-1)} size={28} />
        <View style={s.right}><Text style={s.bold}>{p.title}</Text><Text style={s.body}>{p.count}</Text></View>
      </View>)}
    {rows && !rows.some(p => p.me) && <Text style={s.body}>持有至少一个程序后即可上榜。</Text>}
  </>;
}

function Collection({ data, selected, select, close }: {
  data: Progress; selected?: string; select: (art?: string) => void; close: () => void;
}) {
  const { width, height, fontScale } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const compact = width < 360 || height - safe.top - safe.bottom < 700;
  const { accent, tint } = palette(data.panel);
  const title = data.resources.find(r => r.tab === data.panel)?.label + '图鉴';
  const production = data.panel === 'items' || data.panel === 'dirt';
  const entries = production ? data.cards.slice().reverse() : data.cards;
  const index = entries.findIndex(item => item.art === selected);
  const unit = entries[index];
  const columns = width < 365 || fontScale > 1.2 ? 3 : 4;
  const step = (offset: number) => <Pressable accessibilityRole="button" disabled={entries.length < 2}
    accessibilityState={{ disabled: entries.length < 2 }} accessibilityLabel={offset < 0 ? '上一件' : '下一件'}
    testID={offset < 0 ? 'evo-prev' : 'evo-next'}
    onPress={() => select(entries[(index+offset+entries.length) % entries.length].art)}
    style={({ pressed }) => [s.smallButton, (pressed || entries.length < 2) && s.dim]}>
    <Ionicons name={offset < 0 ? 'chevron-back' : 'chevron-forward'} size={22} color={accent} />
  </Pressable>;
  return <>
    <View style={[s.row, compact && s.compactRow]}>
      {unit ? <Pressable testID="evo-index" accessibilityLabel={'浏览' + title} accessibilityRole="button"
        onPress={() => select()} style={({ pressed }) => [s.index, { backgroundColor: tint }, pressed && s.dim]}>
        <Ionicons name="grid-outline" size={18} color={accent} />
        <Text style={[s.bold, { color: accent }]}>{title}</Text>
      </Pressable> : <Text accessibilityRole="header" style={s.title}>{title}</Text>}
      <Text style={[s.body, s.flex, s.end]}>{unit ? (index+1)+' / '+entries.length : '共 '+entries.length+' 件'}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="收起图鉴" testID="evo-dismiss-gallery" onPress={close}
        style={({ pressed }) => [s.smallButton, pressed && s.dim]}>
        <Ionicons name="close" size={22} color={c.mist} />
      </Pressable>
    </View>
    {!unit ? <View style={s.grid} testID="evo-gallery">
      {entries.map(entry => <View key={entry.art} style={{ width: columns === 4 ? '25%' : '33.3333%', padding: 3 }}>
        <Pressable testID={'evo-collect-' + entry.art} accessibilityRole="button"
          accessibilityLabel={entry.title + '，' + entry.value} onPress={() => select(entry.art)}
          style={({ pressed }) => [s.tile, pressed && { backgroundColor: tint }]}>
          <Illustration name={entry.art} size={46} />
          <Text style={s.tileTitle}>{entry.title}</Text>
        </Pressable>
      </View>)}
    </View> : <>
      <View style={s.hero}>
        {step(-1)}
        <Core name={unit.art} panel={data.panel} size={compact ? 88 : 138} />
        {step(1)}
      </View>
      <View style={s.detail}>
        <Text accessibilityRole="header" style={[s.title, s.align]} testID="evo-detail-title">{unit.title}</Text>
        <Readout size={16} height={22} color={accent} text={(production ? '持有 ' : '') + unit.value}
          align="center" testID="evo-detail-value" />
        <Readout color={c.mist} text={unit.status} align="center" />
      </View>
      <View>
        <Text style={[s.body, compact && s.compactIntro]}>{unit.stats ? unit.intro.split('\n')[0] : unit.intro}</Text>
        {!!unit.stats && <Readout text={unit.stats} color={c.mist} bold={false} size={13} />}
      </View>
      {unit.offers.map(offer => <View key={offer.key} style={[s.panel, compact && s.compactPanel]}>
        <View style={s.offerLine}>
          <Readout text={offer.label} style={s.offerName} size={15} height={22} />
          <Readout text={offer.effect} style={s.flex} color={c.mist} bold={false} align="right" size={13} />
        </View>
        <Costs costs={offer.costs} compact />
      </View>)}
    </>}
  </>;
}

function AudioOptions({ sound }: { sound: ReturnType<typeof useRevolutionSound> }) {
  return <>
    <Text accessibilityRole="header" style={s.title}>声音设置</Text>
    {(['music', 'effects'] as const).map(k => {
      const label = k === 'music' ? '背景音乐' : '操作音效';
      const enabled = sound.prefs[k];
      const volume = sound.prefs[`${k}Volume`];
      return <View key={k} style={s.audioPanel}>
        <Pressable testID={'evo-toggle-' + k} accessibilityRole="switch" accessibilityLabel={label}
          aria-checked={enabled} accessibilityState={{ checked: enabled }} onPress={() => sound.toggle(k)}
          style={({ pressed }) => [s.audioRow, pressed && s.dim]}>
          <Ionicons name={k === 'music' ? 'musical-notes-outline' : 'volume-medium-outline'} size={21} color={c.cyan} />
          <Text style={[s.bold, s.flex]}>{label}</Text>
          <Text style={[s.body, enabled && s.on]}>{enabled ? '已开启' : '已关闭'}</Text>
          <Ionicons name={enabled ? 'toggle' : 'toggle-outline'} size={25} color={enabled ? c.cyan : c.mist} />
        </Pressable>
        <Text style={s.body}>{k === 'music' ? '《轨道晨光》 · 循环播放' : '仅在手动操作时播放'}</Text>
        <View style={s.volume} accessibilityRole="radiogroup" accessibilityLabel={label + '音量'}>
          {volumeSteps.map(value => <Pressable key={value} accessibilityRole="radio"
            testID={'evo-'+k+'-'+value} accessibilityLabel={label+'音量 '+value+'%'}
            aria-checked={value === volume} accessibilityState={{ checked: value === volume, disabled: !enabled }} disabled={!enabled}
            onPress={() => sound.setVolume(k, value)} style={({ pressed }) => [s.choice,
              value === volume && s.selected, (!enabled || pressed) && s.dim]}>
            <Text style={[s.volumeText, value === volume && s.on]}>{value}%</Text>
          </Pressable>)}
        </View>
      </View>;
    })}
    {sound.prefs.effects && <>
      <Text style={s.bold}>试听音效</Text>
      <View style={s.volume}>
        {([['compile','编译'], ['build','制造'], ['tech','科技'], ['unlock','解锁']] as const).map(([cue, label]) =>
          <Pressable key={cue} testID={'evo-preview-'+cue} accessibilityRole="button"
            accessibilityLabel={'试听'+label} onPress={() => sound.play(cue)}
            style={({ pressed }) => [s.preview, pressed && s.dim]}>
            <Ionicons name="play" size={13} color={c.cyan} />
            <Text style={s.body}>{label}</Text>
          </Pressable>)}
      </View>
    </>}
  </>;
}

type DialogProps = {
  token: string; data: Progress; report: Report | null; clearReport: () => void;
  dialog: Dialog | null; setDialog: (next: Dialog | null) => void;
  commit: (action: string, revision: number, count?: string) => void;
  sound: ReturnType<typeof useRevolutionSound>; busy: boolean;
};

export function RevolutionDialogs({ token, data, report, clearReport, dialog, setDialog, commit, sound, busy }: DialogProps) {
  const { width, height } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const close = () => {
    if (dialog) setDialog(null);
    else clearReport();
  };
  const backupDate = data.backup_at ? new Date(data.backup_at * 1000).toLocaleString('zh-CN') : '';
  const cloud = (backup: boolean) => {
    setDialog({ kind: 'confirm', title: backup ? '保存这份备份？' : '恢复备份？',
      text: backup ? '保留当前进度，并覆盖这个账号上一次手动备份。' :
        '当前进度会被 ' + backupDate + ' 的备份覆盖，并从备份时刻重新计算离线收益。',
      action: backup ? 'backup' : 'restore', revision: data.revision });
  };
  const compact = height - safe.top - safe.bottom < 700;
  const split = compact && width - safe.left - safe.right >= 560;
  return <AppModal visible={!!dialog || !!report} onClose={close} testID="evo-dialog" insets={safe}
    cardStyle={[s.modal, width < 350 && s.narrow, compact && s.compact, dialog?.kind === 'order' && split && s.split]}>
    {dialog?.kind === 'order' && <RevolutionOrder token={token} data={data} order={dialog} busy={busy}
      compact={compact} split={split} close={close} commit={commit} />}
    {dialog?.kind === 'ranking' && <Ranking token={token} />}
    {dialog?.kind === 'gallery' && <Collection data={data} selected={dialog.art} close={close}
      select={art => { sound.play('click'); setDialog({ kind: 'gallery', art }); }} />}
    {dialog?.kind === 'audio' && <AudioOptions sound={sound} />}
    {dialog?.kind === 'cloud' && <>
      <Text accessibilityRole="header" style={s.title}>账号存档</Text>
      <Text style={s.body}>每次操作都会自动保存。使用同一账号可在另一台设备续玩，离线最多生产 24 小时。</Text>
      <Text style={s.body}>{backupDate ? '手动备份 · ' + backupDate : '还没有手动备份'}</Text>
      <Button id="backup" title="备份当前进度" primary disabled={busy} onPress={() => cloud(true)} />
      <Button id="restore" title="恢复备份" disabled={!backupDate || busy} onPress={() => cloud(false)} />
    </>}
    {dialog?.kind === 'confirm' && <>
      <Text accessibilityRole="header" style={s.title}>{dialog.title}</Text>
      <Text style={s.body}>{dialog.text}</Text>
      <Button id="confirm" title="确认操作" primary disabled={busy} onPress={() => commit(dialog.action, dialog.revision)} />
    </>}
    {!dialog && report && <>
      <Text accessibilityRole="header" style={s.title}>离线收益</Text>
      <Text style={s.body}>{report.capped ? '已达到 24 小时离线上限' :
        '离开期间生产了 ' + Math.floor(report.seconds / 60) + ' 分钟'}</Text>
      {report.gains.map(g => <View key={g.name} style={s.row}><Text style={[s.bold, s.flex]}>{g.name}</Text>
        <Text style={s.rank}>+{g.value}</Text></View>)}
    </>}
    {dialog?.kind !== 'order' && <Button id="dialog-close" title={dialog?.kind === 'confirm' ? '取消' : '返回游戏'} onPress={close} />}
  </AppModal>;
}

const s = StyleSheet.create({
  modal: { backgroundColor: c.deep, borderWidth: 1, borderColor: c.edge, gap: 12, padding: spacing.md },
  narrow: { paddingHorizontal: 10 },
  split: { maxWidth: 740, paddingHorizontal: 10 },
  compact: { paddingVertical: 10, gap: 7 },
  compactRow: { paddingVertical: 0 },
  compactIntro: { lineHeight: 20 },
  compactPanel: { paddingVertical: 5, paddingHorizontal: 6, gap: 2 },
  offerLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  offerName: { flex: 0.5 },
  smallButton: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center',
    backgroundColor: c.panel, borderRadius: radius.full },
  index: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10,
    borderRadius: radius.md, flexShrink: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3 },
  tile: { flexGrow: 1, minHeight: 90, borderRadius: radius.md, borderWidth: 1, borderColor: c.rail,
    backgroundColor: c.well, padding: 4, alignItems: 'center', justifyContent: 'center', gap: 6 },
  tileTitle: { color: c.ink, fontWeight: '600', fontSize: fontSize.xs, textAlign: 'center' },
  end: { textAlign: 'right' },
  align: { textAlign: 'center' },
  detail: { alignItems: 'center', gap: 1 },
  hero: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  audioPanel: { gap: 7, backgroundColor: c.panel, padding: 7, borderRadius: radius.md },
  audioRow: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44 },
  volume: { flexDirection: 'row', gap: 3, flexWrap: 'wrap' },
  choice: { flex: 1, minWidth: 44, minHeight: 44, borderRadius: radius.sm, borderColor: c.line, borderWidth: 1,
    justifyContent: 'center', alignItems: 'center', backgroundColor: c.deep },
  selected: { borderColor: c.cyan, backgroundColor: c.active },
  volumeText: { color: c.mist, fontSize: fontSize.xs, fontWeight: '700' },
  on: { color: c.cyan, fontWeight: '800' },
  preview: { flex: 1, flexDirection: 'row', backgroundColor: c.panel, borderRadius: radius.sm,
    alignItems: 'center', justifyContent: 'center', gap: 4, minWidth: 54, minHeight: 44 },
  title: { color: c.ink, fontWeight: '800', fontSize: fontSize.xl },
  body: { color: c.mist, lineHeight: 22, fontSize: fontSize.sm },
  bold: { color: c.ink, fontSize: fontSize.md, fontWeight: '700', flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  panel: { borderRadius: radius.md, padding: 12, minHeight: 52, backgroundColor: c.panel, gap: 6 },
  flex: { flex: 1 },
  right: { alignItems: 'flex-end' },
  me: { backgroundColor: c.active, borderRadius: radius.md, paddingHorizontal: 8 },
  rank: { color: c.cyan, fontSize: fontSize.md, fontWeight: '700' },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm,
    backgroundColor: c.panel, borderRadius: radius.md, borderWidth: 1, borderColor: c.edge },
  primary: { backgroundColor: c.cyan, borderColor: c.cyan },
  dim: { opacity: 0.55 },
  dark: { color: c.night },
});
