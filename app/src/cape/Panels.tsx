import React from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { capeColors as c } from '../theme';
import { GAME_HELP } from '../help';
import { Button, clock, Medals, s, type Props } from './ui';
import { NauticalMap } from './NauticalMap';

type PanelProps = Props & { exit: () => void; reload: () => void; fullscreen: () => void; full: boolean };
function Settings({ state, pilot }: Props) {
  const { options } = state;
  return (
    <>
      {(
        [
          ['sound', '航行声音', '发动机、水流和提示音'],
          ['steady', '稳定镜头', '减少横摇和船首起伏'],
          ['assist', '靠泊辅助', '接近停靠点时收油减速'],
        ] as const
      ).map(([id, title, subtitle]) => (
        <View key={id} style={s.spread}>
          <View style={s.fill}>
            <Text style={s.text}>{title}</Text>
            <Text style={s.hint}>{subtitle}</Text>
          </View>
          <Button
            label={options[id] ? '开启' : '关闭'}
            icon={options[id] ? 'checkmark-circle' : 'remove-circle-outline'}
            selected={options[id]}
            kind={options[id] ? 'mint' : 'normal'}
            id={'cape-' + id}
            press={() => pilot.change(id, !options[id])}
          />
        </View>
      ))}
      <View style={s.row}>
        <Text style={[s.text, s.fill]}>画质</Text>
        {(['high', 'fast'] as const).map(k => (
          <Button
            id={'cape-quality-' + k}
            key={k}
            label={k === 'high' ? '精细' : '流畅'}
            kind={k === options.quality ? 'mint' : 'normal'}
            selected={k === options.quality}
            press={() => pilot.change('quality', k)}
          />
        ))}
      </View>
      <Text style={s.hint}>精细模式开启动态阴影和水面倒影。发热或卡顿时可切到流畅模式。</Text>
    </>
  );
}

function VoyageMap({ pilot, state, width, height }: Props) {
  const { route, hull, leg } = state;
  const vertical = width < 544 || width < height;
  const dim = Math.floor(Math.min(vertical ? width - 70 : width * 0.465, height - 92, 396));
  return (
    <View style={{ flexDirection: vertical ? 'column' : 'row', gap: 14, alignItems: 'center' }}>
      <NauticalMap chart={pilot.chart} route={route} hull={hull} leg={leg} size={Math.max(158, dim)} />
      <View style={[!vertical ? s.fill : { width: '100%' }, { gap: 4 }]}>
        <Text style={[s.title, { fontSize: 17 }]}>{route.title}</Text>
        {!route.marks.length && (
          <Text style={s.hint}>青色箭头是你的船。虚线框内可以自由探索，靠近岛屿时注意浅滩。</Text>
        )}
        {route.marks.map((m, i) => (
          <View key={m.label} style={s.row}>
            <Ionicons
              name={i < leg ? 'checkmark-circle' : i === leg ? 'navigate-circle' : 'ellipse-outline'}
              size={17}
              color={i < leg ? c.mint : i === leg ? c.sun : c.steel}
            />
            <Text numberOfLines={1} style={[s.text, { fontSize: 14, color: i === leg ? c.sun : c.white }]}>
              {i + 1} {m.label}
            </Text>
          </View>
        ))}
        <Text style={s.hint}>
          水流向{route.current[0] > 0 ? '东' : '西'}
          {route.current[1] > 0 ? '南' : '北'} · {(Math.hypot(...route.current) * 1.94384).toFixed(1)} 节
        </Text>
      </View>
    </View>
  );
}

export function Panels(props: PanelProps) {
  const { pilot, state, width, height, exit, full, fullscreen, reload } = props;
  const { panel, phase, busy, saving, progress, route } = state;
  const run = progress.voyage,
    done = phase === 'result' ? run?.result : null;
  if (!panel && !done) return null;
  const loading = busy || saving;
  const { scoring } = pilot.chart;
  const close = () => pilot.close();
  const head = panel
    ? {
        settings: '航行设置',
        map: '海图',
        pause: '航行暂停',
        help: '驾驶指南',
        leave: '结束驾驶？',
        replace: '开始新的航次？',
        sync: '同步中断',
      }[panel]
    : done?.success
      ? '航次完成'
      : '已超过救援时限';
  const outer = height < 380 ? 6 : 14;
  const widthLimit = panel === 'map' ? 760 : panel === 'help' ? 590 : 465;
  return (
    <View style={[a.overlay, { padding: outer }]} testID={'cape-' + (panel ?? 'result') + '-panel'}>
      <View
        accessibilityViewIsModal
        style={[a.window, { maxWidth: widthLimit, paddingHorizontal: width < 461 ? 14 : 20 }]}
      >
        <View style={s.spread}>
          <Text accessibilityRole="header" style={[s.title, { flex: 1 }]}>
            {head}
          </Text>
          {panel && panel !== 'sync' ? (
            <Button id="cape-dismiss" icon="close" round kind="quiet" label="关闭" press={close} />
          ) : (
            !!done && <Medals count={done.stars} size={22} />
          )}
        </View>
        <ScrollView
          style={a.content}
          contentContainerStyle={[a.sections, height < 355 && { gap: 6, paddingVertical: 3 }]}
        >
          {panel === 'settings' && <Settings {...props} />}
          {panel === 'help' &&
            GAME_HELP.cape.sections
              .filter((_, i) => i !== 4 || Platform.OS === 'web')
              .map(entry => (
                <View key={entry.heading}>
                  <Text style={[s.text, { color: c.mint }]}>{entry.heading}</Text>
                  <Text style={s.hint}>{entry.body}</Text>
                </View>
              ))}
          {panel === 'map' && <VoyageMap {...props} />}
          {panel === 'pause' && (
            <>
              <View style={s.spread}>
                <Text numberOfLines={1} style={s.text}>
                  {route.title} · {clock(state.time)}
                </Text>
                <Text style={[s.hint, { color: c.mint }]}>
                  {state.mode === 'free' ? '自由航行' : loading ? '保存中…' : '已保存'}
                </Text>
              </View>
              <View style={s.row}>
                <Button
                  wide
                  small
                  label="设置"
                  id="cape-adjust"
                  icon="options"
                  press={() => pilot.pause('settings')}
                />
                <Button
                  wide
                  small
                  label="指南"
                  id="cape-manual"
                  icon="help-circle-outline"
                  press={() => pilot.pause('help')}
                />
                <Button wide small label="海图" icon="map-outline" press={() => pilot.pause('map')} />
              </View>
              <View style={s.row}>
                <Button
                  small
                  wide
                  label="镜头复位"
                  icon="locate-outline"
                  press={() => {
                    pilot.center();
                    close();
                  }}
                />
                {Platform.OS === 'web' && (
                  <Button
                    small
                    wide
                    id="cape-expand"
                    icon={full ? 'contract' : 'expand'}
                    label={full ? '退出全屏' : '横屏全屏'}
                    press={fullscreen}
                  />
                )}
              </View>
              <Button
                id="cape-recover"
                label={
                  busy
                    ? '正在返回…'
                    : state.mode === 'free'
                      ? '回到港口'
                      : '返回上个航标 · 扣 ' + scoring.recover + ' 分'
                }
                small
                disabled={loading}
                icon="refresh"
                press={() => pilot.recover()}
              />
            </>
          )}
          {panel === 'leave' && (
            <Text style={s.text}>
              {state.mode === 'free'
                ? '离开后本次自由巡航会结束。'
                : loading
                  ? '正在保存本次航行…'
                  : '航次已保存，下次进入可从当前位置继续。'}
            </Text>
          )}
          {panel === 'replace' && (
            <Text style={s.text}>
              将替换未完成的「{run ? pilot.chart.routes[run.route].title : ''}」，已完成的个人纪录会保留。
            </Text>
          )}
          {panel === 'sync' && (
            <>
              <Text style={s.text}>船已暂停。可重试未确认的操作，或重新载入账号里的航次。</Text>
              <Text style={[s.hint, { color: c.coral }]}>{state.error}</Text>
              <Button id="cape-sync-reload" press={reload} label="重新载入已保存的航次" />
            </>
          )}
          {!panel && done && run && (
            <>
              <Text style={[s.text, { color: c.mint }]}>
                {route.title} · {done.success ? done.score + ' 分' : '可重新挑战'}
              </Text>
              <View style={a.summary}>
                {[
                  [clock(done.ticks / pilot.chart.boat.hz), '用时'],
                  [done.distance + ' m', '航程'],
                  [run.hits, '碰撞'],
                  [run.resets, '复位'],
                ].map(([v, label]) => (
                  <View key={label} style={[s.fill, s.center]}>
                    <Text style={s.mono} numberOfLines={1}>
                      {v}
                    </Text>
                    <Text style={s.hint}>{label}</Text>
                  </View>
                ))}
              </View>
              <Text style={s.hint}>
                建议用时 {clock(route.par)}，超时每秒扣 {scoring.late} 分，碰撞扣 {scoring.impact} 分，返回航标扣{' '}
                {scoring.recover} 分。
              </Text>
              {!!progress.records[run.route] && (
                <Text style={s.hint}>
                  个人最佳 {progress.records[run.route]?.score} 分 · 已完成 {progress.records[run.route]?.count} 次
                </Text>
              )}
            </>
          )}
        </ScrollView>
        {panel === 'pause' ? (
          <View style={s.row}>
            <Button wide small label="选择航线" id="cape-port" disabled={loading} press={() => pilot.port()} />
            <Button
              wide
              small
              kind="accent"
              label="继续驾驶"
              id="cape-resume"
              disabled={busy || !state.ready}
              press={close}
            />
          </View>
        ) : panel === 'sync' ? (
          <View style={s.row}>
            <Button wide small label="离开" press={exit} />
            <Button wide small label="重试同步" id="cape-retry" kind="accent" press={() => pilot.retry()} />
          </View>
        ) : panel === 'replace' || panel === 'leave' ? (
          <View style={s.row}>
            <Button label="取消" wide id="cape-cancel" press={close} />
            <Button
              kind="accent"
              label={panel === 'replace' ? '重新开始' : '返回大厅'}
              wide
              small
              id="cape-confirm"
              disabled={loading}
              press={panel === 'replace' ? () => pilot.embark(false, true) : exit}
            />
          </View>
        ) : !panel && done ? (
          <View style={s.row}>
            <Button wide label="选择航线" id="cape-port" press={() => pilot.port()} />
            <Button
              wide
              kind="accent"
              label="再航一次"
              id="cape-repeat"
              disabled={busy}
              press={() => pilot.embark()}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}
const a = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: c.veil, alignItems: 'center', justifyContent: 'center' },
  window: {
    width: '100%',
    maxHeight: '100%',
    borderRadius: 23,
    paddingTop: 8,
    paddingBottom: 14,
    backgroundColor: c.glassDeep,
    borderWidth: 1,
    borderColor: c.outline,
    gap: 6,
    flexShrink: 1,
  },
  content: { flexGrow: 0, flexShrink: 1 },
  sections: { paddingVertical: 7, gap: 10 },
  summary: {
    backgroundColor: c.panel,
    borderRadius: 13,
    flexDirection: 'row',
    paddingVertical: 14,
    paddingHorizontal: 4,
  },
});
