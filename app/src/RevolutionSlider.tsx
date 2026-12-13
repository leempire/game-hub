import React, { useState } from 'react';
import { Platform, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { percentage, sliderStep } from './revolutionNumbers';
import { radius, revolutionColors as c } from './theme';

const inset = 12;
const label = '占最多可用次数的比例';

export function RevolutionSlider({ value, accent, onChange, disabled }: {
  value: number; accent: string; onChange: (step: number) => void; disabled: boolean;
}) {
  const [width, setWidth] = useState(0);
  const [focus, setFocus] = useState(false);
  const progress = (value / 10 + '%') as `${number}%`;
  const move = (e: GestureResponderEvent) => {
    if (!disabled && width > inset * 2) onChange(sliderStep(e.nativeEvent.locationX, width, inset));
  };
  const track = <View pointerEvents="none" style={[s.track, disabled && s.dim]}>
    <View style={[s.fill, { width: progress, backgroundColor: accent }]} />
    {[0, 25, 50, 75, 100].map(p => <View key={p}
      style={[s.tick, { left: `${p}%`, backgroundColor: p * 10 <= value ? c.deep : c.edge }]} />)}
    <View style={[s.thumb, { left: progress, borderColor: focus ? c.ink : c.night, backgroundColor: accent }]}>
      <View style={s.dot} />
    </View>
  </View>;
  if (Platform.OS === 'web') {
    return <View style={s.hit}>
      {track}
      <input type="range" data-testid="evo-slider" min={0} max={1000} step={1} value={value}
        aria-label={label} aria-valuetext={percentage(value)} disabled={disabled}
        onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        onChange={e => onChange(Number(e.currentTarget.value))}
        style={{ position: 'absolute', margin: 0, inset: 0, height: '100%', width: '100%',
          cursor: disabled ? 'default' : 'pointer', touchAction: 'pan-y', opacity: 0 }} />
    </View>;
  }
  return <View style={s.hit} onLayout={e => setWidth(e.nativeEvent.layout.width)} testID="evo-slider"
    onStartShouldSetResponder={() => !disabled} onResponderGrant={move} onResponderMove={move}
    onResponderRelease={move} onResponderTerminationRequest={() => false}
    accessibilityRole="adjustable" accessible accessibilityState={{ disabled }} accessibilityLabel={label}
    accessibilityValue={{ min: 0, max: 1000, now: value, text: percentage(value) }}
    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
    onAccessibilityAction={e => {
      if (!disabled) onChange(Math.max(0, Math.min(1000, value + (e.nativeEvent.actionName === 'increment' ? 10 : -10))));
    }}>{track}</View>;
}

const s = StyleSheet.create({
  hit: { height: 44, paddingHorizontal: inset, justifyContent: 'center' },
  track: { height: 7, borderRadius: radius.full, justifyContent: 'center', backgroundColor: c.rail },
  fill: { height: 7, borderRadius: radius.full },
  tick: { position: 'absolute', width: 3, height: 3, borderRadius: 2, marginLeft: -1.5 },
  thumb: { position: 'absolute', width: 24, height: 24, marginLeft: -12, borderRadius: radius.full,
    borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: radius.full, backgroundColor: c.night },
  dim: { opacity: 0.5 },
});
