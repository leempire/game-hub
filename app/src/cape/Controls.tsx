import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View, type ViewProps, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Path, G, Line, Rect } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { BattlePad, PadContext } from '../StarfallTouch';
import { changedContacts, createBattlePads } from '../starfallInput';
import { capeColors as c } from '../theme';
import { angleDelta, bearing, clamp, distance } from './helm';
import { s, clock, type Props } from './ui';
import { NauticalMap } from './NauticalMap';

const cams = { deck: '驾驶舱', chase: '船尾', overhead: '俯视' };
const degrees = (radians: number) => (radians * 180) / Math.PI;
function compass(radians: number) {
  return String(Math.round((degrees(radians) + 360) % 360) % 360).padStart(3, '0') + '°';
}
const pad = { position: 'absolute', touchAction: 'none', userSelect: 'none' } as const;

function Rudder({ pilot, state, width, height }: Props) {
  const radius = clamp(Math.round(Math.min(width * 0.176, height * 0.165)), 47, 78);
  const size = radius * 2;
  return (
    <View style={[a.group, { left: 8, bottom: 8, gap: 3 }]}>
      <View style={a.jets}>
        {[-1, 1].map(side => (
          <BattlePad
            key={side}
            drag={point => pilot.jet(point ? side * 100 : 0)}
            accessibilityLabel={side === 1 ? '向右侧推' : '向左侧推'}
            accessibilityRole="button"
            testID={side === 1 ? 'cape-right' : 'cape-left'}
            style={[a.jet, { width: radius }, state.jet * side > 0 && a.pushed]}
          >
            <Ionicons name={side === 1 ? 'arrow-forward' : 'arrow-back'} color={c.white} size={17} />
            <Text style={a.jetText}>推</Text>
          </BattlePad>
        ))}
      </View>
      <BattlePad
        style={[a.control, { width: size, height: size, borderRadius: radius }]}
        testID="cape-steer"
        accessibilityRole="adjustable"
        accessibilityLabel="左右拖动转舵"
        accessibilityValue={{ min: -100, max: 100, now: state.steer }}
        drag={p => pilot.wheel(p ? ((p[0] - radius) * 137) / radius : 0)}
      >
        <Svg pointerEvents="none" width={size} height={size} viewBox="-60 -60 120 120">
          <Circle cx={0} cy={0} r={58} stroke={c.outline} strokeWidth={1.6} fill={c.glass} />
          <G transform={'rotate(' + state.steer * 1.47 + ')'}>
            <Circle cx={0} cy={0} r={43} stroke={c.silver} strokeWidth={7} fill="none" />
            {[-77, 77, 180].map(angle => (
              <Path key={angle} d="M-7 -11L-4 -42H4L7 -11Z" transform={'rotate(' + angle + ')'} fill={c.steel} />
            ))}
            <Path d="M-7 -42A43 43 0 0 1 7 -42" stroke={c.sun} strokeWidth={9} />
            <Circle cx={0} cy={0} r={19} fill={c.night} stroke={c.mint} strokeWidth={2.5} />
            <Path d="M0 -12 L10 9L0 5L-10 9Z" fill={c.mint} />
          </G>
          <Path d="M-50 -4L-55 0L-50 4 M50 -4L55 0L50 4" stroke={c.white} strokeWidth={2} fill="none" />
        </Svg>
      </BattlePad>
    </View>
  );
}

function Throttle({ state, pilot, height, width }: Props) {
  // 让浏览器的触摸目标扩展也够不到相邻的停船按钮。
  const bar = clamp(Math.round(Math.min(height * 0.508, width * 0.51, height - 130)), 110, 224);
  const value = state.throttle;
  const lever = 16 + (bar - 32) * (value > 0 ? 0.68 * (1 - value / 100) : 0.68 - (0.32 * value) / 100);
  return (
    <View style={[a.group, { right: 9, bottom: 10, gap: 13 }]}>
      <BattlePad
        testID="cape-throttle"
        drag={p => {
          if (!p) return;
          const f = clamp((p[1] - 16) / (bar - 32), 0, 1);
          pilot.gear(Math.abs(f - 0.68) < 0.049 ? 0 : f < 0.68 ? (1 - f / 0.68) * 100 : ((0.68 - f) / 0.32) * 100);
        }}
        style={[a.control, a.throttle, { height: bar }]}
        accessibilityRole="adjustable"
        accessibilityLabel="上下拖动油门"
        accessibilityValue={{ min: -100, max: 100, now: value }}
      >
        <Svg pointerEvents="none" width={64} height={bar}>
          <Line x1={37} x2={37} y1={17} y2={bar - 17} stroke={c.deep} strokeWidth={12} strokeLinecap="round" />
          <Line x1={37} x2={37} y1={17} y2={bar - 17} stroke={c.steel} strokeWidth={2} />
          {Array.from({ length: 11 }, (_, i) => (
            <Line
              key={i}
              x1={51}
              x2={i % 2 ? 55 : 59}
              y1={16 + ((bar - 32) * i) / 10}
              y2={16 + ((bar - 32) * i) / 10}
              stroke={c.silver}
              strokeWidth={1}
            />
          ))}
          <Line
            x1={37}
            x2={37}
            y1={16 + (bar - 32) * 0.68}
            y2={lever}
            stroke={value < 0 ? c.coral : c.mint}
            strokeWidth={5}
          />
          <Rect
            x={20}
            y={lever - 10}
            width={35}
            height={20}
            rx={5}
            fill={value < 0 ? c.coral : c.sun}
            stroke={c.ink}
          />
          {[-3, 0, 3].map(i => (
            <Line key={i} x1={26} x2={49} y1={lever + i} y2={lever + i} stroke={c.slate} opacity={0.75} />
          ))}
        </Svg>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Text style={[a.gear, { top: 7 }]}>进</Text>
          <Text style={[a.gear, { top: 8 + (bar - 32) * 0.68 }]}>空</Text>
          <Text style={[a.gear, { bottom: 6, color: c.coral }]}>倒</Text>
        </View>
      </BattlePad>
      <BattlePad
        testID="cape-brake"
        accessibilityLabel="按住反推停船"
        accessibilityRole="button"
        drag={p => pilot.brake(!!p)}
        style={[a.brake, (state.brake || state.assisting) && a.pushed]}
      >
        <Text style={[a.stop, { color: state.brake || state.assisting ? c.white : c.sun }]}>停船</Text>
      </BattlePad>
    </View>
  );
}

function headingHint(angle: number) {
  return Math.abs(angle) < 6 ? '正前方' : (angle > 0 ? '右转 ' : '左转 ') + Math.round(Math.abs(angle)) + '°';
}
function objective({ pilot, state, width, height }: Props) {
  const { hull: h, mark: m, route, hold } = state;
  if (!m) return null;
  const range = distance(h, m),
    relative = degrees(angleDelta(bearing(h, m) - h.heading));
  const t = state.aim;
  const visible = t && t.w > 0 && Math.abs(t.x) < 0.82 && Math.abs(t.y) < 0.76;
  const space = width < 445 && height >= 339;
  const tiny = !space && width < 445;
  const short = height < 366;
  const top = space ? 112 : 55;
  const y = visible ? clamp(((1 - t.y) * height) / 2 - 34, top, height * 0.66) : top + 26;
  const x = visible ? clamp((1 + t.x) * width * 0.5, 53, width - 53) : width * 0.5;
  const far = range > m.radius;
  const fast = m.hold && range < 49 && Math.hypot(h.speed, h.drift) > m.speed;
  const text = hold
    ? '保持 ' + Math.max(0, (m.hold - hold) / pilot.chart.boat.hz).toFixed(1) + ' 秒'
    : fast
      ? '减速至 ' + (m.speed * 1.94384).toFixed(1) + ' 节'
      : far
        ? headingHint(relative)
        : m.hold
          ? '保持低速'
          : '保持航向';
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View
        style={[
          a.objective,
          {
            top: space ? 60 : 8,
            width: space ? Math.min(275, width - 24) : Math.min(width - 274, 296),
            paddingHorizontal: tiny ? 5 : 11,
          },
        ]}
      >
        <View style={s.spread}>
          {!tiny && (
            <Text numberOfLines={1} style={[s.mono, { color: c.mint, fontSize: 13 }]}>
              {state.leg + 1}/{route.marks.length}
            </Text>
          )}
          <Text style={[s.text, { flex: 1, fontSize: short ? 13 : 14 }]} numberOfLines={1}>
            {m.label}
          </Text>
          <Text style={[s.mono, a.range]} numberOfLines={1} maxFontSizeMultiplier={1.08} testID="cape-distance">
            {Math.ceil(range)} m
          </Text>
        </View>
        <View style={s.spread}>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.12}
            style={[a.meta, { flex: 1, color: fast ? c.sun : c.silver }]}
          >
            {text}
          </Text>
          <Text numberOfLines={1} style={[a.meta, { color: route.limit ? c.sun : c.white }]}>
            {route.limit ? clock(Math.ceil(route.limit - state.time)) : clock(state.time)}
          </Text>
        </View>
        <View style={a.progress}>
          <View
            style={{
              width: ((100 * (state.leg + (m.hold ? hold / m.hold : 0))) / route.marks.length +
                '%') as `${number}%`,
              height: 3,
              backgroundColor: c.mint,
            }}
          />
        </View>
      </View>
      {far && (
        <View style={[a.marker, { left: x - 15, top: y }]}>
          <Ionicons
            name={visible ? 'chevron-down' : 'navigate'}
            color={c.sun}
            size={20}
            style={visible ? undefined : { transform: [{ rotate: relative - 45 + 'deg' }] }}
          />
        </View>
      )}
    </View>
  );
}

export function Controls(props: Props) {
  const { pilot, state, width, height } = props;
  const [layer] = useState(createBattlePads);
  useEffect(
    () => () => {
      layer.clear();
    },
    [layer],
  );
  function native(kind: 'start' | 'move' | 'end' | 'cancel', e: GestureResponderEvent) {
    for (const { x, y, id } of changedContacts(e.nativeEvent)) {
      if (kind === 'start') {
        const control = layer.hit(x, y);
        if (control) layer.begin(id, control, x, y);
      } else if (kind === 'move') layer.move(id, x, y);
      else layer.end(id, kind === 'cancel', x, y);
    }
  }
  const hooks: ViewProps =
    Platform.OS === 'web'
      ? {}
      : {
          onTouchStart: e => native('start', e),
          onTouchMove: e => native('move', e),
          onTouchEnd: e => native('end', e),
          onTouchCancel: e => native('cancel', e),
          onLayout: () => {
            layer.clear();
            layer.measure();
          },
        };
  const { hull: h, throttle, mark } = state;
  const speed = Math.abs(h.speed) * 1.94384;
  const small = height < 360;
  const side = small ? 74 : width < 450 ? 83 : clamp(height * 0.176, 94, 130);
  const details =
    state.notice ||
    (state.assisting
      ? '已辅助收油 · 等待停稳'
      : state.brake
        ? '反推减速中'
        : state.time < 8 && speed < 1
          ? '右侧推油门 · 左侧转舵'
          : state.jet && Math.abs(h.speed) > pilot.chart.boat.jetLimit
            ? '低于 ' + (pilot.chart.boat.jetLimit * 1.94384).toFixed(1) + ' 节可侧推'
            : mark?.hold && distance(h, mark) < 63
              ? state.options.assist
                ? '接近目标将辅助减速'
                : '长按停船 · 低速进入黄圈'
              : '');
  const gear = throttle < 0 ? '倒车' : throttle === 0 ? '空挡' : '前进';
  return (
    <PadContext.Provider value={layer}>
      <View style={[StyleSheet.absoluteFill, Platform.OS === 'web' && pad]} {...hooks} testID="cape-drive">
        <BattlePad
          style={StyleSheet.absoluteFill}
          priority={0}
          drag={p => pilot.look(p, width, height)}
          testID="cape-look"
        />
        <View style={a.status} pointerEvents="none">
          <View style={a.gauge}>
            <Text style={a.speed} maxFontSizeMultiplier={1} numberOfLines={1} testID="cape-speed">
              {h.speed < -0.05 ? '−' : ''}
              {speed.toFixed(1)}
            </Text>
            <Text style={a.unit}>节</Text>
            <Text style={[s.mono, a.direction]} numberOfLines={1} maxFontSizeMultiplier={1} testID="cape-heading">
              {compass(h.heading)}
            </Text>
          </View>
          <Text style={a.meta} numberOfLines={1} maxFontSizeMultiplier={1} testID="cape-power">
            {gear} {Math.abs(throttle)}% ·{' '}
            {state.mode === 'free' ? '自由' : (state.hits > 99 ? '99+' : state.hits) + ' 碰撞'}
          </Text>
        </View>
        {objective(props)}
        <View style={a.tools}>
          <BattlePad
            style={[a.tool, { minWidth: 63 }]}
            accessibilityRole="button"
            accessibilityLabel="切换视角"
            testID="cape-camera"
            press={() => pilot.camera()}
          >
            <Ionicons name="camera-reverse-outline" color={c.white} size={19} />
            <Text style={a.meta}>{cams[state.camera]}</Text>
          </BattlePad>
          <BattlePad
            style={[a.tool, { width: 46 }]}
            accessibilityRole="button"
            accessibilityLabel="暂停"
            testID="cape-pause"
            press={() => pilot.pause()}
          >
            <Ionicons name="pause" color={c.white} size={22} />
          </BattlePad>
        </View>
        {Math.abs(state.hull.x) > 309 || Math.abs(state.hull.z) > 309 ? (
          <View pointerEvents="none" style={[a.info, { bottom: 69 }]}>
            <Text style={a.note}>接近海图边界</Text>
          </View>
        ) : null}
        <BattlePad
          accessibilityLabel="查看海图"
          accessibilityRole="button"
          press={() => pilot.pause('map')}
          testID="cape-map"
          style={[a.map, { top: width < 445 && height >= 339 ? 120 : 64 }]}
        >
          {height >= 300 && !(width < 445 && height < 381) ? (
            <NauticalMap chart={pilot.chart} route={state.route} hull={h} leg={state.leg} size={side} small />
          ) : (
            <View style={[a.tool, { width: 45 }]}>
              <Ionicons name="map-outline" color={c.white} size={21} />
            </View>
          )}
        </BattlePad>
        <Rudder {...props} />
        <Throttle {...props} />
        {!!details && (
          <View
            pointerEvents="none"
            style={[
              a.info,
              { maxWidth: width < 450 ? width - 194 : width - 292, marginLeft: width < 450 ? 24 : 0 },
            ]}
          >
            <Text style={a.note} numberOfLines={2} testID="cape-notice">
              {details}
            </Text>
          </View>
        )}
      </View>
    </PadContext.Provider>
  );
}
const a = StyleSheet.create({
  group: { position: 'absolute', alignItems: 'center' },
  control: { overflow: 'hidden' },
  jets: { flexDirection: 'row', gap: 3 },
  jet: {
    height: 44,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.glass,
    borderColor: c.outline,
    borderWidth: 1,
  },
  jetText: { fontWeight: '800', fontSize: 12, color: c.white },
  brake: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
    width: 67,
    borderWidth: 1,
    borderColor: c.sun,
    borderRadius: 14,
    backgroundColor: c.glassDeep,
  },
  pushed: { backgroundColor: c.teal, borderColor: c.mint },
  stop: { fontSize: 14, fontWeight: '900' },
  throttle: { backgroundColor: c.glass, borderRadius: 20, borderColor: c.outline, borderWidth: 1 },
  gear: { position: 'absolute', left: 6, fontSize: 12, fontWeight: '800', color: c.white, lineHeight: 16 },
  gauge: { flexDirection: 'row', alignItems: 'baseline', gap: 3, height: 25 },
  direction: { fontSize: 13, color: c.mint, width: 36, textAlign: 'right' },
  status: {
    position: 'absolute',
    left: 8,
    top: 8,
    backgroundColor: c.glass,
    borderWidth: 1,
    borderColor: c.outline,
    width: 123,
    height: 50,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 15,
  },
  speed: {
    color: c.white,
    fontSize: 20,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    textAlign: 'right',
    width: 48,
  },
  unit: { fontWeight: '600', color: c.silver, fontSize: 11 },
  objective: {
    position: 'absolute',
    alignSelf: 'center',
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.outline,
    backgroundColor: c.glass,
    paddingHorizontal: 11,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  range: { fontSize: 14, width: 54, color: c.sun, textAlign: 'right' },
  progress: { position: 'absolute', bottom: 0, height: 3, left: 0, right: 0, backgroundColor: c.slate },
  marker: {
    position: 'absolute',
    borderRadius: 15,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.glass,
    borderWidth: 1.65,
    borderColor: c.sun,
  },
  tools: { position: 'absolute', top: 8, right: 8, flexDirection: 'row', gap: 5 },
  tool: {
    borderRadius: 14,
    height: 47,
    backgroundColor: c.glass,
    borderWidth: 1,
    borderColor: c.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: { fontSize: 11, lineHeight: 15, fontWeight: '700', fontVariant: ['tabular-nums'], color: c.white },
  map: { position: 'absolute', left: 10 },
  info: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    borderRadius: 11,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: c.glass,
  },
  note: { fontSize: 12, lineHeight: 16, color: c.white, fontWeight: '700', textAlign: 'center' },
});
