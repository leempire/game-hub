import React from 'react';
import { View } from 'react-native';
import Svg, { Polyline, Path, G, Circle, Rect, Text as SvgText } from 'react-native-svg';
import { wingColors as p } from '../theme';
import { shores } from './blocks';
import { Line, u, type Props } from './ui';

export function MapView({ g, s, w, h }: Props) {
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
  const pts = r ? [r.start, ...r.rings] : [];
  const route = pts.map((m) => m[0] + ',' + m[2]);
  const size = Math.max(150, Math.min(w - 66, h - 139, 399));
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
      <Line size={12}>{r ? '红色是你　橙色是航线　绿色是风场' : '红色是你　绿色是上升气流'}</Line>
    </View>
  );
}
