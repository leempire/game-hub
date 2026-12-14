import React from 'react';
import { View, Text, ScrollView, StyleSheet, Platform } from 'react-native';
import { wingColors as p } from '../theme';
import { GAME_HELP } from '../help';
import { PostcardView } from './PostcardView';
import { MapView, SightMap } from './Map';
import { Journal } from './Journal';
import { Splits } from './Splits';
import { u, id, Line, PostEdge, Rating, Action, fmt, names, type Props, type Icon } from './ui';
import type { Options } from './prefs';

const headings = {
  pause: '暂停飞行',
  help: '飞行指南',
  settings: '纸机与设置',
  chart: '航线地图',
  splits: '分段计时',
  leave: '离开飞行',
  sync: '飞行尚未保存',
  replace: '重新放飞',
  result: '信已送达',
};

function Preferences({ g, s, full, fullscreen }: Props) {
  const toggle = (
    k: Exclude<keyof Options, 'skin' | 'album' | 'stamps'>,
    title: string,
    icon: Icon,
    pair = ['关闭', '开启'],
  ) => (
    <Action
      name={'opt-' + k}
      selected={s.opts[k]}
      tone={s.opts[k] ? 'ink' : 'paper'}
      style={{ width: '48%', justifyContent: 'space-evenly' }}
      onPress={() => g.setOption({ [k]: !s.opts[k] })}
      icon={icon}
      title={title + ' ' + pair[Number(s.opts[k])]}
      size={13}
    />
  );
  return (
    <View style={{ gap: 10 }}>
      <View style={u.group}>
        {names.map((label, i) => (
          <Action
            name={'skin-' + i}
            key={label}
            title={label}
            style={u.fill}
            size={14}
            selected={s.opts.skin === i}
            onPress={() => g.setOption({ skin: i })}
            tone={i === s.opts.skin ? 'seal' : 'paper'}
          />
        ))}
      </View>
      <View style={u.group}>
        {toggle('sound', '声音', 'volume-medium-outline')}
        {toggle('music', '音乐', 'musical-notes-outline')}
        {toggle('steady', '稳镜', 'videocam-outline')}
        {toggle('high', '画质', 'image-outline', ['流畅', '精细'])}
        {toggle('assist', '辅助', 'compass-outline')}
        {toggle('invert', '俯仰', 'swap-vertical', ['正向', '反向'])}
        {toggle('guides', '指引', 'navigate-outline')}
        {toggle('ghost', '同飞', 'trail-sign-outline')}
        {Platform.OS === 'web' && (
          <Action
            name="full-play"
            title={full ? '退出全屏' : '网页全屏'}
            icon={full ? 'contract' : 'expand'}
            tone="paper"
            style={{ width: '48%' }}
            size={13}
            onPress={fullscreen}
          />
        )}
      </View>
      <Text style={u.body}>
        接近光环时，辅助会在松杆后微调方向。稳镜能减少镜头倾斜。同飞会显示自己最快的纸翼和过环时间差。改画质会重新加载场景，飞行进度保留。
      </Text>
    </View>
  );
}

function Scorecard({ g, s, w, h }: Props) {
  const run = s.run;
  const r = run.route === 'free' ? undefined : g.c.routes[run.route];
  const seconds = run.ticks / g.c.rules.hz;
  const result = run.result;
  const status = run.route === 'free' ? '自由飞行不占用存档' : s.saving ? '正在保存…' : '已保存';
  const best = run.route === 'free' ? undefined : s.progress.records[run.route];
  const small = h < 367 || w < 379;
  return (
    <View style={[u.dark, { padding: small ? 9 : 14, gap: small ? 5 : 10 }]}>
      <View style={u.spread}>
        <Line size={18} color={p.paper}>
          {r?.name ?? '自由飞行'}
        </Line>
        {result ? (
          <Rating size={21} stars={result.stars} />
        ) : (
          <Line name="save" size={13} color={p.mint}>
            {status}
          </Line>
        )}
      </View>
      {result && (
        <View style={u.spread}>
          <Line name="score" color={p.amber} size={25}>
            {result.score} 分
          </Line>
          <Line size={13} color={p.white}>
            最佳 {best?.score ?? 0} 分
          </Line>
        </View>
      )}
      <View style={u.spread}>
        <Line color={p.white} size={w < 361 ? 12 : 14}>
          {fmt(seconds)}
        </Line>
        <Line color={p.white} size={w < 361 ? 12 : 14}>
          {r ? '过环 ' + run.leg + ' / ' + r.rings.length : '已飞 ' + Math.round(run.distance) + ' m'}
        </Line>
        {r && (
          <Line color={p.white} size={w < 361 ? 12 : 14}>
            穿心 {run.centers}
          </Line>
        )}
        <Line color={p.white} size={w < 361 ? 12 : 14}>
          碰撞 {run.hits}
        </Line>
      </View>
      {r && (
        <Line color={p.muted} size={12}>
          {result
            ? '目标 ' + r.par + ' 秒　·　复位 ' + run.resets + ' 次'
            : '下一环　' + (r.rings[run.leg]?.[4] ?? '抵达终点')}
        </Line>
      )}
    </View>
  );
}

export function Panels(props: Props) {
  const { g, s, w, h, leave, reload } = props;
  const k = s.panel ?? (s.page === 'result' ? 'result' : undefined);
  if (!k) return null;
  if (k === 'photo') return <PostcardView {...props} />;
  if (k === 'journal') return <Journal {...props} />;
  if (k === 'chart' && s.run.route === 'free' && g.c.sights?.length) return <SightMap {...props} />;
  const unready = !s.ready || s.editing;
  const disabled = s.saving || s.editing;
  const small = h < 367;
  const dismiss = () => g.close();
  const sub = (panel: 'help' | 'settings' | 'chart' | 'journal', label: string, icon: Icon) => (
    <Action
      name={'open-' + panel}
      icon={icon}
      tone="paper"
      onPress={() => g.open(panel)}
      title={label}
      size={13}
      style={u.fill}
    />
  );
  return (
    <View style={[StyleSheet.absoluteFill, u.center, { backgroundColor: p.dim }]}>
      <View
        testID={id('panel-' + k)}
        style={[
          u.card,
          { maxHeight: h - 16, width: Math.min(w - 18, k === 'help' || k === 'settings' ? 536 : 472) },
        ]}
      >
        <PostEdge />
        <View style={[u.spread, { paddingLeft: 16, paddingRight: 6, height: small ? 45 : 53 }]}>
          <Line style={u.title} size={20}>
            {headings[k]}
          </Line>
          {(k === 'result' || k === 'pause') && s.run.route !== 'free' && s.run.splits && (
            <Action
              name="open-splits"
              title="分段"
              icon="stopwatch-outline"
              tone="paper"
              size={13}
              onPress={() => g.open('splits')}
            />
          )}
          {k === 'result' && (
            <Action
              name="photo"
              size={14}
              title="取景"
              icon="camera-outline"
              tone="paper"
              disabled={unready}
              onPress={() => g.open('photo')}
            />
          )}
          {k !== 'result' && k !== 'sync' && (
            <Action
              name="dismiss"
              icon="close"
              aria="关闭"
              tone="paper"
              onPress={dismiss}
              disabled={s.editing}
            />
          )}
        </View>
        <ScrollView
          key={k}
          style={{ flexShrink: 1 }}
          contentContainerStyle={{
            paddingHorizontal: small ? 9 : 14,
            paddingBottom: small ? 2 : 10,
            gap: small ? 5 : 9,
          }}
        >
          {(k === 'pause' || k === 'result') && (
            <>
              <Scorecard {...props} />
              {k === 'pause' ? (
                <>
                  <View style={u.group}>
                    {sub('chart', '地图', 'map-outline')}
                    {s.run.route === 'free' &&
                      !!g.c.sights?.length &&
                      sub('journal', '观景册', 'ribbon-outline')}
                    {sub('settings', '设置', 'options-outline')}
                    {sub('help', '操作', 'help-circle-outline')}
                  </View>
                  <View style={[u.row, { gap: 7 }]}>
                    <Action
                      name="photo"
                      title="取景"
                      tone="ink"
                      icon="camera-outline"
                      disabled={unready}
                      size={14}
                      style={u.fill}
                      onPress={() => g.open('photo')}
                    />
                    <Action
                      name="reset"
                      style={u.fill}
                      tone="paper"
                      size={14}
                      icon="refresh"
                      disabled={disabled || unready}
                      onPress={() => g.recover()}
                      title={s.mode === 'free' || !s.run.leg ? '回到起飞点' : '返回上一环'}
                    />
                  </View>
                </>
              ) : (
                <View style={{ gap: 3, paddingHorizontal: 4 }}>
                  <Text style={[u.body, { fontSize: 13, lineHeight: 19 }]}>
                    完赛 800 分，穿心最多加 200 分。碰撞扣 85 分，复位扣 55 分。
                  </Text>
                  <Text style={[u.body, { fontSize: 13, lineHeight: 19 }]}>
                    超时每秒扣 4 分。680 分得两星，900 分得三星。
                  </Text>
                </View>
              )}
            </>
          )}
          {k === 'chart' && <MapView {...props} />}
          {k === 'settings' && <Preferences {...props} />}
          {k === 'splits' && <Splits {...props} />}
          {k === 'help' && (
            <>
              {GAME_HELP.paperwing.sections.map((part) => (
                <View key={part.heading} style={u.info}>
                  <Line color={p.seal} size={16}>
                    {part.heading}
                  </Line>
                  <Text style={u.body}>{part.body}</Text>
                </View>
              ))}
              <Text style={u.body}>
                转过头时松杆回正，再小幅调整。方向错过了可以掉头反向穿环。俯冲时加速，连续拉升会减速。先看高度差，临近了再对准中心。
              </Text>
            </>
          )}
          {k === 'replace' && (
            <Text style={u.body}>
              将从这条航线的起点重新出发。其他航线的进度、已获星级和纪录都会保留。
            </Text>
          )}
          {k === 'leave' && (
            <Text style={u.body}>
              {s.run.route === 'free'
                ? '这次自由飞行会结束，正式航线不受影响。'
                : s.saving
                  ? '正在保存本次飞行…'
                  : '进度已保存。下次打开沪上纸翼，选「续飞」即可接着飞。'}
            </Text>
          )}
          {k === 'sync' && (
            <Text style={u.body}>
              {s.warning || '正在重试…'}　可以重试本次操作。重新载入会回到最后一次成功保存的位置。
            </Text>
          )}
        </ScrollView>
        <View
          style={[
            u.row,
            { gap: 8, paddingHorizontal: 12, paddingBottom: small ? 7 : 12, paddingTop: 3 },
          ]}
        >
          {k === 'pause' || k === 'result' ? (
            <>
              <Action
                name="port"
                tone="paper"
                title="选航线"
                icon="albums-outline"
                style={u.fill}
                disabled={disabled}
                onPress={() => g.port()}
              />
              <Action
                name={k === 'pause' ? 'resume' : 'again'}
                tone="seal"
                icon={k === 'pause' ? 'play' : 'reload'}
                style={u.fill}
                title={unready ? '加载中' : k === 'pause' ? '继续飞行' : '再飞一次'}
                disabled={unready}
                onPress={() => (k === 'pause' ? g.close() : g.start(true))}
              />
            </>
          ) : k === 'sync' ? (
            <>
              <Action
                name="reload"
                title="重新载入"
                style={u.fill}
                tone="paper"
                onPress={reload}
                disabled={!s.warning}
              />
              <Action
                name="retry"
                title="重试"
                style={u.fill}
                tone="seal"
                onPress={() => g.retry()}
                disabled={!s.warning}
              />
            </>
          ) : k === 'leave' || k === 'replace' ? (
            <>
              <Action
                name="cancel"
                title="取消"
                style={u.fill}
                tone="paper"
                onPress={dismiss}
                disabled={s.editing}
              />
              <Action
                name="confirm"
                tone="seal"
                title={k === 'leave' ? '回游戏库' : '确认放飞'}
                style={u.fill}
                disabled={disabled}
                onPress={() => (k === 'leave' ? leave() : g.start(true))}
              />
            </>
          ) : (
            <Action name="okay" style={u.fill} title="返回" onPress={dismiss} />
          )}
        </View>
      </View>
    </View>
  );
}
