import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { ridgeColors as c } from '../theme';
import { s, type Layout } from './ui';

// 每张图章都对应一处取景方向。压低短屏上的图章高度，给地名和足迹留固定行。
function Stamp({ area, height }: { area: string; height: number }) {
  const sand = area === 'dunhuang',
    spires = area === 'wuling',
    karst = area === 'guilin';
  return (
    <Svg viewBox="0 0 242 76" width="100%" height={height} preserveAspectRatio="none">
      <Rect width={242} height={76} fill={sand ? c.map : spires ? c.pale : c.blue} />
      <Circle cx={sand ? 177 : 53} cy={23} r={13} fill={sand ? c.orange : c.frost} />
      <Path
        d="M0 53 Q22 8 55 34L86 22 103 29 123 17 158 32 187 11 223 20 242 12 V76H0Z"
        fill={sand ? c.gold : c.lake}
      />
      {sand ? (
        <>
          <Path d="M0 10Q35 55 106 30T242 35V76H0Z" fill={c.amber} />
          <Path d="M242 23Q190 25 135 54L0 42V76H242Z" fill={c.orange} />
          <Path d="M205 57Q137 26 45 50Q145 33 163 58Z" fill={c.pine} />
          <Path
            d="M104 42V34L93 31 105 27 101 24 112 17 123 24 118 27 131 31 120 35V42Z"
            fill={c.copper}
          />
          <Path d="M0 28Q70 67 242 68V76H0Z" fill={c.gold} />
        </>
      ) : spires || karst ? (
        <>
          {[0, 32, 59, 90, 134, 162, 194, 224].map((x, i) => {
            const y = [2, 26, 10, 31, 24, 5, 18, 8][i];
            return (
              <Path
                key={i}
                fill={i % 2 ? c.pine : c.green}
                d={
                  spires
                    ? `M${x} 67l4 -12 2 ${y - 49} 12 -3 3 4 2 ${56 - y}Z`
                    : `M${x - 10} 60 C${x + 3} 59 ${x - 2} ${y} ${x + 12} ${y} S${x + 17} 59 ${x + 40} 60Z`
                }
              />
            );
          })}
          <Path d="M0 53Q112 62 242 52V76H0Z" fill={spires ? c.land : c.pale} />
          <Path d="M0 39Q46 67 123 68T242 47V76H0Z" fill={spires ? c.pine : c.lake} />
          {!spires && <Path d="M118 62h31l-5 3h-20zM133 62V49h2l-1 13" fill={c.ink} />}
        </>
      ) : (
        <>
          <Path d="M0 48L23 35 68 44 113 5 132 21 143 16 171 37 197 18 242 40V76H0Z" fill={c.contour} />
          <Path
            d="M76 37L113 5 132 21 143 16 158 27 141 22 135 29 119 20 114 27 105 19Z"
            fill={c.frost}
          />
          <Path d="M0 36Q82 58 242 35V76H0Z" fill={area === 'yamdrok' ? c.hill : c.moss} />
          <Path
            d={
              area === 'kanas'
                ? 'M97 39 Q173 48 106 55 T125 76H183Q80 62 145 56T97 39'
                : area === 'yamdrok'
                  ? 'M0 44Q46 39 121 49T242 41V55Q185 68 118 57T0 75Z'
                  : 'M0 49Q32 42 76 47T242 48V76H0Z'
            }
            fill={area === 'yamdrok' ? c.lake : c.pale}
          />
          {area !== 'yamdrok' &&
            [0, 18, 27, 45, 72, 204, 222, 231].map((x, i) => (
              <Path
                key={i}
                fill={i % 3 || area === 'songhu' ? c.pine : c.amber}
                d={`M${x - 9} 73l9 -21 -5 2 8 ${-34 + ((i * 11) % 26)} 9 ${34 - ((i * 11) % 26)} -5 -2 11 21Z`}
              />
            ))}
          <Path d="M0 53Q61 71 88 69L147 76H0ZM242 41Q223 70 166 76H242Z" fill={c.green} />
        </>
      )}
    </Svg>
  );
}

export function Destinations({ game, state, width, height, toArea }: Layout) {
  const world = game.v.data;
  const columns = width >= 682 ? 3 : width >= 419 ? 2 : 1;
  const mini = height < 437;
  const short = height < 355;
  return (
    <ScrollView testID="ridge-areas-list" contentContainerStyle={{ padding: 12, gap: 10 }}>
      <View style={s.spread}>
        <Text numberOfLines={1} style={[s.note, { flex: 1 }]}>
          {state.saving ? '保存当前行程中…' : '各地分别保存足迹、相册和图鉴'}
        </Text>
        {width > 434 && <Text style={s.note}>实景取材 · 游戏缩景</Text>}
      </View>
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9 }}
      >
        {world.areas?.map((area) => {
          const on = area.key === world.area;
          const visited = on
            ? state.revision || state.active
              ? state.trip.found.length
              : 0
            : area.found;
          const photos = on ? state.trip.shots : area.shots;
          return (
            <Pressable
              key={area.key}
              testID={'ridge-area-' + area.key}
              accessibilityRole="button"
              accessibilityLabel={area.region + ' ' + area.name}
              accessibilityState={{ selected: on, disabled: state.saving }}
              disabled={state.saving}
              onPress={() => {
                if (on) game.close();
                else if (!game.get().saving) toArea?.(area.key);
              }}
              style={({ pressed }) => [
                a.card,
                {
                  width: columns === 3 ? '32.5%' : columns === 2 ? '49%' : '100%',
                  borderColor: on ? c.gold : c.rim,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Stamp area={area.key} height={short ? 24 : mini ? 40 : 65} />
              <View style={{ paddingHorizontal: 10, paddingVertical: short ? 3 : 7, gap: 1 }}>
                <View style={[s.row, { gap: 6 }]}>
                  <Text style={s.section} numberOfLines={1}>
                    {area.region}
                  </Text>
                  <Text
                    testID={'ridge-region-' + area.key}
                    numberOfLines={1}
                    style={[s.strong, { flex: 1, fontSize: width < 650 ? 15 : 16 }]}
                  >
                    {area.name}
                  </Text>
                  <Ionicons
                    color={on ? c.gold : c.pale}
                    name={on ? 'checkmark-circle' : 'chevron-forward'}
                    size={18}
                  />
                </View>
                {!mini && (
                  <Text numberOfLines={1} style={s.note}>
                    {area.note}
                  </Text>
                )}
                <Text
                  testID={'ridge-progress-' + area.key}
                  style={[s.note, s.digits, { fontSize: 12 }]}
                  numberOfLines={1}
                >
                  {visited
                    ? '足迹 ' + visited + '/' + area.sites + '　摄影 ' + photos + ' 次'
                    : '等待探索　·　' + area.sites + ' 处地点'}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}
const a = StyleSheet.create({
  card: { borderRadius: 13, overflow: 'hidden', backgroundColor: c.card, borderWidth: 1.5 },
});
