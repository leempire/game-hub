import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ridgeColors as c } from '../theme';
import { Badge, Gradient, Key, s, type Layout } from './ui';
import { clamp } from './world';

export function Trailhead({ state, game, width, height, exit, fullscreen, full, toRoom }: Layout) {
  const tall = height > width,
    short = height < 376;
  const size = clamp(Math.min(width * (tall ? 0.146 : 0.086), height * 0.137), 31, 83);
  const tight = width < 688 || tall;
  const offset = clamp(width * 0.068, 22, 100);
  const { trip: p } = state,
    world = game.v.data;
  const returning = state.revision > 0,
    area = world.places[state.nearest];
  const invite = toRoom && (
    <Key
      icon="people"
      label="结伴徒步"
      small={tight}
      style={{ paddingHorizontal: tight ? 9 : 15 }}
      testID="ridge-party"
      press={() => game.open('companions')}
    />
  );
  return (
    <View testID="ridge-trailhead" style={s.fill}>
      <Gradient vertical={tall} />
      <View style={[s.spread, { paddingHorizontal: 12, paddingTop: short ? 6 : 12 }]}>
        <Key label="游戏库" icon="chevron-back" testID="ridge-back" press={exit} />
        <View style={s.row}>
          <Key
            label={state.options.sound ? '关闭声音' : '开启声音'}
            iconOnly
            icon={state.options.sound ? 'volume-high-outline' : 'volume-mute-outline'}
            press={() => game.option('sound', !state.options.sound)}
          />
          {Platform.OS === 'web' && (
            <Key
              label={full ? '退出全屏' : '横屏全屏'}
              iconOnly
              testID="ridge-fullscreen"
              icon={full ? 'contract' : 'expand'}
              press={fullscreen}
            />
          )}
          <Key
            label="野外指南"
            iconOnly
            testID="ridge-guide"
            icon="help-circle-outline"
            press={() => game.open('guide')}
          />
        </View>
      </View>
      <View
        style={{
          position: 'absolute',
          left: offset,
          right: tall ? 13 : 12,
          bottom: short ? 22 : height * (tall ? 0.084 : 0.14),
          gap: short ? 7 : 13,
        }}
      >
        <View style={s.row}>
          <Badge size={short ? 41 : 53} />
          <View style={{ width: 18, height: 1, backgroundColor: c.gold }} />
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.12}
            style={[s.section, s.textShadow, { letterSpacing: 3 }]}
          >
            {world.name ?? '湖区巡护手记'}
          </Text>
        </View>
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.1}
          style={[a.title, { fontSize: size, lineHeight: size * 1.28, letterSpacing: size * 0.082 }]}
        >
          雾岭行记
        </Text>
        <Text
          numberOfLines={1}
          style={[s.text, s.textShadow, s.digits, { fontSize: short ? 13 : 15 }]}
          maxFontSizeMultiplier={1.09}
        >
          {returning
            ? area.name +
              '   ·   ' +
              p.found.length +
              ' 处足迹   /   ' +
              Object.keys(p.best).length +
              ' 种动物'
            : (world.areas?.find((a) => a.key === world.area)?.note ??
              '走进松林、雪峰和湖岸，记录野生动物。')}
        </Text>
        <View style={[s.row, { marginTop: short ? 5 : 14 }]}>
          <Pressable
            testID="ridge-start"
            accessibilityRole="button"
            accessibilityLabel={returning ? '继续行程' : '开始徒步'}
            onPress={() => game.start()}
            style={({ pressed }) => [
              a.start,
              {
                height: short ? 49 : 56,
                width: tight ? 123 : 175,
                paddingHorizontal: tight ? 12 : 21,
                opacity: pressed ? 0.74 : 1,
              },
            ]}
          >
            <Text style={[a.label, tight && { fontSize: 15, letterSpacing: 0 }]} numberOfLines={1}>
              {returning ? '继续行程' : '开始徒步'}
            </Text>
            <Ionicons name="arrow-forward" size={22} color={c.ink} />
          </Pressable>
          {width >= 470 && invite}
          {!!world.areas?.length && (
            <Key
              icon="earth-outline"
              label="目的地"
              small={tight}
              style={{ paddingHorizontal: tight ? 7 : 15 }}
              testID="ridge-areas"
              press={() => game.open('areas')}
            />
          )}
          <Key iconOnly icon="options-outline" label="设置" press={() => game.open('settings')} />
        </View>
        {width < 470 && <View style={s.row}>{invite}</View>}
      </View>
    </View>
  );
}
const a = StyleSheet.create({
  title: {
    color: c.frost,
    fontWeight: '900',
    textShadowColor: c.shadow,
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 17,
  },
  start: {
    backgroundColor: c.gold,
    borderRadius: 30,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 23,
  },
  label: { color: c.deep, fontWeight: '800', letterSpacing: 2, fontSize: 17 },
});
