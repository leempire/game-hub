import React, { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { Platform, View, type ViewProps } from 'react-native';
import type { createBattlePads, Pad } from './starfallInput';

export const PadContext = createContext<ReturnType<typeof createBattlePads> | null>(null);

type Props = ViewProps & {
  disabled?: boolean;
  priority?: number;
  press?: Pad['press'];
  drag?: Pad['drag'];
};

/** All non-skill battlefield targets. The shop stays in the same window as the joystick. */
export function BattlePad({ priority=3, disabled, press, drag, style, ...props }: Props) {
  const layer = useContext(PadContext)!;
  const ref = useRef<View>(null);
  const callbacks = useRef({press, drag, disabled});
  const [active, setActive] = useState(false);
  const [pad] = useState<Pad>(() => ({
    priority,
    measure(set) {
      if (Platform.OS !== 'web') ref.current?.measure((_x,_y,width,height,x,y) => {
        set({x,y,width,height});
      });
    },
    highlight: press && priority > 1 ? setActive : undefined,
    press: (x,y) => { if (!callbacks.current.disabled) callbacks.current.press?.(x,y); },
    drag: drag ? point => callbacks.current.drag?.(point) : undefined,
  }));
  useLayoutEffect(() => { callbacks.current = {press,drag,disabled}; });
  useLayoutEffect(() => layer.register(pad), [layer,pad]);

  const activate = () => { if (!disabled) press?.(0,0); };
  const web: ViewProps = Platform.OS !== 'web' ? {} : {
    onPointerDown(e) {
      const {pointerId,clientX,clientY,button} = e.nativeEvent;
      if (button !== 0) return;
      const element = e.currentTarget as unknown as HTMLElement;
      const {x,y,width,height} = element.getBoundingClientRect();
      if (layer.begin(String(pointerId),pad,clientX,clientY,{x,y,width,height})) element.setPointerCapture(pointerId);
    },
    onPointerMove(e) {
      const {pointerId,clientX,clientY} = e.nativeEvent;
      layer.move(String(pointerId),clientX,clientY);
    },
    onPointerUp(e) {
      const {pointerId,clientX,clientY} = e.nativeEvent;
      layer.end(String(pointerId),false,clientX,clientY);
    },
    onPointerCancel: e => { layer.end(String(e.nativeEvent.pointerId),true); },
    // Synthesized touch clicks only fire for the first pointer. Use them for keyboard/AT only.
    ...(!press ? {} : {
      tabIndex: disabled ? -1 as const : 0 as const,
      onClick: (e: React.MouseEvent) => { if (e.detail === 0) activate(); },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!e.repeat) activate();
        }
      },
    }),
  };
  const webStyle = {touchAction:'none',userSelect:'none',cursor:press && !disabled ? 'pointer' : 'auto'} as const;
  return <View ref={ref} collapsable={false} onLayout={() => layer.measurePad(pad)}
    accessibilityRole={press ? 'button' : undefined} accessibilityState={{disabled:!!disabled}}
    onAccessibilityTap={press ? activate : undefined} {...props} {...web}
    style={[style, Platform.OS === 'web' && webStyle,
      active && !disabled && {opacity:.74}]}/>;
}

/** 只在所有按钮均由 BattlePad 处理的控制层启用。 */
export function usePadTouchSurface(pointerOnly = false) {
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
  return surface;
}
