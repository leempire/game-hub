import React, { memo } from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Circle, Rect, Line, Path, G, Polyline, Text as SvgText } from 'react-native-svg';
import { capeColors as c } from '../theme';
import { type Chart, type Hull, type Route } from './helm';

const Shore = memo(function Shore({ chart, small }: { chart: Chart; small: boolean }) {
  return (
    <G>
      {Array.from({ length: 13 }, (_, j) => (
        <Path
          key={j}
          d={'M-350 ' + (j * 50 - 300) + 'h700 M' + (j * 50 - 300) + ' -350v700'}
          stroke={c.edge}
          strokeWidth={small ? 1.5 : 1}
          opacity={0.38}
        />
      ))}
      <Rect
        x={-350}
        y={-350}
        width={700}
        height={700}
        stroke={c.steel}
        fill="none"
        strokeDasharray="8 6"
        strokeWidth={2}
      />
      {chart.islands.map(([x, z, r], i) => (
        <G key={i}>
          <Circle cx={x} cy={z} r={r + 4} fill={c.shallow} />
          <Circle cx={x} cy={z} r={r} fill={c.land} />
          <Circle cx={x + 1} cy={z} r={r * 0.81} fill={c.island} />
        </G>
      ))}
      {chart.quays.map(([x, z, w, h, p], i) => (
        <Rect
          key={i}
          x={x - w}
          y={z - h}
          width={w * 2}
          height={h * 2}
          fill={p === 'trawler' || p === 'yacht' ? c.coral : c.paper}
        />
      ))}
      {!small &&
        [
          ['红瓦港', 0, 225],
          ['灯塔', 60, -172],
          ['松林岛', -190, -92],
          ['外海', 228, -12],
        ].map(([label, x, z]) => (
          <SvgText
            x={x}
            y={z}
            key={label}
            fontWeight="bold"
            textAnchor="middle"
            fontSize={28}
            fill={label === '红瓦港' ? c.deep : c.white}
          >
            {label}
          </SvgText>
        ))}
    </G>
  );
});

export function NauticalMap({
  chart,
  route,
  hull,
  leg,
  size,
  small = false,
}: {
  chart: Chart;
  route: Route;
  hull: Hull;
  leg: number;
  size: number;
  small?: boolean;
}) {
  const x = small ? hull.x : 0,
    z = small ? hull.z : 0;
  const d = small ? 140 : 363;
  const path = [chart.start, ...route.marks].map(p => p.x + ',' + p.z).join(' ');
  return (
    <View style={[styles.panel, { width: size, height: size, borderRadius: small ? size / 2 : 18 }]}>
      <Svg width="100%" height="100%" viewBox={[-d + x, -d + z, d * 2, d * 2].join(' ')}>
        <Shore chart={chart} small={small} />
        {!!route.marks.length && (
          <Polyline points={path} stroke={c.sun} strokeDasharray="9 9" strokeWidth={4} fill="none" />
        )}
        {route.marks.map((m, index) => (
          <G key={m.label}>
            <Circle
              cx={m.x}
              cy={m.z}
              r={index === leg ? 18 : 12}
              stroke={c.deep}
              strokeWidth={2}
              fill={index === leg ? c.sun : index < leg ? c.mint : c.silver}
            />
            {!small && (
              <SvgText x={m.x} y={m.z + 8} fontSize={23} textAnchor="middle" fill={c.ink} fontWeight="bold">
                {index + 1}
              </SvgText>
            )}
          </G>
        ))}
        <G transform={'translate(' + hull.x + ' ' + hull.z + ') rotate(' + (hull.heading * 180) / Math.PI + ')'}>
          <Path d="M0 -18 L14 16 L0 10 L-14 16 Z" fill={c.mint} stroke={c.deep} strokeWidth={3} />
          <Line x1="0" y1="-19" x2="0" y2="-47" stroke={c.mint} strokeWidth={3} />
        </G>
        <SvgText
          x={x}
          y={z - d + 38}
          textAnchor="middle"
          fontWeight="bold"
          fontSize={small ? 31 : 29}
          fill={c.white}
        >
          N
        </SvgText>
      </Svg>
    </View>
  );
}
const styles = StyleSheet.create({
  panel: { overflow: 'hidden', backgroundColor: c.chart, borderColor: c.outline, borderWidth: 2 },
});
