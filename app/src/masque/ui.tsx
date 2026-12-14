import React, { type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View,
  type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Path } from 'react-native-svg';
import { masqueColors as p } from '../theme';
import { useStage } from './director';

export const serif = Platform.select({
  web: '"Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", Georgia, serif', android: 'serif', default: 'Georgia',
});
export const ui = StyleSheet.create({
  fill: { flex: 1, minHeight: 0, minWidth: 0 },
  center: { justifyContent: 'center', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  veil: { ...StyleSheet.absoluteFill, backgroundColor: p.veil, justifyContent: 'center', alignItems: 'center' },
  panel: { backgroundColor: p.night, borderColor: p.brass, borderWidth: 1.5, borderRadius: 17,
    maxWidth: '96%', maxHeight: '95%', overflow: 'hidden' },
  heading: { fontFamily: serif, color: p.gold, fontWeight: '900' },
  outline: { borderWidth: 1, borderColor: p.brass, borderRadius: 11, backgroundColor: p.rail },
  slot: { borderRadius: 10, backgroundColor: p.ink, paddingHorizontal: 11, paddingVertical: 8, gap: 4 },
  sub: { color: p.pale, fontWeight: '600' },
  brass: { color: p.gold, fontWeight: '800' },
  paragraph: { fontSize: 15, color: p.ivory, lineHeight: 23 },
  line: { color: p.ivory, fontWeight: '700', fontVariant: ['tabular-nums'], includeFontPadding: false },
  button: { minWidth: 44, minHeight: 44, flexDirection: 'row', justifyContent: 'center',
    alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 10, borderBottomWidth: 3 },
  down: { transform: [{ translateY: 1 }], opacity: .78 },
  off: { opacity: .47 },
});

export type Icon = React.ComponentProps<typeof Ionicons>['name'];

export function Line({ children, size = 14, color = p.ivory, style, id, label }: {
  children: ReactNode; size?: number; color?: string; style?: StyleProp<TextStyle>; id?: string; label?: string;
}) {
  return <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.7} maxFontSizeMultiplier={1.12}
    testID={id} accessibilityLabel={label} style={[ui.line, { color, fontSize: size }, style]}>{children}</Text>;
}

const palettes = {
  gold: [p.gold, p.ink, p.copper], dark: [p.ink, p.ivory, p.dim], mint: [p.mint, p.ink, p.clover],
  wine: [p.berry, p.ivory, p.pink], teal: [p.sea, p.ivory, p.mint], plain: ['transparent', p.ivory, 'transparent'],
} as const;
type ButtonProps = {
  text?: string; label?: string; icon?: Icon; tone?: keyof typeof palettes; onPress: () => void;
  disabled?: boolean; size?: number; style?: StyleProp<ViewStyle>; id?: string; children?: ReactNode;
};

export function Button({ text, label, icon, tone = 'dark', onPress, disabled, size = 15,
  id, style, children }: ButtonProps) {
  const [backgroundColor, color, borderColor] = palettes[tone];
  return <Pressable testID={id} accessibilityRole="button" accessibilityLabel={label ?? text}
    accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [ui.button, { backgroundColor, borderColor, paddingHorizontal: text ? 11 : 3 },
      style, pressed && ui.down, disabled && ui.off]}>
    {icon && <Ionicons name={icon} color={color} size={Math.round(size * (text ? 1.13 : 1.43))} />}
    {text && <Line size={size} color={color} style={{ flexShrink: 1, fontWeight: '800' }}>{text}</Line>}
    {children}
  </Pressable>;
}

export function Star({ size = 16, color = p.gold }: { size?: number; color?: string }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M12 0L14 9L20 4L16 10L24 12L16 14L20 20L14 16L12 24L10 16L4 20L8 14L0 12L8 10L4 4L10 9Z" fill={color}/>
  </Svg>;
}

export function Coin({ size = 18 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 28 28">
    <Circle cx={14} cy={15} r={13} fill={p.copper} />
    <Circle cx={14} cy={13} r={12} fill={p.gold} stroke={p.ivory}/>
    <Circle cx={14} cy={13} r={9} fill={p.brass} stroke={p.copper}/>
    <Path d="M14 5L16.4 11L22 13L16.4 15L14 21L11.6 15L6 13L11.6 11Z" fill={p.paper} />
  </Svg>;
}

export function Badge({ text, color = p.gold }: { text: string; color?: string }) {
  return <View style={{ backgroundColor: p.ink, borderColor: color, borderWidth: 1, paddingHorizontal: 7,
    paddingVertical: 2, borderRadius: 5, alignSelf: 'center' }}><Line size={12} color={color}>{text}</Line></View>;
}

export function Sheet({ title, children, wide = false, actions, full = false, back }: {
  title: string; children: ReactNode; wide?: boolean; actions?: ReactNode; full?: boolean; back?: () => void;
}) {
  const { shape: { w, h, u }, close, stack } = useStage();
  return <View style={ui.veil} accessibilityViewIsModal>
    <Pressable style={StyleSheet.absoluteFill} onPress={back ?? close} accessibilityLabel="收起" />
    <View style={[ui.panel, { width: Math.min(w - 18, u(wide ? 760 : 480, wide ? 565 : 440)),
      height: full ? h - 16 : undefined }]}>
      <View style={[ui.between, { height: u(50, 44), paddingLeft: 15, paddingRight: 4,
        backgroundColor: p.ink, borderBottomWidth: 1, borderColor: p.felt }]}>
        <View style={[ui.row, ui.fill, { gap: 9 }]}>
          <Star /><Line size={u(19, 17)} color={p.gold} style={[ui.heading, { flexShrink: 1 }]}>{title}</Line>
        </View>
        <Button id="masque-close" label="关闭面板" tone="plain" icon={stack.length > 1 ? 'arrow-back' : 'close'}
          onPress={back ?? close} />
      </View>
      <ScrollView style={{ flexShrink: 1, minHeight: 0 }} contentContainerStyle={{ gap: u(12, 8), padding: u(16, 11) }}
        keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator>
        {children}
      </ScrollView>
      {!!actions && <View style={[ui.row, { backgroundColor: p.ink, paddingVertical: 7, paddingHorizontal: 10,
        justifyContent: 'center', gap: 8 }]}>{actions}</View>}
    </View>
  </View>;
}

export function Note({ title, text, color = p.gold }: { title: string; text: string; color?: string }) {
  return <View style={{ gap: 4 }}>
    <Text style={[ui.brass, { color, fontSize: 16 }]}>{title}</Text>
    <Text style={ui.paragraph}>{text}</Text>
  </View>;
}
