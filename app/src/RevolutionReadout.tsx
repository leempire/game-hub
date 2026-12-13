import React, { useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { fittedSize } from './revolutionNumbers';
import { fontSize, revolutionColors as c } from './theme';

// The cell owns the line box. A new digit can affect the glyphs but never move a neighbour.
// Web doesn't implement adjustsFontSizeToFit, so both renderers share a conservative width estimate.
export const Readout = React.memo(function Readout({ text, style, size = fontSize.sm, height = 21, color = c.ink, align = 'left',
  testID, bold = true, label }: {
  text: string; style?: StyleProp<ViewStyle>; size?: number; height?: number; color?: string;
  align?: 'left' | 'right' | 'center'; testID?: string; bold?: boolean; label?: string;
}) {
  const [width, setWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const font = fittedSize(text, width, Math.min(size * fontScale, height * 0.8));
  return <View style={[s.box, style, { height }]} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
    <Text testID={testID} allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={label}
      style={[s.reading, { color, fontSize: font, fontWeight: bold ? '700' : '400', textAlign: align }]}>
      {text}
    </Text>
  </View>;
});

const s = StyleSheet.create({
  box: { minWidth: 0, justifyContent: 'center', alignSelf: 'stretch' },
  reading: { fontVariant: ['tabular-nums'], includeFontPadding: false },
});
