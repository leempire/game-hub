import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Platform, StyleSheet, View, type ViewProps, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { BattlePad, PadContext } from './StarfallTouch';
import { createBattlePads, changedContacts } from './starfallInput';
import { ridgeColors as c } from './theme';
import { clamp } from './ridge/world';
const padStyle = { position: 'absolute', touchAction: 'none', userSelect: 'none' } as const;
type Controls = {
  game: {
    move: (x: number, y: number) => void;
    look: (pos: readonly [number, number] | null | undefined, w: number, h: number) => void;
  };
  state: { stick: [number, number]; photo?: boolean };
  width: number;
  height: number;
  prefix: string;
  /** 只含 BattlePad 的控制层可禁用触控兼容点击。含 Pressable 时必须保留点击。 */
  pointerOnly?: boolean;
  children: React.ReactNode;
};
function Stick({ state, game, width, height, prefix }: Controls) {
  const r = clamp(Math.min(width * 0.153, height * 0.166), 49, 79);
  const [x, y] = state.stick;
  return (
    <BattlePad
      testID={prefix + '-stick'}
      accessibilityRole="adjustable"
      accessibilityLabel="拖动摇杆行走"
      style={[
        { position: 'absolute', left: 18, bottom: 17 },
        { width: r * 2, height: r * 2, borderRadius: r, opacity: state.photo ? 0.53 : 1 },
      ]}
      drag={(pos) => game.move(pos ? (pos[0] - r) / (r * 0.694) : 0, pos ? (pos[1] - r) / (r * 0.694) : 0)}
    >
      <Svg pointerEvents="none" width={2 * r} height={2 * r} viewBox="-60 -60 120 120">
        <Circle cx={0} cy={0} r={58} fill={c.thin} stroke={c.rim} strokeWidth={1.4} />
        <Circle cx={0} cy={0} r={39} fill="none" stroke={c.rim} strokeWidth={1.1} strokeDasharray="3 5" />
        {[0, 90, 180, 270].map((a) => (
          <Path
            key={a}
            d="M-4 -46L0 -51L4 -46"
            fill="none"
            stroke={c.line}
            strokeWidth={2}
            strokeLinecap="round"
            transform={'rotate(' + a + ')'}
          />
        ))}
        <Circle cx={x * 37} cy={y * 37} r={20} fill={c.glass} stroke={c.line} strokeWidth={1.8} />
        <Circle cx={x * 37} cy={y * 37} r={13.5} fill={x || y ? c.gold : c.line} />
      </Svg>
    </BattlePad>
  );
}

const fill = StyleSheet.absoluteFill;
// Web 指针捕获或原生多触点只装一层，环视、摇杆和动作能独立抬起。
export function WorldPads(props: Controls) {
  const { game, width, height, prefix, children, pointerOnly } = props;
  const [layer] = useState(createBattlePads);
  useEffect(() => () => layer.clear(), [layer]);
  const surface = useRef<View>(null);
  // 控制层用 Pointer Events 多指操作。移动浏览器在抬手后还会向原坐标补发
  // 鼠标点击，若此时新面板已打开，可能误触购买或带路。仅取消此层的兼容点击。
  useLayoutEffect(() => {
    if (!pointerOnly || Platform.OS !== 'web' || !surface.current) return;
    const node = surface.current as unknown as HTMLElement;
    const contact = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    node.addEventListener('touchstart', contact, { passive: false });
    return () => node.removeEventListener('touchstart', contact);
  }, [pointerOnly]);
  function native(kind: 'start' | 'move' | 'end' | 'cancel', e: GestureResponderEvent) {
    for (const { id, x, y } of changedContacts(e.nativeEvent)) {
      if (kind === 'start') {
        const pad = layer.hit(x, y);
        if (pad) layer.begin(id, pad, x, y);
      } else if (kind === 'move') layer.move(id, x, y);
      else layer.end(id, kind === 'cancel', x, y);
    }
  }
  const events: ViewProps =
    Platform.OS === 'web'
      ? {}
      : {
          onTouchStart: (e) => native('start', e),
          onTouchMove: (e) => native('move', e),
          onTouchEnd: (e) => native('end', e),
          onTouchCancel: (e) => native('cancel', e),
          onLayout: () => {
            layer.clear();
            layer.measure();
          },
        };
  return (
    <PadContext.Provider value={layer}>
      <View ref={surface} style={[fill, Platform.OS === 'web' && padStyle]} testID={prefix + '-play'} {...events}>
        <BattlePad
          priority={0}
          drag={(pos) => game.look(pos, width, height)}
          testID={prefix + '-look'}
          style={fill}
        />
        {children}
        <Stick {...props} />
      </View>
    </PadContext.Provider>
  );
}
