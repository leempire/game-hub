import React, { memo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { wingColors as p } from '../theme';
import { Action, Line, PostEdge, id, u, type Props } from './ui';

// 十二枚独立的线刻图案。形状、双色印泥和文字同时表示到访状态。
const plates: Record<string, string> = {
  clock:
    'M12 47H52M15 47V36H23M49 47V36H41M23 47V25L27 22V18L32 14L37 18V22L41 25V47M23 26H41M32 31V35L35 36M32 29A6 6 0 1 0 32.01 29M31 14V10M27 43H37',
  ferry:
    'M12 34H52L46 44H20ZM18 33V24H47V33M22 24V17H40V24M27 17V12M23 29H26M31 29H34M39 29H42M14 48Q20 45 26 48T38 48T50 48',
  bridge:
    'M10 39H54M10 36V27L17 22H25L32 27L39 22H47L54 27V36M10 35L17 23L24 35L32 27L39 35L47 23L54 35M11 35H53M32 35V46M15 46H25M39 46H49',
  creek:
    'M15 34V23L24 16L32 23V31M22 34V27H26V33M35 30V26L43 20L51 26V31M12 37Q29 28 49 36Q56 41 31 41T24 49M33 49H44',
  pearl:
    'M18 47L28 38M46 47L36 38M32 47V40M29 29L30 22M35 29L34 22M32 13V8M32 13A5 5 0 1 0 32.01 13M32 28A6.3 6.3 0 1 0 32.01 28M15 48H49M27 34H37',
  globe:
    'M11 42H53M13 46H51M21 23A9 9 0 1 0 21.01 23M43 23A9 9 0 1 0 43.01 23M12 32H52M21 23Q14 32 21 41Q28 32 21 23M43 23Q36 32 43 41Q50 32 43 23M29 20L32 15L35 20',
  circle:
    'M12 32C12 14 52 14 52 32C52 49 12 49 12 32ZM20 31C20 22 44 22 44 31C44 40 20 40 20 31ZM16 28L21 30M48 28L43 30M32 19V25M32 38V44M18 42V48M46 42V48',
  park: 'M28 46H49M18 46V33M13 34C5 28 16 15 19 15C23 15 32 28 24 34M40 41V28M33 39C21 32 35 13 40 12C46 13 58 32 47 39M34 29L40 34L46 25M14 49H35',
  window: 'M17 48L23 14H41L47 48M23 48L40 28M41 48L24 28M26 19H38L39 25H25ZM12 48H52',
  spiral:
    'M19 48L25 16Q31 11 41 13Q37 26 45 48ZM26 21L39 16M24 29L39 22M23 37L40 29M22 45L41 36M30 48L43 42',
  jin: 'M16 47H48M21 47V38H24V30H27V22H30V16H34V22H37V30H40V38H43V47M32 16V8M22 41H42M25 33H39M28 25H36M32 34V47',
  river:
    'M13 29H49M19 29V22H25M43 29V20H47M31 29V16L36 13V29M11 35Q20 32 29 35T47 35M18 40Q27 37 36 40T51 40M24 46Q32 43 40 46',
};
const Stamp = memo(function Stamp({ kind, ink, size }: { kind: string; ink: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Circle cx={32} cy={32} r={30} fill="none" stroke={ink} strokeWidth={2.1} />
      <Circle
        cx={32}
        cy={32}
        r={26.7}
        fill="none"
        stroke={ink}
        strokeWidth={1.6}
        strokeDasharray="1.4 2.4"
      />
      <Path
        d={plates[kind] ?? plates.river}
        fill="none"
        stroke={ink}
        strokeWidth={2.12}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <Path d="M26 52H38L32 55Z" fill={ink} />
    </Svg>
  );
});

export function Journal({ g, s, w, h }: Props) {
  const sights = g.c.sights!;
  const stamps = s.opts.stamps;
  const [picked, set] = useState(
    () => s.sight ?? sights.find((q) => !stamps.includes(q.key)) ?? sights[0],
  );
  const groups = [...new Set(sights.map((q) => q.group))];
  const flight = s.page === 'fly';
  const home = g.c.spots[picked.spot];
  const width = Math.min(897, w - 12);
  const narrow = width < 526;
  const height = Math.min(h - 10, narrow ? 652 : 486);
  const small = height < 405;
  const tiny = height < 295;
  const pad = tiny ? 4 : small ? 6 : 12,
    gap = tiny ? 3 : small ? 5 : 9;
  const row = narrow
    ? height < 605
      ? 73
      : 95
    : Math.max(48, Math.min(168, Math.floor((height - 103 - 2 * pad - gap * 2) / 2)));
  const upright = row >= 112 && width >= 642;
  const box = upright ? Math.min(row - 47, 112) : Math.min(row - 18, Math.max(42, width * 0.082));
  const index = sights.indexOf(picked) + 1;
  const visited = stamps.includes(picked.key);
  const active = s.sight?.key === picked.key;
  const disable = !s.ready || s.editing || s.saving;
  return (
    <View
      style={[StyleSheet.absoluteFill, u.center, { backgroundColor: p.dim }]}
      accessibilityViewIsModal
    >
      <View testID={id('panel-journal')} style={[u.card, { width, height }]}>
        <PostEdge />
        <View style={[u.spread, { height: small ? 46 : 52, paddingLeft: pad + 5, paddingRight: pad }]}>
          <Line size={small ? 17 : 21} style={u.title}>
            浦江观景册
          </Line>
          <Line size={small ? 14 : 16} color={p.red} name="stamp-count">
            纪念章　{stamps.length} / {sights.length}
          </Line>
          <Action
            name="drop-journal"
            icon="close"
            aria="收起观景册"
            tone="paper"
            onPress={() => g.close()}
          />
        </View>
        <ScrollView
          style={u.fill}
          contentContainerStyle={{ padding: pad, gap: gap + 2, flexDirection: narrow ? 'column' : 'row' }}
        >
          <View style={{ width: narrow ? '100%' : '54%', gap }}>
            <View style={[u.row, { gap }]}>
              {groups.map((group, i) => (
                <Action
                  name={'area-' + i}
                  key={group}
                  title={group}
                  size={small ? 13 : 14}
                  selected={group === picked.group}
                  tone={group === picked.group ? 'ink' : 'paper'}
                  style={u.fill}
                  onPress={() => {
                    if (group === picked.group) return;
                    const options = sights.filter((q) => q.group === group);
                    set(options.find((q) => !stamps.includes(q.key)) ?? options[0]);
                  }}
                />
              ))}
            </View>
            <View style={[u.row, { justifyContent: 'space-between', rowGap: gap, flexWrap: 'wrap' }]}>
              {sights
                .filter((q) => q.group === picked.group)
                .map((q) => {
                  const found = stamps.includes(q.key),
                    on = q === picked;
                  return (
                    <Pressable
                      key={q.key}
                      testID={id('sight-' + q.key)}
                      onPress={() => set(q)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={q.name + (found ? '，已盖章' : '，未到访')}
                      style={({ pressed }) => [
                        u.center,
                        {
                          height: row,
                          width: '49%',
                          gap: upright ? 3 : 5,
                          flexDirection: upright ? 'column' : 'row',
                          paddingHorizontal: 4,
                          borderWidth: 2,
                          borderRadius: 11,
                          borderColor: on ? p.seal : p.shade,
                          backgroundColor: on ? p.white : p.light,
                        },
                        pressed && u.down,
                      ]}
                    >
                      <View style={{ transform: [{ rotate: found ? '-9deg' : '0deg' }] }}>
                        <Stamp kind={q.key} ink={found ? p.seal : p.fold} size={box} />
                      </View>
                      <View
                        style={{ alignItems: upright ? 'center' : 'flex-start', gap: 1, flexShrink: 1 }}
                      >
                        <Line color={p.ink} size={small || width < 650 ? 12 : 15}>
                          {q.name}
                        </Line>
                        <Line color={found ? p.red : p.navy} size={11}>
                          {found ? '已盖章' : '未到访'}
                        </Line>
                      </View>
                    </Pressable>
                  );
                })}
            </View>
          </View>
          <View
            style={[
              u.info,
              !narrow && u.fill,
              {
                padding: tiny ? 4 : small ? 9 : 14,
                gap: tiny ? 3 : gap + 1,
                justifyContent: 'space-between',
              },
            ]}
          >
            <View style={[u.row, { gap: 6 }]}>
              {!small && width >= 729 && (
                <View style={{ transform: [{ rotate: '-9deg' }] }}>
                  <Stamp
                    kind={picked.key}
                    size={Math.min(77, height * 0.14)}
                    ink={visited ? p.seal : p.blue}
                  />
                </View>
              )}
              <View style={[u.fill, { gap: 4 }]}>
                <Line style={u.title} color={p.ink} size={tiny ? 15 : small ? 17 : 21} name="sight-title">
                  {String(index).padStart(2, '0')}　{picked.name}
                </Line>
                <Line color={p.jade} size={small ? 12 : 14} name="sight-alt">
                  高度 {picked.point[1]} m · {picked.radius} m 内盖章
                </Line>
              </View>
            </View>
            {(flight || height >= (s.sight ? 265 : 245)) && (
              <Text
                style={[u.body, { fontSize: small ? 13 : 15, lineHeight: tiny ? 16 : small ? 19 : 23 }]}
              >
                {picked.note}
              </Text>
            )}
            {!small && (narrow ? height >= 600 : height >= 440 || width >= 790) && (
              <Text style={[u.body, { fontSize: 13, lineHeight: 18 }]}>
                漫游中经过就能盖章，保存在本机。导航只标方向，途中留意楼宇。
              </Text>
            )}
            {!!s.sight && (
              <Line size={12} color={p.red} name="sight-current">
                正在导航 · {s.sight.name}
              </Line>
            )}
            <View style={{ gap }}>
              {!flight && (
                <Action
                  name="depart"
                  title={'从' + home[0] + '放飞'}
                  size={small ? 13 : 15}
                  icon="paper-plane"
                  tone="seal"
                  disabled={disable}
                  onPress={() => g.navigate(picked.key, true)}
                />
              )}
              <View style={[u.row, { gap }]}>
                {!active && (
                  <Action
                    name="guide"
                    title={flight ? '从当前位置导航' : '仅设置目标'}
                    tone={flight ? 'seal' : 'ink'}
                    style={u.fill}
                    size={small ? 13 : 14}
                    onPress={() => g.navigate(picked.key)}
                  />
                )}
                {!!s.sight && (
                  <Action
                    name="unguided"
                    title="取消导航"
                    style={u.fill}
                    size={small ? 13 : 14}
                    tone="paper"
                    onPress={() => g.navigate()}
                  />
                )}
              </View>
            </View>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}
