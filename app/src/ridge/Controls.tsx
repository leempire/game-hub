import React, { useState, useEffect } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewProps,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path, Circle, Line } from 'react-native-svg';
import { BattlePad, PadContext } from '../StarfallTouch';
import { createBattlePads, changedContacts } from '../starfallInput';
import { ridgeColors as c } from '../theme';
import { angle, bearing, clamp, meters } from './world';
import { s, type Layout, type Glyph } from './ui';

const padStyle = { position: 'absolute', touchAction: 'none', userSelect: 'none' } as const;
const degrees = (v: number) => (v * 180) / Math.PI;
const heading = (v: number) => String(Math.round((degrees(v) + 360) % 360) % 360).padStart(3, '0') + '°';

function Tap({
  press,
  id,
  icon,
  label,
  style,
  size = 46,
  on = false,
  primary = false,
}: {
  press: () => void;
  id: string;
  icon: Glyph;
  label: string;
  style?: StyleProp<ViewStyle>;
  size?: number;
  on?: boolean;
  primary?: boolean;
}) {
  // 浏览器在 pointerup 后补发 click。打开面板的入口在 click 时再切换，
  // 避免同一次触摸又点中了面板右上角的新按钮。摇杆和跳跃仍接收独立的多指事件。
  if (Platform.OS === 'web' && ['map', 'album', 'journal', 'pause'].includes(id)) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        testID={'ridge-' + id}
        onPress={press}
        style={({ pressed }) => [
          a.tap,
          { width: size, height: size, borderRadius: size * 0.5, opacity: pressed ? 0.67 : 1 },
          style,
        ]}
      >
        <Ionicons name={icon} size={Math.round(size * 0.474)} color={c.frost} />
      </Pressable>
    );
  }
  return (
    <BattlePad
      press={press}
      testID={'ridge-' + id}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        a.tap,
        { width: size, height: size, borderRadius: size * 0.5 },
        on && a.on,
        primary && a.primary,
        style,
      ]}
    >
      <Ionicons name={icon} size={Math.round(size * 0.474)} color={primary || on ? c.ink : c.frost} />
    </BattlePad>
  );
}

function Compass({ game, state, width }: Layout) {
  const target = state.target != null ? game.v.data.places[state.target] : null;
  const yaw = state.lens.yaw;
  const theta = target ? angle(bearing(state.trip.x, state.trip.z, target) - yaw) : 0;
  const degreesWide = width < 545 ? 112 : 158,
    ratio = degreesWide / 126;
  const cardinal = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  return (
    <View pointerEvents="none" style={[a.compass, { top: width < 526 ? 66 : 13 }]}>
      <View style={[a.rose, { width: degreesWide + 22 }]}>
        {Array.from({ length: 24 }, (_, i) => {
          const offset = degrees(angle((i * Math.PI) / 12 - yaw)) * ratio;
          if (Math.abs(offset) > degreesWide * 0.5) return null;
          return (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: (degreesWide + 22) * 0.5 + offset - 14,
                top: 0,
                width: 28,
                alignItems: 'center',
              }}
            >
              <View style={{ width: i % 3 ? 1 : 2, height: i % 3 ? 5 : 8, backgroundColor: c.frost }} />
              {i % 3 === 0 && (
                <Text numberOfLines={1} style={[s.textShadow, a.dir, { color: i === 0 ? c.gold : c.white }]}>
                  {cardinal[i / 3]}
                </Text>
              )}
            </View>
          );
        })}
      </View>
      <View style={a.needle} />
      {target && (
        <View style={a.pin} testID="ridge-target">
          <View style={{ transform: [{ rotate: degrees(theta) + 'deg' }] }}>
            <Ionicons name="arrow-up" color={c.gold} size={15} />
          </View>
          <Text style={a.label} numberOfLines={1} maxFontSizeMultiplier={1.08}>
            {target.name}
          </Text>
          <Text
            style={[a.label, s.digits, { width: 53, textAlign: 'right', color: c.gold }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.04}
          >
            {Math.ceil(meters(state.trip, target))} m
          </Text>
        </View>
      )}
    </View>
  );
}

function Stick({ state, game, width, height }: Layout) {
  const r = clamp(Math.min(width * 0.153, height * 0.166), 49, 79);
  const [x, y] = state.stick;
  return (
    <BattlePad
      testID="ridge-stick"
      accessibilityRole="adjustable"
      accessibilityLabel="拖动摇杆行走"
      style={[a.stick, { width: r * 2, height: r * 2, borderRadius: r, opacity: state.photo ? 0.53 : 1 }]}
      drag={(pos) => game.move(pos ? (pos[0] - r) / (r * 0.694) : 0, pos ? (pos[1] - r) / (r * 0.694) : 0)}
    >
      <Svg pointerEvents="none" width={2 * r} height={2 * r} viewBox="-60 -60 120 120">
        <Circle cx={0} cy={0} r={58} fill={c.thin} stroke={c.rim} strokeWidth={1.4} />
        <Circle cx={0} cy={0} r={39} fill="none" stroke={c.rim} strokeWidth={1.1} strokeDasharray="3 5" />
        {[0, 90, 180, 270].map((a) => (
          <Path
            key={a}
            d="M-4 -46L0 -51L4 -46"
            fill="none"
            stroke={c.line}
            strokeWidth={2}
            strokeLinecap="round"
            transform={'rotate(' + a + ')'}
          />
        ))}
        <Circle cx={x * 37} cy={y * 37} r={20} fill={c.glass} stroke={c.line} strokeWidth={1.8} />
        <Circle cx={x * 37} cy={y * 37} r={13.5} fill={x || y ? c.gold : c.line} />
      </Svg>
    </BattlePad>
  );
}

function Finder(props: Layout) {
  const { state, game, width: w, height: h } = props;
  const { focus: f } = state;
  const compact = h < 356,
    land = w > h;
  const x = (1 + (f?.x ?? 0)) * w * 0.5,
    y = (1 - (f?.y ?? 0)) * h * 0.5;
  const label = f ? game.v.data.species[f.kind].name + '  ·  ' + Math.round(f.distance) + ' m' : '风景';
  return (
    <>
      <View pointerEvents="none" style={s.fill}>
        {state.options.guides && (
          <Svg height={h} width={w}>
            {[1 / 3, 2 / 3].map((r) => (
              <React.Fragment key={r}>
                <Line x1={w * r} x2={w * r} y1={0} y2={h} stroke={c.rim} strokeWidth={0.7} />
                <Line x1={0} x2={w} y1={h * r} y2={h * r} stroke={c.rim} strokeWidth={0.7} />
              </React.Fragment>
            ))}
          </Svg>
        )}
        <Svg
          style={{ position: 'absolute', left: x - 34, top: y - 27 }}
          width={68}
          height={54}
          viewBox="0 0 68 54"
        >
          <Path
            d="M1 15V1H15M53 1H67V15M1 39V53H15M53 53H67V39"
            stroke={f ? c.gold : c.white}
            strokeWidth={2.2}
            fill="none"
          />
          <Circle cx={34} cy={27} r={2.6} fill={f ? c.gold : c.line} />
        </Svg>
        <View style={[a.focus, { left: w / 2 - 69 }]}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: f ? c.gold : c.pale }} />
          <Text testID="ridge-focus" style={[a.label, s.digits]} numberOfLines={1}>
            {label}
          </Text>
        </View>
      </View>
      <Tap
        style={{ position: 'absolute', top: 10, left: 11 }}
        id="lower"
        label="收起相机"
        icon="chevron-back"
        press={() => game.camera()}
      />
      <Tap
        style={{ position: 'absolute', top: 10, right: 11 }}
        id="album"
        label="查看照片"
        icon="images-outline"
        press={() => game.open('journal')}
      />
      <View style={[a.zooms, { bottom: land ? 10 : 151 }]}>
        {game.v.rules.lens.map((n) => (
          <BattlePad
            key={n}
            testID={'ridge-zoom-' + n}
            press={() => game.zoom(n)}
            style={[a.zoom, n === state.lens.zoom && a.on]}
            accessibilityLabel={n + ' 倍'}
            accessibilityRole="button"
          >
            <Text
              style={[a.label, s.digits, { color: n === state.lens.zoom ? c.ink : c.white }]}
              numberOfLines={1}
            >
              {n}×
            </Text>
          </BattlePad>
        ))}
      </View>
      <BattlePad
        testID="ridge-shutter"
        accessibilityLabel="按下快门"
        accessibilityRole="button"
        disabled={state.busy}
        press={() => game.shutter()}
        style={[
          a.shutter,
          { top: land ? h * 0.5 - 34 : undefined, bottom: land ? undefined : 36, right: compact ? 10 : 20 },
        ]}
      >
        <View style={[a.button, { backgroundColor: state.busy ? c.faint : c.white }]} />
      </BattlePad>
      {state.flash && <View pointerEvents="none" style={[s.fill, { backgroundColor: c.line }]} />}
    </>
  );
}

function Hike(props: Layout) {
  const { state, game, width, height } = props;
  const { trip: p } = state;
  const size = clamp(height * 0.171, 59, 78),
    small = height < 364 || width < 400;
  const location = game.v.data.places[state.nearest];
  const swim = p.y <= -game.v.rules.depth + 0.01;
  return (
    <>
      <View style={a.badge} pointerEvents="none">
        <Ionicons name="trail-sign-outline" color={c.gold} size={20} />
        <View style={{ width: 98 }}>
          <Text style={a.place} numberOfLines={1} maxFontSizeMultiplier={1.07}>
            {location.name}
          </Text>
          <Text
            style={[a.meta, s.digits]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.06}
            testID="ridge-altitude"
          >
            {swim ? '游泳' : Math.max(0, Math.round(p.y)) + ' m'} · {heading(state.lens.yaw)}
          </Text>
        </View>
      </View>
      <Compass {...props} />
      <View style={[s.row, { position: 'absolute', right: 10, top: 10, gap: 6 }]}>
        <Tap id="map" label="山谷地图" icon="map-outline" press={() => game.open('map')} />
        <Tap id="journal" label="野外手记" icon="book-outline" press={() => game.open('journal')} />
        <Tap id="pause" label="暂停" icon="pause" press={() => game.open('pause')} />
      </View>
      <View
        style={[
          a.actions,
          { width: size + 69, height: size + 66, right: small ? 12 : 26, bottom: small ? 10 : 22 },
        ]}
      >
        <Tap
          id="camera"
          size={size}
          primary
          label="举起相机"
          icon="camera"
          press={() => game.camera()}
          style={{ position: 'absolute', bottom: 4, right: 4 }}
        />
        <Tap
          id="run"
          size={small ? 46 : 52}
          label={state.running ? '切换步行' : '切换奔跑'}
          icon="walk"
          on={state.running}
          press={() => game.run()}
          style={{ position: 'absolute', bottom: 0, left: 0 }}
        />
        {!swim && (
          <Tap
            id="jump"
            size={small ? 46 : 52}
            label="跳跃"
            icon="arrow-up"
            press={() => game.hop()}
            style={{ position: 'absolute', top: 0, right: 1 }}
          />
        )}
      </View>
    </>
  );
}

export function Controls(props: Layout) {
  const { game, state, width, height } = props;
  const [layer] = useState(createBattlePads);
  useEffect(() => () => layer.clear(), [layer]);
  function native(kind: 'start' | 'move' | 'end' | 'cancel', e: GestureResponderEvent) {
    for (const { id, x, y } of changedContacts(e.nativeEvent)) {
      if (kind === 'start') {
        const pad = layer.hit(x, y);
        if (pad) layer.begin(id, pad, x, y);
      } else if (kind === 'move') layer.move(id, x, y);
      else layer.end(id, kind === 'cancel', x, y);
    }
  }
  const events: ViewProps =
    Platform.OS === 'web'
      ? {}
      : {
          onTouchStart: (e) => native('start', e),
          onTouchMove: (e) => native('move', e),
          onTouchEnd: (e) => native('end', e),
          onTouchCancel: (e) => native('cancel', e),
          onLayout: () => {
            layer.clear();
            layer.measure();
          },
        };
  const tip =
    state.notice ||
    (state.options.guides && state.trip.shots === 0 && state.trip.tick < 330
      ? state.photo
        ? '对准马鹿，按下快门'
        : Platform.OS === 'web' && width > 869
          ? 'WASD 移动   ·   拖动环视   ·   C 拍照'
          : '左手移动，拖动画面环视'
      : '');
  const bottom = !state.photo ? 14 : 67;
  return (
    <PadContext.Provider value={layer}>
      <View style={[s.fill, Platform.OS === 'web' && padStyle]} testID="ridge-play" {...events}>
        <BattlePad
          priority={0}
          drag={(pos) => game.look(pos, width, height)}
          testID="ridge-look"
          style={s.fill}
        />
        {state.photo ? <Finder {...props} /> : <Hike {...props} />}
        <Stick {...props} />
        {!!tip && (
          <View
            pointerEvents="none"
            style={[
              a.hint,
              {
                bottom: width < 580 ? (width < height ? (state.photo ? 221 : 157) : 61) : bottom,
                maxWidth: Math.min(396, width - 46),
              },
            ]}
          >
            <Text
              style={[a.label, s.digits]}
              testID="ridge-hint"
              numberOfLines={1}
              maxFontSizeMultiplier={1.12}
            >
              {tip}
            </Text>
          </View>
        )}
      </View>
    </PadContext.Provider>
  );
}

const a = StyleSheet.create({
  tap: {
    width: 46,
    height: 46,
    backgroundColor: c.glass,
    borderWidth: 1,
    borderColor: c.rim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: c.gold, borderColor: c.frost, borderWidth: 2.5 },
  on: { backgroundColor: c.gold, borderColor: c.gold },
  badge: {
    position: 'absolute',
    left: 10,
    top: 10,
    backgroundColor: c.glass,
    paddingLeft: 12,
    paddingRight: 6,
    borderWidth: 1,
    borderColor: c.rim,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  place: { fontSize: 14, fontWeight: '700', lineHeight: 18, color: c.white },
  meta: { fontSize: 11, fontWeight: '600', lineHeight: 16, color: c.pale },
  compass: { position: 'absolute', alignSelf: 'center', alignItems: 'center' },
  rose: { height: 31, backgroundColor: c.thin, borderRadius: 10, overflow: 'hidden' },
  dir: { fontSize: 11, lineHeight: 19, fontWeight: '700', color: c.white },
  needle: {
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderLeftColor: c.clear,
    borderRightColor: c.clear,
    borderBottomWidth: 7,
    borderBottomColor: c.gold,
  },
  pin: {
    height: 33,
    backgroundColor: c.glass,
    borderRadius: 17,
    alignItems: 'center',
    flexDirection: 'row',
    paddingHorizontal: 11,
    gap: 5,
    marginTop: 4,
  },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: c.frost },
  stick: { position: 'absolute', left: 18, bottom: 17 },
  actions: { position: 'absolute' },
  hint: {
    position: 'absolute',
    alignSelf: 'center',
    borderRadius: 18,
    paddingHorizontal: 16,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.shade,
  },
  focus: {
    position: 'absolute',
    height: 34,
    top: 14,
    width: 138,
    borderRadius: 19,
    backgroundColor: c.glass,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  shutter: {
    position: 'absolute',
    borderWidth: 3,
    borderColor: c.white,
    width: 69,
    height: 69,
    borderRadius: 35,
    backgroundColor: c.thin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: { width: 55, height: 55, borderRadius: 28 },
  zooms: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.glass,
    borderRadius: 26,
    padding: 2,
  },
  zoom: { width: 46, height: 44, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
});
