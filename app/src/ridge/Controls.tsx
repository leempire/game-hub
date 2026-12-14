import React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path, Circle, Line } from 'react-native-svg';
import { project } from '../cape/space';
import { camera } from './view';
import { byName } from './party';
import { Gestures } from './Crew';
import { BattlePad } from '../StarfallTouch';
import { WorldPads } from '../WorldPads';
import { ridgeColors as c } from '../theme';
import { angle, bearing, clamp, meters } from './world';
import { Key, s, type Layout, type Glyph } from './ui';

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
  const point = state.team?.marker;
  const target =
    point && point.uid !== state.team?.you
      ? { ...point, name: '集合点' }
      : state.target != null
        ? game.v.data.places[state.target]
        : null;
  const yaw = state.lens.yaw;
  const theta = target ? angle(bearing(state.trip.x, state.trip.z, target) - yaw) : 0;
  const degreesWide = width < 360 && state.team ? 84 : width < 545 ? 112 : 158,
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
                <Text
                  numberOfLines={1}
                  style={[s.textShadow, a.dir, { color: i === 0 ? c.gold : c.white }]}
                >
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

// 名牌只叠在徒步界面。取景和照片不带名字，相隔较远时改用地图追踪。
function NameTags({ game, state, width, height }: Layout) {
  const team = state.team!;
  const { trip, speed, lens } = state;
  const { main } = camera(
    game.v,
    { trip, lens, photo: false, speed, heading: trip.yaw, clock: 0 },
    width / height,
  );
  const labels: { x: number; y: number }[] = [];
  const wide = width >= 560;
  const w = wide ? 90 : 68;
  return (
    <View pointerEvents="none" style={s.fill}>
      {team.players.map((p) => {
        if (p.id === team.you || !p.online || meters(p, trip) > 46) return null;
        const pos = project(main.vp, [p.x, p.y + 2.14, p.z]);
        if (pos.w < 0.25) return null;
        const x = (1 + pos.x) * width * 0.5,
          y = (1 - pos.y) * height * 0.5;
        if (x < w * 0.5 || x > width - w * 0.5 || y < 88 || y > height - 55 || (x < 145 && y < 143))
          return null;
        if (labels.some((q) => Math.abs(q.x - x) < w && Math.abs(q.y - y) < 24)) return null;
        labels.push({ x, y });
        return (
          <View key={p.id} style={[a.name, { left: x - w / 2, top: y - 22, width: w }]}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.jackets[p.seat] }} />
            <Text
              style={[a.label, { fontSize: 11, flexShrink: 1 }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.1}
            >
              {byName(team, p.id)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function Countdown({ game, state, width, height }: Layout) {
  const team = state.team!;
  const cue = team.cue!;
  const mine = cue.uid === team.you;
  const seconds = Math.max(1, Math.ceil((cue.at - team.frame) / game.v.rules.rate));
  return (
    <View
      style={[
        a.cue,
        { top: height < 335 ? 62 : state.group && width < height ? 180 : width < 526 ? 105 : 78 },
      ]}
      pointerEvents="box-none"
    >
      <View style={a.pill} pointerEvents="none" testID="ridge-countdown">
        <Ionicons name="camera" size={18} color={c.gold} />
        <Text style={[a.label, s.digits, { flexShrink: 1 }]} numberOfLines={1}>
          {mine ? '合影' : byName(team, cue.uid) + ' 邀你合影'} · {seconds} 秒
        </Text>
      </View>
      {mine && (
        <Key
          testID="ridge-cancel"
          style={{ minHeight: 44, borderRadius: 23, paddingHorizontal: 12 }}
          small
          label="取消"
          press={() => game.act({ op: 'cancel' })}
        />
      )}
    </View>
  );
}

function Finder(props: Layout) {
  const { state, game, width: w, height: h } = props;
  const { focus: f } = state;
  const compact = h < 356,
    land = w > h;
  const topRow = w >= 482 && land;
  const x = (1 + (f?.x ?? 0)) * w * 0.5,
    y = (1 - (f?.y ?? 0)) * h * 0.5;
  const label = state.group
    ? state.cramped
      ? '身后空间不足'
      : state.timer
        ? '合影 · ' + state.team!.timer / game.v.rules.rate + ' 秒'
        : '合影 · 即拍'
    : f
      ? game.v.data.species[f.kind].name + '  ·  ' + Math.round(f.distance) + ' m'
      : '风景';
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
        {!state.group && (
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
        )}
        {!(topRow && state.group && !state.cramped) && (
          <View style={[a.focus, { left: w / 2 - 69, top: state.group && topRow ? 67 : 14 }]}>
            <View
              style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: f ? c.gold : c.pale }}
            />
            <Text testID="ridge-focus" style={[a.label, s.digits]} numberOfLines={1}>
              {label}
            </Text>
          </View>
        )}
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
      {state.team && (
        <Tap
          style={{ position: 'absolute', left: topRow ? 64 : 11, top: topRow ? 10 : 65 }}
          id="group"
          label={state.group ? '普通拍摄' : '切换合影'}
          icon={state.group ? 'person-outline' : 'people'}
          on={state.group}
          press={() => game.changeMode()}
        />
      )}
      {state.team && state.group ? (
        <>
          <View
            style={[
              a.gestures,
              topRow ? { top: 8 } : !land && h > 450 ? { top: 119 } : { bottom: land ? 10 : 151 },
            ]}
          >
            <Gestures team={state.team} game={game} narrow />
          </View>
          <Tap
            style={{ position: 'absolute', right: topRow ? 64 : 11, top: topRow ? 10 : 65 }}
            id="timer"
            label={state.timer ? '切换立即拍摄' : '切换倒计时'}
            icon={state.timer ? 'timer-outline' : 'flash-outline'}
            on={state.timer}
            press={() => game.changeTimer()}
          />
        </>
      ) : (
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
      )}
      <BattlePad
        testID="ridge-shutter"
        accessibilityLabel="按下快门"
        accessibilityRole="button"
        disabled={state.busy || state.cramped}
        press={() => game.shutter()}
        style={[
          a.shutter,
          {
            top: land ? h * 0.5 - 34 : undefined,
            bottom: land ? undefined : 36,
            right: compact ? 10 : 20,
          },
        ]}
      >
        <View
          style={[
            a.button,
            s.center,
            { backgroundColor: state.busy || state.cramped ? c.faint : c.white },
          ]}
        >
          {state.group && !state.busy && (
            <Text style={[s.strong, s.digits, { color: c.ink }]} numberOfLines={1}>
              {state.timer ? state.team!.timer / game.v.rules.rate + ' s' : '拍'}
            </Text>
          )}
        </View>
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
      {state.team && (
        <>
          <NameTags {...props} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="旅伴"
            testID="ridge-crew"
            style={[a.pill, { position: 'absolute', left: 10, top: 65, minHeight: 44 }]}
            onPress={() => game.open('crew')}
          >
            <Ionicons name="people" color={c.gold} size={18} />
            <Text style={[a.label, s.digits]} numberOfLines={1}>
              旅伴 {state.team.players.filter((m) => m.online).length}
            </Text>
          </Pressable>
        </>
      )}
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
  const { state, width, height } = props;
  const tip =
    state.notice ||
    (state.team &&
    state.options.guides &&
    state.photo &&
    !state.team.cue &&
    !state.group &&
    state.trip.shots === 0
      ? '点左侧双人图标合影'
      : '') ||
    (state.options.guides && !state.group && state.trip.shots === 0 && state.trip.tick < 330
      ? state.photo
        ? props.game.v.data.area && props.game.v.data.area !== 'songhu'
          ? '调整构图，按下快门'
          : '对准马鹿，按下快门'
        : Platform.OS === 'web' && width > 869
          ? 'WASD 移动   ·   拖动环视   ·   C 拍照'
          : '左手移动，拖动画面环视'
      : '');
  const bottom = !state.photo ? 14 : 67;
  return (
    <WorldPads {...props} prefix="ridge">
      {state.photo ? <Finder {...props} /> : <Hike {...props} />}
      {state.team?.cue && <Countdown {...props} />}
      {!!tip && !state.team?.cue && (
        <View
          pointerEvents="none"
          style={[
            a.hint,
            {
              ...(state.group
                ? { top: 62 }
                : { bottom: width < 580 ? (width < height ? (state.photo ? 221 : 157) : 61) : bottom }),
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
    </WorldPads>
  );
}

const a = StyleSheet.create({
  gestures: {
    position: 'absolute',
    alignSelf: 'center',
    borderRadius: 26,
    padding: 2,
    backgroundColor: c.glass,
  },
  pill: {
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: c.rim,
    paddingHorizontal: 12,
    gap: 7,
    backgroundColor: c.glass,
  },
  cue: {
    position: 'absolute',
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    alignSelf: 'center',
    maxWidth: '72%',
  },
  name: {
    position: 'absolute',
    paddingHorizontal: 6,
    gap: 4,
    height: 22,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    backgroundColor: c.glass,
  },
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
