import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Path } from 'react-native-svg';
import { wingColors as p } from '../theme';
import { type Key, type Mode, type Sky, clamp, nextFlight, savedFlights } from './flight';
import {
  Action,
  Line,
  PostEdge,
  Rating,
  id,
  skyNames,
  skyGlyphs,
  hues,
  names,
  u,
  type Props,
} from './ui';

function Seal({ size }: { size: number }) {
  return (
    <View style={[u.center, { transform: [{ rotate: '-13deg' }] }]}>
      <Svg width={size} height={size} viewBox="0 0 60 60">
        <Circle cx="30" cy="30" r="28" stroke={p.seal} strokeWidth={2.3} fill="none" />
        <Circle cx="30" cy="30" r="23.5" stroke={p.seal} fill="none" />
        <Path
          d="M9 25H18M42 25H51M8 33H15M44 33H52M18 46Q24 43 30 46T43 46"
          fill="none"
          stroke={p.seal}
          strokeWidth={1.7}
        />
        <Path d="M12 22L46 15 30 42 26 30 19 36 21 27Z" fill={p.seal} />
        <Path d="M20 28L44 17 26 31 20 34Z" fill={p.paper} />
      </Svg>
    </View>
  );
}

export function Port({ g, s, w, h, full, fullscreen, leave }: Props) {
  const narrow = w < 512 || w < h * 0.95;
  const available = narrow ? h - (s.mode === 'free' ? 259 : 154) : h;
  const grid = available < 519;
  const tight = available < 382;
  const tiny = available < 323;
  const room = Math.min(665, available - (tight ? 12 : 28));
  const fit = narrow ? Math.min(w - 22, 413) : clamp(w * 0.365, Math.min(233, w * 0.47), 430);
  const header = tiny ? clamp(available - 218, 26, 37) : tight ? 48 : Math.min(79, room * 0.164);
  const pad = tiny ? 4 : tight ? 8 : clamp(fit * 0.052, 10, 23);
  const gap = tiny ? 2 : tight ? 6 : 9;
  const keys = Object.keys(g.c.routes) as Key[];
  const rows = grid ? Math.ceil((keys.length + 1) / 2) : keys.length + 1;
  const rowGap = grid ? (tiny ? 2 : 5) : 5;
  const showDescription = grid ? available >= 403 : available >= 577;
  const continuation = nextFlight(s.progress, s.mode);
  const saved = savedFlights(s.progress);
  const reserved =
    header +
    (tiny ? 5 : 12) +
    pad * (tiny ? 1 : 1.6) +
    2 * gap +
    (rows - 1) * rowGap +
    (tiny ? 44 : 48) +
    (showDescription ? 39 + gap : 0);
  const lineHeight = clamp(Math.floor((room - reserved) / rows), 44, 70);
  const route = s.mode === 'free' ? undefined : g.c.routes[s.mode];
  const skin = () => g.setOption({ skin: (s.opts.skin + 1) % 3 });

  const tile = (k: Mode, i: number) => {
    const on = k === s.mode,
      r = k === 'free' ? undefined : g.c.routes[k];
    const best = k === 'free' ? undefined : s.progress.records[k];
    const ink = on ? p.paper : p.ink,
      dim = on ? p.muted : p.navy;
    const label = r?.name ?? '自由飞行';
    const scene = r?.sky ?? s.sky;
    const stop = saved.find((item) => item.key === k);
    const pending = stop && r ? '续飞 ' + (stop.leg + 1) + '/' + r.rings.length + ' 环' : '';
    if (grid)
      return (
        <Pressable
          key={k}
          testID={id('route-' + k)}
          accessibilityLabel={label}
          accessibilityRole="button"
          accessibilityState={{ selected: on }}
          onPress={() => g.select(k)}
          style={({ pressed }) => [
            u.center,
            a.route,
            { width: '49%', height: lineHeight, paddingHorizontal: 2, gap: lineHeight > 53 ? 4 : 1 },
            on && a.on,
            pressed && u.down,
          ]}
        >
          <Line size={14} color={ink}>
            {label}
          </Line>
          {pending ? (
            <Line size={11} color={on ? p.mint : p.jade}>
              {pending}
            </Line>
          ) : best ? (
            <View style={[u.row, { gap: 3 }]}>
              <Rating stars={best.stars} size={10} />
              <Line size={10} color={dim}>
                {best.score} 分
              </Line>
            </View>
          ) : (
            <Line size={11} color={dim}>
              {r ? skyNames[scene] + ' · ' + r.rings.length + ' 环' : '无时限'}
            </Line>
          )}
        </Pressable>
      );
    return (
      <Pressable
        key={k}
        testID={id('route-' + k)}
        accessibilityLabel={label}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        onPress={() => g.select(k)}
        style={({ pressed }) => [
          u.row,
          a.route,
          { height: lineHeight, gap: tight ? 7 : 10 },
          on && a.on,
          pressed && u.down,
        ]}
      >
        <View
          style={[
            u.center,
            { width: 31, height: 31, backgroundColor: on ? p.faint : p.paper, borderRadius: 10 },
          ]}
        >
          {k === 'free' ? (
            <Ionicons name="infinite" color={on ? p.mint : p.jade} size={22} />
          ) : (
            <Line size={16} color={on ? p.amber : p.seal}>
              0{i + 1}
            </Line>
          )}
        </View>
        <View style={u.fill}>
          <Line size={fit > 294 ? 17 : 15} color={ink} style={{ fontWeight: '900' }}>
            {label}
          </Line>
          {(lineHeight >= 51 || !!pending) && (
            <Line size={11} color={dim} style={{ marginTop: 2 }}>
              {pending ||
                (r ? r.title + ' · ' + r.rings.length + ' 环' : g.c.spots.length + ' 处起点 · 无时限')}
            </Line>
          )}
        </View>
        {best ? (
          <View style={u.center}>
            <Rating stars={best.stars} size={13} />
            <Line size={10.5} color={ink}>
              {best.score} 分
            </Line>
          </View>
        ) : (
          <View style={[u.row, { gap: 3 }]}>
            <Ionicons
              name={k === 'free' ? 'compass' : skyGlyphs[scene]}
              size={15}
              color={on ? p.amber : p.brass}
            />
            <Line size={12} color={dim}>
              {k === 'free' ? '漫游' : skyNames[scene]}
            </Line>
          </View>
        )}
        <Ionicons
          name={on ? 'checkmark-circle' : 'chevron-forward'}
          size={17}
          color={on ? p.mint : p.brass}
        />
      </Pressable>
    );
  };

  const controls = (
    <View style={[u.row, { gap: 6 }]}>
      {s.opts.album.length > 0 && (
        <Action
          name="album"
          icon="images-outline"
          aria="我的明信片"
          tone="glass"
          disabled={!s.ready}
          onPress={() => g.open('photo')}
        />
      )}
      <Action name="menu-help" icon="help" tone="glass" aria="操作指南" onPress={() => g.open('help')} />
      <Action
        name="menu-settings"
        icon="options-outline"
        tone="glass"
        aria="设置"
        onPress={() => g.open('settings')}
      />
      {Platform.OS === 'web' && (
        <Action
          name="full"
          icon={full ? 'contract' : 'expand'}
          tone="glass"
          aria={full ? '退出全屏' : '全屏'}
          onPress={fullscreen}
        />
      )}
    </View>
  );
  const palette = (
    <Pressable
      testID={id('skin')}
      accessibilityRole="button"
      accessibilityLabel={'换纸机，当前' + names[s.opts.skin]}
      onPress={skin}
      style={({ pressed }) => [u.dark, u.row, a.swatch, pressed && u.down]}
    >
      <Ionicons name="paper-plane" color={p.light} size={17} />
      {((narrow ? w : w - fit) > 345 || s.mode !== 'free') && (
        <Line color={p.light} size={12}>
          {names[s.opts.skin]}
        </Line>
      )}
      {hues.map((tone, k) => (
        <View
          key={tone}
          style={[a.dot, { backgroundColor: tone, borderWidth: s.opts.skin === k ? 2 : 0.5 }]}
        />
      ))}
    </Pressable>
  );
  const journal = s.mode === 'free' && !!g.c.sights?.length && (
    <Action
      name="journal"
      title={
        s.sight
          ? s.sight.name
          : (narrow ? w : w - fit) < 307
            ? '观景册'
            : '观景册　' + s.opts.stamps.length + '/' + g.c.sights.length
      }
      icon="ribbon-outline"
      size={13}
      tone={s.sight ? 'amber' : 'glass'}
      onPress={() => g.open('journal')}
    />
  );
  const times =
    s.mode === 'free' ? (
      <View style={[u.dark, { padding: 6, gap: 5, maxWidth: 266 }]}>
        <View style={[u.row, { gap: 4 }]}>
          {(['day', 'sunset', 'night'] as Sky[]).map((t) => (
            <Action
              key={t}
              name={'sky-' + t}
              selected={s.sky === t}
              size={13}
              title={skyNames[t]}
              tone={s.sky === t ? 'amber' : 'glass'}
              onPress={() => g.select('free', s.spot, t)}
              style={[u.fill, { minWidth: 51 }]}
            />
          ))}
        </View>
        <View style={[u.row, { gap: 3 }]}>
          <Action
            name="spot-prev"
            icon="chevron-back"
            tone="glass"
            aria="上个起点"
            onPress={() => g.select('free', (s.spot + g.c.spots.length - 1) % g.c.spots.length)}
          />
          <View style={[u.fill, u.center]}>
            <Line size={11} color={p.muted}>
              起点　{s.spot + 1} / {g.c.spots.length}
            </Line>
            <Line color={p.white}>{g.c.spots[s.spot][0]}</Line>
          </View>
          <Action
            name="spot-next"
            icon="chevron-forward"
            tone="glass"
            aria="下个起点"
            onPress={() => g.select('free', (s.spot + 1) % g.c.spots.length)}
          />
        </View>
      </View>
    ) : null;
  const pane = (
    <View style={[u.card, { width: fit }]}>
      {(!tiny || h >= 282) && <PostEdge />}
      <View style={{ padding: pad, paddingTop: tiny ? 0 : pad * 0.55, gap }}>
        <View style={[u.row, { height: header, gap: tiny ? 6 : 10 }]}>
          <Seal size={Math.min(header, fit * 0.203, 67)} />
          <View style={u.fill}>
            <Line
              size={Math.min(clamp(fit * 0.108, 23, 41), header * (header > 43 ? 0.52 : 0.69))}
              style={u.title}
            >
              沪上纸翼
            </Line>
            {header > 43 && (
              <Line
                size={clamp(fit * 0.033, 10, 13)}
                color={p.seal}
                style={{ letterSpacing: 1.38, fontWeight: '800' }}
              >
                SHANGHAI / AIR MAIL
              </Line>
            )}
          </View>
        </View>
        <View
          style={
            grid
              ? { flexDirection: 'row', flexWrap: 'wrap', rowGap, justifyContent: 'space-between' }
              : { gap: rowGap }
          }
        >
          {keys.map(tile)}
          {tile('free', keys.length)}
        </View>
        {showDescription && (
          <View style={{ height: 39, justifyContent: 'center' }}>
            <Line size={13} color={p.navy}>
              {route?.desc.split('，')[0] ?? '挑选天色和出发地，随心探索两岸'}
            </Line>
            <Line size={12} color={p.red} style={{ marginTop: 2 }}>
              {route ? route.rings.length + ' 环　·　目标 ' + route.par + ' 秒' : '不影响已保存的航线'}
            </Line>
          </View>
        )}
        <View style={[u.row, { gap: 7 }]}>
          {!!continuation && (
            <Action
              name="continue"
              title="续飞"
              aria={'续飞' + g.c.routes[continuation.key].name}
              icon="play"
              size={14}
              disabled={!s.ready || s.editing}
              onPress={() => g.resume()}
              style={{ minWidth: 76 }}
            />
          )}
          <Action
            name="launch"
            icon={s.ready ? 'paper-plane' : 'hourglass-outline'}
            title={s.editing ? '准备中' : s.ready ? '放飞' : '加载 ' + s.loading + '%'}
            size={tiny ? 15 : 17}
            disabled={!s.ready || s.editing}
            style={[u.fill, { minHeight: tiny ? 44 : 48 }]}
            tone="seal"
            onPress={() => g.start()}
          />
        </View>
      </View>
    </View>
  );
  const back = (
    <Action
      name="back"
      aria="返回游戏库"
      icon="chevron-back"
      tone="glass"
      disabled={s.editing}
      onPress={leave}
    />
  );
  if (narrow)
    return (
      <ScrollView
        testID={id('port')}
        contentContainerStyle={{ padding: 10, gap: 9, flexGrow: 1, alignItems: 'center' }}
      >
        <View style={[u.spread, { width: '100%' }]}>
          {back}
          {controls}
        </View>
        <View style={{ flex: 1, minHeight: 0, maxHeight: 180 }} />
        {times}
        {pane}
        <View style={[u.row, { gap: 6 }]}>
          {journal}
          {palette}
        </View>
      </ScrollView>
    );
  const outside = clamp(h * 0.031, 7, 26);
  return (
    <View
      testID={id('port')}
      style={[u.fill, { alignItems: 'flex-start', justifyContent: 'center', paddingLeft: outside }]}
    >
      {pane}
      <View style={[u.row, { gap: 6, position: 'absolute', right: outside, top: outside }]}>
        {controls}
        {back}
      </View>
      <View
        style={{ position: 'absolute', bottom: outside, right: outside, alignItems: 'flex-end', gap: 8 }}
      >
        {times}
        <View style={[u.row, { gap: 6 }]}>
          {journal}
          {(!tiny || !times) && palette}
        </View>
      </View>
      {continuation && !tiny && w > 766 && s.mode !== 'free' && (
        <View
          style={[
            u.glass,
            { position: 'absolute', bottom: outside, left: fit + outside * 2, padding: 10 },
          ]}
        >
          <Line color={p.light} size={13}>
            续飞 · {g.c.routes[continuation.key].name}　{continuation.leg + 1} 环
          </Line>
        </View>
      )}
    </View>
  );
}
const a = StyleSheet.create({
  route: {
    paddingHorizontal: 9,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: p.lineDark,
    backgroundColor: p.light,
  },
  on: { borderColor: p.ink, backgroundColor: p.navy },
  swatch: { paddingHorizontal: 11, minHeight: 44, gap: 7 },
  dot: { width: 14, height: 14, borderRadius: 7, borderColor: p.paper },
});
