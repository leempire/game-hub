import React, { memo, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { ridgeColors as c } from '../theme';
import { meters, type Valley } from './world';
import { Key, s, type Layout } from './ui';

// 三角网格与高程线相交。绘制数据从本次收到的地图提取，和实际可达区域始终对齐。
function contours(v: Valley, roads: boolean) {
  const limit = v.data.limit;
  const step = 18;
  const paths = ['', '', '', '', '', '', ''];
  let lake = '',
    road = '';
  const n = (a: number) => Math.round(a + limit);
  type Corner = [number, number, number];
  function triangle(a: Corner, b: Corner, d: Corner) {
    const pts = [a, b, d];
    const levels = [0, 12, 27, 50, 78, 116, 165];
    for (const [k, h] of levels.entries()) {
      const points: string[] = [];
      const edges: string[] = [];
      for (let j = 0; j < 3; j++) {
        const [x, z, y] = pts[j],
          [x1, z1, y1] = pts[(j + 1) % 3];
        if (!k && y < h) points.push(n(x) + ' ' + n(z));
        if (y < h === y1 < h) continue;
        const t = (h - y) / (y1 - y);
        const p = n(x + (x1 - x) * t) + ' ' + n(z + (z1 - z) * t);
        edges.push(p);
        if (!k) points.push(p);
      }
      if (edges.length === 2) paths[k] += 'M' + edges.join('L');
      if (points.length > 2) lake += 'M' + points.join('L') + 'Z';
    }
  }
  const point = (x: number, z: number): Corner => [x, z, v.height(x, z)];
  for (let z = -limit; z < limit; z += step)
    for (let x = -limit; x < limit; x += step) {
      const a = point(x, z),
        b = point(x + step, z),
        d = point(x, z + step),
        e = point(x + step, z + step);
      triangle(a, b, d);
      triangle(b, e, d);
    }
  if (roads)
    for (let z = -limit; z < limit; z += v.step)
      for (let x = -limit; x < limit; x += v.step)
        if (v.trail(x, z) > 0.47) road += 'M' + n(x) + ' ' + n(z) + 'h3v3h-3Z';
  return { paths, lake, road };
}
export const Terrain = memo(function Terrain({
  v,
  size,
  roads = true,
}: {
  v: Valley;
  size: number;
  roads?: boolean;
}) {
  const { paths, lake, road } = useMemo(() => contours(v, roads), [v, roads]);
  const span = v.data.limit * 2;
  return (
    <Svg pointerEvents="none" width={size} height={size} viewBox={'0 0 ' + span + ' ' + span}>
      <Rect width={span} height={span} fill={c.map} />
      {Array.from({ length: 7 }, (_, i) => (
        <React.Fragment key={i}>
          <Path
            d={'M' + (i * span) / 6 + ' 0v' + span + 'M0 ' + (i * span) / 6 + 'h' + span}
            stroke={c.contour}
            strokeWidth={1.3}
            opacity={0.47}
          />
        </React.Fragment>
      ))}
      <Path d={lake} stroke={c.lake} strokeWidth={2} fill={c.lake} />
      {paths.map((path, i) => (
        <Path
          key={i}
          d={path}
          stroke={i === 0 ? c.pine : c.contour}
          strokeWidth={i === 0 ? 3.9 : 2.1}
          opacity={i === 0 ? 0.88 : 0.61}
          fill="none"
        />
      ))}
      <Path d={road} stroke={c.copper} strokeWidth={2.4} fill={c.copper} opacity={0.68} />
      <Path d="M57 35L76 96L57 83L38 96Z" fill={c.pine} />
      <Circle cx={57} cy={109} r={5} fill={c.pine} />
    </Svg>
  );
});

export function Atlas({ game, state, width, height }: Layout) {
  const { v } = game,
    { places, limit } = v.data;
  const [index, select] = useState(state.target ?? state.nearest);
  const { trip: p } = state;
  const wide = width > height && width >= 522;
  const size = Math.max(
    166,
    Math.floor(Math.min(wide ? width * 0.46 : width - 64, wide ? height - 119 : height * 0.4, 456)),
  );
  const coord = (n: number) => ((n / limit) * 0.5 + 0.5) * size;
  const site = places[index],
    visited = p.found.includes(index);
  return (
    <View style={[a.body, { flexDirection: wide ? 'row' : 'column' }]}>
      <View style={[a.map, { width: size, height: size }]}>
        <Terrain v={v} size={size} />
        {places.map((site, i) => {
          const on = index === i,
            done = p.found.includes(i);
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={site.name}
              testID={'ridge-point-' + i}
              onPress={() => select(i)}
              style={[a.dot, { left: coord(site.x) - 22, top: coord(site.z) - 22 }]}
            >
              <View
                style={[
                  a.point,
                  {
                    backgroundColor: on ? c.gold : done ? c.pine : c.peak,
                    borderColor: on ? c.copper : c.pine,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, fontWeight: '800', color: on || !done ? c.pine : c.white }}>
                  {i + 1}
                </Text>
              </View>
            </Pressable>
          );
        })}
        {state.team?.players.map(
          (q) =>
            q.online &&
            q.id !== state.team?.you && (
              <View
                key={q.id}
                testID={'ridge-pin-' + q.seat}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  width: 12,
                  height: 12,
                  borderRadius: 6,
                  borderWidth: 1.5,
                  borderColor: c.ink,
                  backgroundColor: c.jackets[q.seat],
                  left: coord(q.x) - 6,
                  top: coord(q.z) - 6,
                }}
              />
            ),
        )}
        {state.team?.marker && (
          <View
            pointerEvents="none"
            testID="ridge-rally-pin"
            style={{
              position: 'absolute',
              left: coord(state.team.marker.x) - 14,
              top: coord(state.team.marker.z) - 14,
              width: 28,
              height: 28,
              borderRadius: 14,
              borderWidth: 3,
              borderColor: c.copper,
            }}
          />
        )}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: coord(p.x) - 10,
            top: coord(p.z) - 10,
            transform: [{ rotate: state.lens.yaw + 'rad' }],
          }}
        >
          <Svg width={20} height={20}>
            <Path d="M10 1L18 18L10 14L2 18Z" fill={c.orange} stroke={c.white} strokeWidth={1.7} />
          </Svg>
        </View>
      </View>
      <View style={{ flex: 1, minHeight: 0, minWidth: 0, alignSelf: 'stretch', gap: 8 }}>
        <ScrollView
          style={{ flex: 1, minHeight: 0 }}
          contentContainerStyle={{ gap: 8, paddingBottom: 7 }}
        >
          <View style={s.spread}>
            <Text style={s.strong} numberOfLines={1}>
              {site.name}
            </Text>
            <Text style={[s.note, s.digits]} numberOfLines={1}>
              {Math.ceil(meters(p, site))} m · {visited ? '已到达' : '未到达'}
            </Text>
          </View>
          <Text style={s.note}>{site.note}</Text>
          <View style={a.list}>
            {places.map((q, i) => (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={'选择' + q.name}
                testID={'ridge-site-' + i}
                onPress={() => select(i)}
                style={[a.site, i === index && { borderColor: c.gold }]}
              >
                <Text style={[s.note, s.digits, { color: p.found.includes(i) ? c.gold : c.pale }]}>
                  {i + 1}
                </Text>
                <Text style={[s.note, { color: c.frost }]} numberOfLines={1}>
                  {q.name}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
        <View style={s.row}>
          <Key
            label={state.target === index ? '取消标记' : '标记方向'}
            main
            small
            press={() => game.choose(state.target === index ? null : index)}
            testID="ridge-mark"
            style={{ flex: 1, paddingHorizontal: 4 }}
          />
          <Key
            label={visited ? '返回此地' : '到达后可返回'}
            small
            press={() => game.travel(index)}
            testID="ridge-travel"
            disabled={!visited || state.saving}
            style={{ flex: 1.16, paddingHorizontal: 4 }}
          />
        </View>
      </View>
    </View>
  );
}

const a = StyleSheet.create({
  body: { flex: 1, gap: 16, padding: 14, alignItems: 'center', minHeight: 0 },
  map: { borderRadius: 17, backgroundColor: c.map, overflow: 'hidden' },
  dot: { position: 'absolute', width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  point: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    borderWidth: 1.6,
  },
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  site: {
    flexGrow: 1,
    flexBasis: '46%',
    height: 44,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.faint,
    borderRadius: 11,
    flexDirection: 'row',
    gap: 6,
  },
});
