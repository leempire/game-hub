import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, StyleSheet, type ViewProps, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Path, G } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { wingColors as p } from '../theme';
import { PadContext, BattlePad, usePadTouchSurface } from '../StarfallTouch';
import { createBattlePads, changedContacts } from '../starfallInput';
import { bearing, position, wrap, clamp, turnHint } from './flight';
import { Line, u, fmt, id, type Props, type Icon } from './ui';

const viewNames = { trail: '跟随', wide: '远景', nose: '机头' };
const deg = (r: number) => Math.round((r * 180) / Math.PI);

function FlightPad({ g, s, w, h }: Props) {
  const size = Math.round(clamp(Math.min(h * 0.34, w * 0.242), 92, 154));
  const radius = size / 2;
  const len = Math.max(1, Math.hypot(s.steer, s.pitch));
  const x = (s.steer / len) * 32,
    y = (-s.pitch / len) * 32;
  const band = Math.round(clamp(size * 0.69, 72, 108));
  const base = clamp(h * 0.043, 9, 31);
  const pad = clamp(w * 0.027, 9, 65);
  const wind = s.run.plane.wind;
  const low = wind < 9;
  return (
    <>
      <BattlePad
        testID={id('steer')}
        accessibilityRole="adjustable"
        accessibilityLabel="左右转弯，上下俯仰"
        style={[a.control, { width: size, height: size, left: pad, bottom: base, borderRadius: radius }]}
        drag={(pt) => {
          const adjust = (num: number) => Math.sign(num) * clamp((Math.abs(num) - 0.075) / 0.67, 0, 1);
          g.moveStick(
            pt ? adjust((pt[0] - radius) / radius) : 0,
            pt ? adjust((radius - pt[1]) / radius) : 0,
          );
        }}
      >
        <Svg pointerEvents="none" width={size} height={size} viewBox="-60 -60 120 120">
          <Circle cx={0} cy={0} r={58} fill={p.soft} stroke={p.line} strokeWidth={1.9} />
          <Circle cx={0} cy={0} r={41} stroke={p.line} fill="none" strokeDasharray="3 5" />
          {[0, 90, 180, 270].map((i) => (
            <Path
              key={i}
              d="M-5 -48 0 -53 5 -48"
              stroke={p.paper}
              strokeWidth={2.1}
              strokeLinecap="round"
              fill="none"
              rotation={i}
              origin="0,0"
            />
          ))}
          <G transform={'translate(' + x + ' ' + y + ')'}>
            <Circle
              r={22}
              cx={0}
              cy={0}
              fill={p.paper}
              stroke={s.assist ? p.amber : p.white}
              strokeWidth={2}
            />
            <Path d="M0 -15 13 12 0 6 -13 12Z" fill={p.navy} />
            <Path d="M0 -15 0 6 -13 12Z" fill={p.seal} />
          </G>
        </Svg>
      </BattlePad>
      <BattlePad
        testID={id('wind')}
        accessibilityRole="button"
        accessibilityLabel="按住借风爬升，松开恢复风量"
        drag={(point) => g.wind(!!point)}
        style={[
          a.control,
          u.center,
          { width: band, height: band, right: pad + 5, bottom: base + 5, borderRadius: band / 2 },
        ]}
      >
        <Svg
          pointerEvents="none"
          width={band}
          height={band}
          viewBox="0 0 84 84"
          style={StyleSheet.absoluteFill}
        >
          <Circle
            r={39}
            cx={42}
            cy={42}
            fill={s.run.plane.lifting ? p.jade : p.glass}
            stroke={p.line}
            strokeWidth={4.4}
          />
          <Circle
            r={39}
            cx={42}
            cy={42}
            stroke={low ? p.coral : p.mint}
            strokeWidth={4}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={[Math.max(0.01, wind * 2.45), 246]}
            rotation={-90}
            origin="42,42"
          />
          <Path
            d="M26 26H49Q61 26 56 18Q53 14 48 19M22 31H58M31 36H46Q55 36 51 42Q49 45 45 42"
            stroke={p.paper}
            strokeWidth={2.3}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
        <Line
          size={band > 80 ? 15 : 13}
          style={{ marginTop: band * 0.31 }}
          color={low ? p.amber : p.white}
        >
          {low ? '松开' : '借风'}
        </Line>
      </BattlePad>
    </>
  );
}

function Readouts({ s, g, w, h }: Props) {
  const { run } = s,
    plane = run.plane;
  const seconds = run.ticks / g.c.rules.hz;
  const route = run.route === 'free' ? null : g.c.routes[run.route];
  const target = route?.rings[run.leg];
  const slim = w < 510;
  const width = slim ? 141 : clamp(w * 0.237, 154, 225);
  const digits = (k: string, n: string, color: string, w: number) => (
    <Line name={k} size={slim ? 14 : 16} style={{ width: w, textAlign: 'right' }} color={color}>
      {n}
    </Line>
  );
  const height = Math.round(plane.y);
  const speed = Math.round(plane.speed);
  const course = String((360 + deg(plane.heading)) % 360).padStart(3, '0') + '°';
  const left = route
    ? Math.min(route.rings.length, run.leg + 1) + (slim ? '/' : ' / ') + route.rings.length
    : '漫游';
  const label = s.sight?.name || target?.[4] || (route ? '抵达终点' : '自由飞行');
  const elapsed = seconds < 6000 ? fmt(seconds) : Math.floor(seconds / 60) + ' 分';
  const [west, east, end, top] = g.c.rules.range;
  const near = plane.x - west < 115 || east - plane.x < 115 || end - Math.abs(plane.z) < 115;
  const status =
    s.note ||
    (near
      ? '接近边界，请转向'
      : plane.y >= top - 4
        ? '已到达最高处'
        : plane.draft > 3
          ? '上升气流'
          : s.run.plane.lifting
            ? '正在借风'
            : s.boost && plane.wind < 1
              ? '松开恢复风量'
              : '');
  const tutorial =
    s.opts.guides && !status && run.route === 'letter' && !run.hits && !run.resets
      ? seconds < 5
        ? '松杆滑翔，穿过金环'
        : run.leg === 1
          ? '轻推左侧操纵盘转弯'
          : run.leg === 3 &&
              target &&
              Math.abs(wrap(bearing(position(plane), target) - plane.heading)) > 0.19
            ? wrap(bearing(position(plane), target) - plane.heading) < 0
              ? '向左转，朝向金环'
              : '向右转，朝向金环'
            : run.leg === 4 && target && target[1] - plane.y > 9
              ? '上推抬头，按住右侧借风'
              : ''
      : '';
  const advice = tutorial || (route && s.opts.guides && !status ? turnHint(route, run) : '');
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[u.dark, a.box, { width, top: 9, left: 10 }]}>
        <View style={[u.row, { gap: 6 }]}>
          <Line
            name="leg"
            size={slim ? 11 : 13}
            color={p.amber}
            style={{ width: route ? (slim ? 38 : 45) : 34 }}
          >
            {left}
          </Line>
          <Line name="place" size={slim ? 12 : width < 167 ? 13 : 14} style={u.fill} color={p.white}>
            {label}
          </Line>
        </View>
        <View style={u.spread}>
          <Line size={12} color={p.cloud} name="clock">
            {elapsed}
          </Line>
          <Line size={12} color={p.mint} name="centers">
            {route
              ? '穿心 ' + run.centers
              : run.distance < 10000
                ? Math.round(run.distance) + ' m'
                : (run.distance / 1000).toFixed(1) + ' km'}
          </Line>
        </View>
      </View>
      {(target || s.sight) && <Target {...{ g, s, w, h }} />}
      <View
        style={[
          u.dark,
          u.row,
          a.readouts,
          {
            width: slim ? 168 : 258,
            height: slim ? 34 : 38,
            bottom: slim ? 125 : h < 310 ? 4 : 11,
            left: (w - (slim ? 168 : 258)) / 2,
          },
        ]}
      >
        <Ionicons name="speedometer-outline" color={p.mint} size={16} />
        {digits('speed', speed + '', p.white, 24)}
        <Line size={11} color={p.muted}>
          m/s
        </Line>
        <View style={a.bar} />
        <Ionicons name="trending-up" color={p.amber} size={16} />
        {digits('alt', height + '', p.white, 32)}
        <Line size={11} color={p.muted}>
          m
        </Line>
        {!slim && (
          <>
            <View style={a.bar} />
            <Ionicons name="compass-outline" size={16} color={p.cloud} />
            {digits('bearing', course, p.paper, 48)}
          </>
        )}
      </View>
      {!!(status || advice) && (
        <View
          style={[
            u.center,
            a.hint,
            {
              top: slim ? 115 : h >= 360 ? 69 : 53,
              maxWidth: w - 34,
              backgroundColor: status ? p.glass : p.soft,
            },
          ]}
        >
          <Line color={status ? p.mint : p.white} size={13} name="note">
            {status || advice}
          </Line>
        </View>
      )}
    </View>
  );
}
function Target({ g, s, w, h }: Pick<Props, 'g' | 's' | 'w' | 'h'>) {
  const r = s.run;
  const ring = r.route === 'free' ? s.sight?.point : g.c.routes[r.route].rings[r.leg];
  if (!ring) return null;
  const pos = position(r.plane);
  const off = wrap(bearing(pos, ring) - r.plane.heading);
  const height = Math.round(ring[1] - r.plane.y);
  const dist = Math.round(Math.hypot(ring[0] - pos[0], ring[1] - pos[1], ring[2] - pos[2]));
  const a = s.aim;
  const front = a && a.w > 0 && Math.abs(a.x) < 0.88 && Math.abs(a.y) < 0.82;
  const slim = w < 510;
  const width = slim ? 211 : clamp(w * 0.263, 171, 242);
  const direction = Math.abs(off) < 0.075 ? '正前' : (off < 0 ? '左' : '右') + Math.abs(deg(off)) + '°';
  const vertical = a && a.w > 0 && Math.abs(a.y) > 0.82 && Math.abs(a.x) < 0.88;
  const aim =
    front || !a
      ? undefined
      : vertical
        ? a.y > 0
          ? 'chevron-up'
          : 'chevron-down'
        : off < 0
          ? 'chevron-back'
          : 'chevron-forward';
  return (
    <>
      <View style={[aStyle.tag, u.row, { width, left: (w - width) / 2, top: slim ? 75 : 10 }]}>
        <Line name="distance" color={p.paper} size={14} style={{ width: 55, textAlign: 'center' }}>
          {dist} m
        </Line>
        <View style={aStyle.divider} />
        <Line name="tilt" color={p.mint} size={13} style={{ width: 50, textAlign: 'center' }}>
          {Math.abs(height) <= 4 ? '同高' : (height > 0 ? '升' : '降') + Math.abs(height)}
        </Line>
        <View style={aStyle.divider} />
        <Line name="angle" color={p.amber} size={13} style={{ width: 51, textAlign: 'center' }}>
          {direction}
        </Line>
      </View>
      {aim && (
        <View
          style={[
            u.center,
            aStyle.arrow,
            {
              top: Math.min(h * 0.425, h - clamp(Math.min(h * 0.34, w * 0.242), 92, 154) - 59),
              left: off < 0 ? 10 : w - 49,
            },
          ]}
        >
          <Ionicons name={aim} color={p.ink} size={25} />
        </View>
      )}
    </>
  );
}

export function Fly(props: Props) {
  const { g, s, w, h } = props;
  const [pads] = useState(createBattlePads);
  const surface = usePadTouchSurface(true);
  const previous = useRef<number[] | null>(null);
  useEffect(() => () => pads.clear(), [pads]);
  function native(kind: 'down' | 'move' | 'end' | 'cancel', e: GestureResponderEvent) {
    for (const t of changedContacts(e.nativeEvent)) {
      const { id, x, y } = t;
      if (kind === 'down') {
        const target = pads.hit(x, y);
        if (target) pads.begin(id, target, x, y);
      } else if (kind === 'move') pads.move(id, x, y);
      else pads.end(id, kind === 'cancel', x, y);
    }
  }
  const hooks: ViewProps =
    Platform.OS === 'web'
      ? {}
      : {
          onTouchStart: (e) => native('down', e),
          onTouchMove: (e) => native('move', e),
          onTouchEnd: (e) => native('end', e),
          onTouchCancel: (e) => native('cancel', e),
          onLayout: () => {
            pads.clear();
            pads.measure();
          },
        };
  const tool = (name: string, icon: Icon, aria: string, fn: () => void, text?: string) => (
    <BattlePad
      style={[u.row, u.dark, u.center, a.tool]}
      testID={id(name)}
      press={fn}
      accessibilityRole="button"
      accessibilityLabel={aria}
    >
      <Ionicons name={icon} color={p.white} size={20} />
      {text && (
        <Line color={p.white} size={12}>
          {text}
        </Line>
      )}
    </BattlePad>
  );
  return (
    <PadContext.Provider value={pads}>
      <View ref={surface} style={StyleSheet.absoluteFill} {...hooks} testID={id('fly')}>
        <BattlePad
          priority={0}
          style={StyleSheet.absoluteFill}
          testID={id('look')}
          drag={(p) => {
            const last = previous.current;
            if (p && last) g.look(((p[0] - last[0]) * 4) / w, ((p[1] - last[1]) * 2.1) / h, true);
            if (!p) g.look(0, 0, false);
            previous.current = p;
          }}
        />
        <Readouts {...props} />
        <View style={[u.row, a.tools]}>
          {tool(
            'camera',
            'camera-reverse-outline',
            '切换视角',
            () => g.cycleLens(),
            w > (s.mode === 'free' ? 680 : 620) ? viewNames[s.lens] : undefined,
          )}
          {s.mode === 'free' &&
            !!g.c.sights?.length &&
            w > 611 &&
            tool('journal', 'ribbon-outline', '观景册', () => g.open('journal'))}
          {tool('map', 'map-outline', '航线地图', () => g.open('chart'))}
          {tool('pause', 'pause', '暂停', () => g.open('pause'))}
        </View>
        <FlightPad {...props} />
      </View>
    </PadContext.Provider>
  );
}
const a = StyleSheet.create({
  control: { position: 'absolute' },
  box: {
    position: 'absolute',
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 4,
    height: 54,
    justifyContent: 'center',
  },
  tools: { position: 'absolute', right: 9, top: 9, gap: 6 },
  tool: { minWidth: 44, height: 44, paddingHorizontal: 7, gap: 3 },
  readouts: { position: 'absolute', justifyContent: 'space-evenly', paddingHorizontal: 6 },
  bar: { width: 1, height: 14, backgroundColor: p.line, marginHorizontal: 4 },
  hint: {
    position: 'absolute',
    alignSelf: 'center',
    borderRadius: 15,
    height: 27,
    paddingHorizontal: 12,
  },
});
const aStyle = StyleSheet.create({
  tag: {
    position: 'absolute',
    height: 36,
    justifyContent: 'space-evenly',
    backgroundColor: p.glass,
    borderRadius: 16,
    borderColor: p.line,
    borderWidth: 1,
    paddingHorizontal: 3,
  },
  divider: { width: 1, height: 12, backgroundColor: p.line },
  arrow: { position: 'absolute', height: 39, width: 39, borderRadius: 20, backgroundColor: p.amber },
});
