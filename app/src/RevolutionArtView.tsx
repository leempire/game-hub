import React, { memo, useEffect, useId, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg';
import { art } from './revolutionArt';
import { revolutionColors as c } from './theme';

export function palette(panel: string) {
  return c.systems[panel as keyof typeof c.systems] ?? c.systems.items;
}

export const Illustration = memo(function Illustration({ name, size }: { name: string; size: number }) {
  const { source, column, row } = art[name] ?? art.particle;
  return <View pointerEvents="none" style={{ width: size, height: size, overflow: 'hidden' }}>
    <Image source={source} resizeMode="stretch" fadeDuration={0} accessible={false}
      style={{ position: 'absolute', width: size * 4, height: size * 4, left: -column * size, top: -row * size }} />
  </View>;
});

// The only continuous animation. Run on the native driver and honour the system motion preference.
const Orbit = memo(function Orbit({ size, color }: { size: number; color: string }) {
  const [angle] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(angle, { toValue: 1, easing: Easing.linear,
      duration: 36000, useNativeDriver: true, isInteraction: false }));
    let live = true;
    const update = (reduce: boolean) => {
      if (!live) return;
      if (reduce) loop.stop();
      else { loop.reset(); loop.start(); }
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(update);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    return () => { live = false; loop.stop(); listener?.remove(); };
  }, [angle]);
  return <Animated.View testID="evo-orbit" pointerEvents="none" style={[StyleSheet.absoluteFill, {
    transform: [{ rotate: angle.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
  }]}>
    <Svg width={size} height={size} viewBox="0 0 128 128">
      <Circle cx={64} cy={64} r={53} stroke={color} strokeOpacity={0.48} strokeWidth={0.7} fill="none" />
      <Circle cx={64} cy={64} r={61} stroke={color} opacity={0.6} strokeWidth={2} strokeDasharray="1,5" fill="none" />
      {[0, 120, 240].map(deg => <G key={deg} rotation={deg} origin="64,64">
        <Path d="M 23 23 A 58 58 0 0 1 64 6" stroke={color} strokeWidth={1.6} fill="none" />
        <Path d="M64 2 L68 6 L64 10 L60 6 Z" fill={color} />
      </G>)}
    </Svg>
  </Animated.View>;
});

export const Core = memo(function Core({ name, size, panel, rotate }: {
  name: string; size: number; panel: string; rotate?: boolean;
}) {
  const { accent } = palette(panel);
  const id = 'core' + useId().replace(/[^a-z0-9]/gi, '');
  return <View pointerEvents="none" style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <Svg style={StyleSheet.absoluteFill} width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor={accent} stopOpacity={0.58} />
          <Stop offset=".69" stopColor={accent} stopOpacity={0.22} />
          <Stop offset="1" stopColor={accent} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={50} cy={50} r={50} fill={'url(#'+id+')'} />
      <Path d="M8 45 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2Z M87 18 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2Z"
        fill={c.ink} opacity={0.88} />
      <Circle cx={24} cy={17} r={1.2} fill={accent} />
      <Circle cx={79} cy={82} r={1.8} fill={c.gold} />
    </Svg>
    {rotate && <Orbit size={size} color={accent} />}
    <Illustration name={name} size={Math.round(size * (rotate ? .77 : .87))} />
  </View>;
});
