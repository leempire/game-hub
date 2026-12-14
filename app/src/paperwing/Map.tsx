import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Polyline, Path, G, Circle, Rect, Text as SvgText } from 'react-native-svg';
import { wingColors as p } from '../theme';
import { shores } from './blocks';
import type { Sight } from './flight';
import { Action, PostEdge, Line, u, id, type Props } from './ui';

export function MapView({ g, s, w, h, selected, side }: Props & { selected?: Sight; side?: number }) {
  const run = s.run;
  const r = run.route === 'free' ? undefined : g.c.routes[run.route];
  const plane = run.plane;
  const right = 2300,
    left = -1650,
    north = -1870,
    south = 1870;
  const path = Array.from({ length: 37 }, (_, i) => north + (i * (south - north)) / 36);
  const water =
    'M' +
    path.map((z) => shores(z)[0] + ',' + z).join('L') +
    'L' +
    path
      .slice()
      .reverse()
      .map((z) => shores(z)[1] + ',' + z)
      .join('L') +
    'Z';
  const bridge = g.c.bridge;
  const bend = bridge?.creek.slice(0, 7);
  const zone =
    bend?.length && bridge
      ? 'M' +
        shores(bridge.north)[0] +
        ',' +
        bridge.north +
        'L' +
        bend.map(([x, z, d]) => x + ',' + (z - d)).join('L') +
        'L' +
        bend
          .slice()
          .reverse()
          .map(([x, z, d]) => x + ',' + (z + d))
          .join('L') +
        'L' +
        shores(bridge.south)[0] +
        ',' +
        bridge.south +
        'Z'
      : '';
  const pts = r ? [r.start, ...r.rings] : [];
  const route = pts.map((m) => m[0] + ',' + m[2]);
  const size = side ?? Math.max(135, Math.min(w - 66, h - (h < 367 ? 160 : 187), 399));
  return (
    <View style={[u.center, { gap: 7 }]}>
      <View style={{ overflow: 'hidden', borderRadius: 14, backgroundColor: p.navy }}>
        <Svg
          width={size}
          height={size}
          viewBox={left + ' ' + north + ' ' + (right - left) + ' ' + (south - north)}
        >
          {Array.from({ length: 12 }, (_, i) => (
            <Path
              key={i}
              d={'M' + (-1540 + 338 * i) + ' -1900v3800 M-1700 ' + (-1770 + 338 * i) + 'h4030'}
              stroke={p.line}
              strokeWidth={3}
            />
          ))}
          <Path d={water} fill={p.sky} />
          {!!zone && <Path d={zone} fill={p.sky} />}
          {bridge && (
            <Polyline
              points={bridge.sections.map(([x, z]) => x + ',' + z).join(' ')}
              strokeWidth={24}
              stroke={p.white}
              fill="none"
            />
          )}
          {g.c.buildings.slice(0, 53).map(([, x, z, width, depth], i) => (
            <Rect
              key={i}
              fill={p.muted}
              x={x - width / 2}
              y={z - depth / 2}
              width={width}
              height={depth}
            />
          ))}
          {g.c.thermals.map(([x, z, r]) => (
            <Circle key={x} cx={x} cy={z} r={r} stroke={p.mint} fill="none" strokeWidth={19} />
          ))}
          {route.length > 1 && (
            <Polyline fill="none" points={route.join(' ')} strokeWidth={27} stroke={p.amber} />
          )}
          {route.length > 0 && run.leg > 0 && (
            <Polyline
              fill="none"
              points={route.slice(0, run.leg + 1).join(' ')}
              strokeWidth={24}
              stroke={p.white}
            />
          )}
          {r?.rings.map(([x, , z], i) => (
            <Circle
              key={i}
              cx={x}
              cy={z}
              r={i === run.leg ? 80 : 44}
              fill={i < run.leg ? p.light : p.amber}
              stroke={i === run.leg ? p.seal : p.ink}
              strokeWidth={16}
            />
          ))}
          {run.route === 'free' && (
            <>
              {g.c.sights?.map((q) => (
                <Circle
                  key={q.key}
                  cx={q.point[0]}
                  cy={q.point[2]}
                  r={46}
                  fill={s.opts.stamps.includes(q.key) ? p.mint : p.paper}
                  stroke={p.ink}
                  strokeWidth={12}
                />
              ))}
              {selected && (
                <>
                  <Path
                    d={'M' + plane.x + ' ' + plane.z + 'L' + selected.point[0] + ' ' + selected.point[2]}
                    stroke={p.amber}
                    strokeDasharray="61 38"
                    strokeWidth={23}
                    fill="none"
                  />
                  <Circle
                    cx={selected.point[0]}
                    cy={selected.point[2]}
                    r={97}
                    strokeWidth={32}
                    stroke={p.amber}
                    fill="none"
                  />
                </>
              )}
            </>
          )}
          <G
            transform={
              'translate(' + plane.x + ',' + plane.z + ') rotate(' + (plane.heading * 180) / Math.PI + ')'
            }
          >
            <Path
              d="M0 -134 94 88 0 53 -94 88Z"
              fill={p.coral}
              stroke={p.paper}
              strokeWidth={24}
              strokeLinejoin="round"
            />
          </G>
          {(
            [
              [-1450, -144, '外滩'],
              ...(bridge ? [[-1560, -920, '苏州河'] as const] : []),
              [922, -853, '陆家嘴'],
              [202, 1140, '黄浦江'],
              [1770, -1480, '北'],
            ] as const
          ).map(([x, z, l]) => (
            <SvgText key={l} fontSize={199} x={x} y={z} fontWeight="bold" fill={p.light}>
              {l}
            </SvgText>
          ))}
          <Path d="M1870 -1430L1815 -1280H1925Z" fill={p.paper} />
        </Svg>
      </View>
      {!!r && <Line size={12}>红色是你　橙色是航线　绿色是风场</Line>}
    </View>
  );
}

// 从列表预览位置，只有点导航才替换当前目标。密集街区也不必去点地图上的小圆点。
export function SightMap(props: Props) {
  const { g, s, w, h } = props;
  const plane = s.run.plane;
  const distance = ({ point: [x, y, z] }: Sight) =>
    Math.round(Math.hypot(x - plane.x, y - plane.y, z - plane.z));
  const items = [...g.c.sights!].sort((a, b) => distance(a) - distance(b));
  const [picked, choose] = useState(
    () => s.sight ?? items.find((q) => !s.opts.stamps.includes(q.key)) ?? items[0],
  );
  const active = s.sight?.key === picked.key;
  const narrow = w < 526;
  const width = Math.min(w - 14, narrow ? 450 : 838);
  const height = Math.min(h - 10, narrow ? 706 : 532);
  const tiny = height < 340;
  const pad = tiny ? 5 : 10;
  const side = Math.max(
    120,
    Math.floor(
      Math.min(
        narrow ? width - 4 * pad : (width - 3 * pad) * 0.516,
        narrow ? (height - 139) * 0.609 : height - 112 - pad * 2,
      ),
    ),
  );
  return (
    <View
      style={[StyleSheet.absoluteFill, u.center, { backgroundColor: p.dim }]}
      accessibilityViewIsModal
    >
      <View testID={id('panel-chart')} style={[u.card, { width, height }]}>
        <PostEdge />
        <View style={[u.spread, { height: 48, paddingHorizontal: pad + 5 }]}>
          <Line style={u.title} size={narrow ? 17 : 20}>
            漫游地图
          </Line>
          <Line size={narrow ? 12 : 14} color={p.red} name="map-count">
            已盖章　{s.opts.stamps.length} / {items.length}
          </Line>
          <Action name="dismiss" aria="关闭地图" tone="paper" icon="close" onPress={() => g.close()} />
        </View>
        <View
          style={[
            u.fill,
            {
              flexDirection: narrow ? 'column' : 'row',
              paddingHorizontal: pad,
              gap: pad,
              paddingVertical: pad / 2,
            },
          ]}
        >
          <MapView {...props} side={side} selected={picked} />
          <View style={[u.fill, { gap: tiny ? 4 : 7 }]}>
            <View style={[u.row, { gap: 7, paddingHorizontal: 4, justifyContent: 'space-between' }]}>
              <Line size={narrow || tiny ? 14 : 16} name="map-picked" color={p.seal}>
                {picked.name}
              </Line>
              <Line size={narrow || tiny ? 12 : 14} name="map-range">
                {distance(picked)} m　·　高 {picked.point[1]} m
              </Line>
            </View>
            {!tiny && !narrow && (
              <Line size={13} color={p.navy}>
                红色是你　金圈为所选位置　绿点已盖章
              </Line>
            )}
            <ScrollView style={u.fill} contentContainerStyle={{ gap: tiny ? 4 : 6 }}>
              {items.map((q, i) => {
                const on = q.key === picked.key;
                const found = s.opts.stamps.includes(q.key);
                return (
                  <Pressable
                    testID={id('map-' + q.key)}
                    key={q.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={
                      q.name + '，' + distance(q) + ' 米，' + (found ? '已盖章' : '未到访')
                    }
                    onPress={() => choose(q)}
                    style={({ pressed }) => [
                      u.row,
                      {
                        borderRadius: 10,
                        paddingHorizontal: 9,
                        gap: 7,
                        minHeight: 44,
                        backgroundColor: on ? p.navy : p.light,
                        borderWidth: 1,
                        borderColor: on ? p.navy : p.shade,
                      },
                      pressed && u.down,
                    ]}
                  >
                    <Line size={12} color={on ? p.amber : p.brass}>
                      {String(1 + i).padStart(2, '0')}
                    </Line>
                    <Line style={u.fill} size={14} color={on ? p.white : p.ink}>
                      {q.name}
                    </Line>
                    {found && (
                      <Line size={11} color={on ? p.mint : p.jade}>
                        已盖章
                      </Line>
                    )}
                    <Line
                      style={{ width: 59, textAlign: 'right' }}
                      size={13}
                      color={on ? p.paper : p.navy}
                    >
                      {distance(q)} m
                    </Line>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
        <View style={[u.row, { paddingHorizontal: pad, gap: pad, height: 54 }]}>
          <Action name="okay" style={u.fill} title="返回" tone="paper" onPress={() => g.close()} />
          <Action
            name="map-go"
            style={u.fill}
            icon="navigate-outline"
            size={narrow ? 14 : 15}
            title={active ? '取消导航' : '导航到这里'}
            tone={active ? 'ink' : 'seal'}
            onPress={() => g.navigate(active ? undefined : picked.key)}
          />
        </View>
      </View>
    </View>
  );
}
