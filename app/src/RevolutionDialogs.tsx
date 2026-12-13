import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppModal } from './ui';
import { Illustration } from './RevolutionLab';
import { ranking, type Progress, type Rank, type Report, type Unit } from './revolution';
import { fontSize, radius, revolutionColors as c, spacing } from './theme';
import type { useRevolutionSound } from './revolutionSound';

type Confirmation = { kind: 'confirm'; title: string; text: string; action: string; revision: number };
export type Dialog = { kind: 'ranking' | 'cloud' | 'audio' } | { kind: 'unit'; unit: Unit } | Confirmation;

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
    <Text accessibilityRole="header" style={s.title}>进化排行</Text>
    <Text style={s.body}>按已持有的最高阶程序排名，同阶比数量。展示前 50 名和你的名次。</Text>
    {failed ? <Text style={s.body}>暂时无法获取排行，请稍后再试。</Text> : !rows ?
      <ActivityIndicator color={c.cyan} /> : rows.map(p => <View key={p.place} style={[s.row, p.me && s.me]}>
        <Text style={s.rank}>{p.place}</Text>
        <Text numberOfLines={2} style={[s.bold, s.flex]}>{p.name}{p.me ? '（我）' : ''}</Text>
        <View style={s.right}><Text style={s.bold}>{p.title}</Text><Text style={s.body}>{p.count}</Text></View>
      </View>)}
    {rows && !rows.some(p => p.me) && <Text style={s.body}>持有至少一个程序后即可上榜。</Text>}
  </>;
}

function Collection({ unit }: { unit: Unit }) {
  return <>
    <View style={s.row}>
      <Illustration name={unit.art} size={68} />
      <View style={s.flex}>
        <Text accessibilityRole="header" style={s.title}>{unit.title} · {unit.value}</Text>
        <Text style={s.body}>{unit.status}</Text>
      </View>
    </View>
    <Text style={s.body}>{unit.intro}</Text>
    {unit.offers.map(offer => <View key={offer.key} style={s.panel}>
      <Text style={s.bold}>{offer.label}</Text>
      <Text style={s.body}>{offer.effect}</Text>
      {offer.costs.map(cost => <Text key={cost.label} style={[s.body, cost.short && s.red]}>
        {cost.label} · 持有 {cost.have} / 需要 {cost.need}
      </Text>)}
    </View>)}
  </>;
}

type DialogProps = {
  token: string; data: Progress; report: Report | null; clearReport: () => void;
  dialog: Dialog | null; setDialog: (next: Dialog | null) => void;
  commit: (action: string, revision: number) => void;
  sound: ReturnType<typeof useRevolutionSound>; busy: boolean;
};

export function RevolutionDialogs({ token, data, report, clearReport, dialog, setDialog, commit, sound, busy }: DialogProps) {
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
  return <AppModal visible={!!dialog || !!report} onClose={close} cardStyle={s.modal} testID="evo-dialog">
    {dialog?.kind === 'ranking' && <Ranking token={token} />}
    {dialog?.kind === 'unit' && <Collection unit={dialog.unit} />}
    {dialog?.kind === 'audio' && <>
      <Text accessibilityRole="header" style={s.title}>声音设置</Text>
      {(['music', 'effects'] as const).map(k => (
        <Pressable key={k} testID={'evo-toggle-' + k} accessibilityRole="switch"
          accessibilityState={{ checked: sound.prefs[k] }} onPress={() => sound.toggle(k)} style={[s.row, s.panel]}>
          <Ionicons name={k === 'music' ? 'musical-notes-outline' : 'volume-medium-outline'} size={21} color={c.cyan} />
          <Text style={[s.bold, s.flex]}>{k === 'music' ? '背景音乐' : '操作音效'}</Text>
          <Text style={s.body}>{sound.prefs[k] ? '开启' : '关闭'}</Text>
        </Pressable>
      ))}
    </>}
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
    <Button id="dialog-close" title={dialog?.kind === 'confirm' ? '取消' : '返回游戏'} onPress={close} />
  </AppModal>;
}

const s = StyleSheet.create({
  modal: { backgroundColor: c.deep, borderWidth: 1, borderColor: c.edge, gap: 14 },
  title: { color: c.ink, fontWeight: '800', fontSize: fontSize.xl },
  body: { color: c.mist, lineHeight: 22, fontSize: fontSize.sm },
  bold: { color: c.ink, fontSize: fontSize.md, fontWeight: '700', flexShrink: 1 },
  red: { color: c.red },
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
