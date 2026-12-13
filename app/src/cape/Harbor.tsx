import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { capeColors as c } from '../theme';
import { Button, clock, Medals, s, type Props, type IconName } from './ui';
import type { Mode, Weather } from './helm';
import { NauticalMap } from './NauticalMap';

const weather: Record<Weather, string> = { day: '晴日', sunset: '日落', haze: '薄雾' };
const choices: [Mode, IconName, string][] = [
  ['light', 'sunny-outline', '直行靠泊'],
  ['sunset', 'partly-sunny-outline', '绕礁接客'],
  ['rescue', 'help-buoy-outline', '限时救援'],
  ['free', 'compass-outline', '随心探索'],
];

type HarborProps = Props & { back: () => void; fullscreen: () => void; full: boolean };
export function Harbor({ pilot, state, width, height, back, fullscreen, full }: HarborProps) {
  const { mode, route, progress, ready, busy } = state;
  const portrait = width <= height * 1.08 && height >= 430;
  // 普通版要容纳四条路线、上次航次及出发区，窄列还要给标题预留宽度。
  const compact = height < 496 || width < 768 || portrait;
  const short = height < 349;
  const squat = height < 302;
  const thin = width < 535 && !portrait;
  const gap = short ? 3 : compact ? 6 : 10;
  const pad = short ? 8 : compact ? 12 : 22;
  const saved = progress.voyage;
  const resume = saved && !saved.result && saved.tick > 0;
  const selected = mode !== 'free' ? progress.records[mode] : null;
  const left = portrait ? width : Math.min(width * 0.44, Math.max(225, Math.min(353, width * 0.315)));
  const changing = busy || !ready;
  const size = Math.floor(Math.min(336, portrait ? height - 390 : height - 155, width - left || width * 0.73));
  const preview =
    !ready && size >= 110 ? (
      <View pointerEvents="none" style={s.center}>
        <NauticalMap chart={pilot.chart} route={route} hull={state.hull} leg={0} size={size} />
      </View>
    ) : null;
  const header = (
    <View style={s.row}>
      <Button icon="chevron-back" label="返回大厅" id="cape-library" press={back} round />
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={[a.name, { fontSize: width < 345 ? 21 : compact ? 23 : 32 }]}
      >
        岬湾航线
      </Text>
    </View>
  );
  const tools = (
    <View style={[s.row, { gap: short || width < 345 ? 3 : 7 }]}>
      {Platform.OS === 'web' && (
        <Button
          round
          icon={full ? 'contract-outline' : 'expand-outline'}
          label={full ? '退出全屏' : '横屏全屏'}
          press={fullscreen}
          id="cape-full"
        />
      )}
      <Button icon="help-circle-outline" label="驾驶指南" id="cape-help" press={() => pilot.pause('help')} round />
      <Button
        icon="options-outline"
        label="航行设置"
        id="cape-options"
        press={() => pilot.pause('settings')}
        round
      />
    </View>
  );
  const prior = resume && (
    <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={[s.mono, { color: c.mint, fontSize: 12 }]}>
      上次 · {pilot.chart.routes[saved.route].title} {clock(saved.tick / pilot.chart.boat.hz)}
    </Text>
  );
  const detail = (
    <View style={[s.shell, { gap: 6, padding: short ? 9 : 12, backgroundColor: c.glass }]}>
      {mode === 'free' ? (
        <View style={s.row}>
          {(Object.keys(weather) as Weather[]).map(w => (
            <Button
              key={w}
              id={'cape-sky-' + w}
              kind={route.weather === w ? 'mint' : 'normal'}
              selected={route.weather === w}
              small
              wide
              label={weather[w]}
              press={() => pilot.select('free', w)}
            />
          ))}
        </View>
      ) : (
        <View style={s.spread}>
          <Text style={[s.mono, { color: c.mint, fontSize: 13 }]} numberOfLines={1}>
            {weather[route.weather]} / {route.marks.length} 站 /{' '}
            {route.limit ? '限时 ' + clock(route.limit) : '不限时'}
          </Text>
          {!!selected && (
            <Text style={[s.mono, { color: c.sun, fontSize: 12 }]} numberOfLines={1}>
              {thin ? '' : '最佳 '}
              {selected.score}
            </Text>
          )}
        </View>
      )}
      <Text style={[s.hint, { color: c.white, fontSize: short ? 12 : 14, lineHeight: short ? 17 : 21 }]}>
        {route.description}
      </Text>
      {short && prior}
    </View>
  );
  const start = (
    <View style={s.row}>
      {resume && (
        <Button
          id="cape-continue"
          press={() => pilot.embark(true)}
          label="续航"
          icon="play-skip-forward"
          small
          disabled={changing}
        />
      )}
      <Button
        wide
        id="cape-launch"
        kind="accent"
        press={() => pilot.embark()}
        icon={resume && (!ready || thin) ? undefined : 'boat'}
        label={busy ? '出港中' : !ready ? '准备 ' + state.loading + '%' : resume ? '新航次' : '出发'}
        disabled={changing}
      />
    </View>
  );
  const options = (
    <View style={{ gap }}>
      {!compact && <Text style={a.kicker}>红瓦港 / 选择航线</Text>}
      <View style={portrait ? { flexDirection: 'row', flexWrap: 'wrap', gap } : { gap }}>
        {choices.map(([id, icon, hint], i) => {
          const name = id === 'free' ? '自由巡航' : pilot.chart.routes[id].title;
          const best = id === 'free' ? null : progress.records[id];
          const on = id === mode;
          const tone = on ? c.mint : c.white;
          return (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityLabel={name}
              testID={'cape-route-' + id}
              accessibilityState={{ selected: on }}
              onPress={() => pilot.select(id)}
              disabled={busy}
              style={({ pressed }) => [
                a.card,
                { minHeight: compact ? 44 : 60, paddingHorizontal: portrait || thin ? 8 : 13, gap: thin ? 6 : 10 },
                portrait && { width: (width - pad * 2 - gap - 1) / 2 },
                on && a.current,
                pressed && s.pressed,
              ]}
            >
              <Ionicons name={icon} color={on ? c.mint : c.silver} size={portrait || thin ? 20 : 23} />
              <View style={s.fill}>
                <Text style={[a.label, { color: tone, fontSize: portrait || thin ? 14 : 16 }]} numberOfLines={1}>
                  {name}
                </Text>
                {!compact && (
                  <Text numberOfLines={1} style={s.hint}>
                    {hint}
                  </Text>
                )}
              </View>
              {best && !portrait ? (
                <Medals count={best.stars} size={13} />
              ) : on ? (
                <Ionicons name="checkmark-circle" color={c.mint} size={18} />
              ) : !portrait ? (
                <Text style={[s.mono, { color: c.steel, fontSize: 12 }]}>{'0' + (i + 1)}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {!short && prior}
    </View>
  );
  return (
    <View testID="cape-harbor" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id="bayFilm" x1="0%" y1={portrait ? '100%' : '0%'} x2={portrait ? '0%' : '68%'} y2="0%">
            <Stop offset="0%" stopColor={c.deep} stopOpacity={0.94} />
            <Stop offset="39%" stopColor={c.deep} stopOpacity={0.75} />
            <Stop offset="100%" stopColor={c.deep} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#bayFilm)" />
      </Svg>
      {portrait ? (
        <View style={[s.fill, { padding: pad, justifyContent: 'space-between' }]}>
          <View style={s.spread}>
            {header}
            {tools}
          </View>
          {!!preview && <View style={s.fill}>{preview}</View>}
          <ScrollView
            style={{ maxHeight: Math.min(355, height - 74), flexGrow: 0 }}
            contentContainerStyle={{ gap }}
          >
            {detail}
            {options}
            {start}
          </ScrollView>
        </View>
      ) : (
        <View style={[s.fill, { flexDirection: 'row', padding: pad, gap: pad }]}>
          <View style={{ width: left - pad * 2, gap, justifyContent: 'center' }}>
            {header}
            <ScrollView
              style={{ flexGrow: 0, flexShrink: 1 }}
              contentContainerStyle={{ gap }}
              showsVerticalScrollIndicator={false}
            >
              {options}
            </ScrollView>
            {!squat && start}
          </View>
          <View style={[s.fill, { justifyContent: 'space-between', alignItems: 'flex-end' }]}>
            {tools}
            {!!preview && (
              <View style={[s.fill, s.center, { alignSelf: 'stretch', overflow: 'hidden' }]}>{preview}</View>
            )}
            <View style={{ width: '100%', maxWidth: 440, gap: 6 }}>
              {detail}
              {squat && start}
            </View>
          </View>
        </View>
      )}
    </View>
  );
}
const a = StyleSheet.create({
  name: {
    fontWeight: '900',
    color: c.white,
    letterSpacing: 1.4,
    textShadowColor: c.shadow,
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 2 },
  },
  kicker: { marginVertical: 3, color: c.mint, letterSpacing: 2, fontSize: 13, fontWeight: '800' },
  card: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    backgroundColor: c.glass,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.outline,
  },
  current: { backgroundColor: c.night, borderColor: c.mint },
  label: { fontSize: 16, fontWeight: '900' },
});
