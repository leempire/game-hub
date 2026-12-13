import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View, type GestureResponderEvent, type ViewProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useWebHeldKeys } from './backGuard';
import type { Aim, Battle } from './starfall';
import { changedContacts, createBattleInput, createBattlePads, type Control } from './starfallInput';
import { PadContext } from './StarfallTouch';
import { Dial } from './StarfallDial';
import { SkillSigil } from './StarfallField';
import { starfallColors as c } from './theme';

export type Send = (op: string, index?: number, data?: Record<string, unknown>) => void;
type Props = {
  game: Battle; enabled: boolean; aim: Aim|null; setAim: (aim: Aim|null) => void;
  children?: React.ReactNode; overlay?: React.ReactNode;
  move: (x: number, y: number) => void; act: Send; feedback: (text: string) => void;
};

function useInputs({ game, enabled, move, act, setAim, feedback }: Props) {
  const [input] = useState(createBattleInput);
  const [pads] = useState(createBattlePads);
  const [knob, setKnob] = useState([0, 0]);
  const last = useRef([0, 0]);
  const origin = useRef([0, 0]);
  const root = useRef<View>(null);
  const me = game.players.find(p => p.id === game.you)!;
  const update = useCallback(() => {
    const [x, y] = input.direction();
    if (x !== last.current[0] || y !== last.current[1]) {
      last.current = [x, y];
      setKnob([x, y]);
      move(x, y);
    }
    setAim(input.aim());
  }, [input, move, setAim]);
  const stop = useCallback(() => {
    input.clear();
    pads.clear();
    update();
  }, [input, pads, update]);
  useEffect(() => {
    if (!enabled) stop();
    const timer = setInterval(() => {
      const [x, y] = last.current;
      if (x || y) move(x, y);
    }, 180);
    const sub = AppState.addEventListener('change', state => { if (state !== 'active') stop(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [enabled, move, stop]);

  function available(control: Control) {
    if (!enabled) return false;
    if (typeof control === 'number' && me.cd[control]) {
      feedback('冷却中 · ' + (me.cd[control]/10).toFixed(1) + ' 秒');
      return false;
    }
    return true;
  }
  function activate(control: Control, dx = 0, dy = 0) {
    if (!available(control)) return;
    if (control === 'auto') act('auto');
    if (typeof control === 'number') act('skill', control, dx || dy ? {dx, dy} : undefined);
  }
  useWebHeldKeys((key, repeat) => {
    if (input.keyboard(key, true)) {
      if (!repeat) update();
      return true;
    }
    const index = ['j', 'k', 'l'].indexOf(key);
    if (index < 0) return false;
    if (!repeat) activate(index);
    return true;
  }, key => { if (input.keyboard(key, false)) update(); }, stop, enabled, true);

  function begin(id: string, x: number, y: number, control?: Control) {
    if (control == null || !available(control)) return false;
    if (!input.begin(id, control, x, y)) return false;
    update();
    return true;
  }
  function end(id: string, cancelled: boolean) {
    const contact = input.end(id);
    if (!contact) return;
    if (!cancelled && !contact.cancel) activate(contact.control, contact.dx, contact.dy);
    update();
  }
  function native(kind: 'start'|'move'|'end'|'cancel', event: GestureResponderEvent) {
    for (const { id, x, y } of changedContacts(event.nativeEvent)) {
      if (kind === 'start') {
        const control = input.hit(x-origin.current[0], y-origin.current[1]);
        const pad = pads.hit(x, y, control == null ? 0 : 3);
        if (pad) pads.begin(id,pad,x,y);
        else begin(id,x,y,control);
      } else if (kind === 'move') {
        if (!pads.move(id,x,y) && input.move(id,x,y)) update();
      } else if (!pads.end(id,kind === 'cancel',x,y)) {
        if (kind === 'end') input.move(id, x, y);
        end(id, kind === 'cancel');
      }
    }
  }
  const surface: ViewProps = Platform.OS === 'web' ? {} : {
    onLayout: () => {
      stop();
      pads.measure();
      root.current?.measure((_x, _y, _w, _h, x, y) => { origin.current = [x,y]; });
    },
    onTouchStart: event => native('start', event), onTouchMove: event => native('move', event),
    onTouchEnd: event => native('end', event), onTouchCancel: event => native('cancel', event),
  };
  function bind(control: Control): ViewProps {
    if (Platform.OS !== 'web') return {
      onLayout: event => { input.bounds.set(control, event.nativeEvent.layout); },
      onAccessibilityTap: () => activate(control),
    };
    return {
      onPointerDown: e => {
        const {pointerId, pageX, pageY} = e.nativeEvent;
        if (begin(String(pointerId), pageX, pageY, control)) {
          (e.currentTarget as unknown as HTMLElement).setPointerCapture(pointerId);
        }
      },
      onPointerMove: e => {
        const {pointerId, pageX, pageY} = e.nativeEvent;
        if (input.move(String(pointerId), pageX, pageY)) update();
      },
      onPointerUp: e => {
        const {pointerId, pageX, pageY} = e.nativeEvent;
        input.move(String(pointerId), pageX, pageY);
        end(String(pointerId), false);
      },
      onPointerCancel: e => end(String(e.nativeEvent.pointerId), true),
    };
  }
  return {root, surface, bind, knob, me, pads};
}

export function Controls(props: Props) {
  const {game, enabled, aim} = props;
  const {root, surface, bind, knob, me, pads} = useInputs(props);
  const heroId = game.units.find(u => u[0] === 'h'+game.you)![7];
  const hero = game.heroes[heroId];
  // Android resets all touches when the first target unmounts. Keep that target stable,
  // even if the quick-buy card disappears while a second finger remains on the stick.
  return <View ref={root} collapsable={false} style={StyleSheet.absoluteFill}
    pointerEvents={Platform.OS === 'web' ? 'box-none' : 'box-only'} {...surface}>
    {props.children && <PadContext.Provider value={pads}>{props.children}</PadContext.Provider>}
    <View testID="starfall-stick" style={s.stick} accessibilityLabel="拖动移动" {...bind('stick')}>
      <Dial id="stick" hero={heroId} stick/>
      <View pointerEvents="none" style={[s.knob, { transform: [{ translateX: knob[0]*31 }, { translateY: knob[1]*31 }] }]}>
        <Dial id="knob" hero={heroId}/>
        <Ionicons name="move" color={c.pearl} size={23}/>
      </View>
    </View>
    {hero.skills.map((skill,i) => <View key={skill} accessibilityRole="button" testID={'skill-'+i}
      accessibilityLabel={skill} accessibilityState={{disabled:!enabled || !!me.cd[i]}} {...bind(i)}
      style={[s.skill, { right: [118,84,14][i], bottom: [9,68,92][i],
        borderColor: [c.steel,c.mint,c.gold][i],opacity:me.cd[i] ? .78 : 1,
        transform:[{scale:aim?.skill === i ? 1.1 : 1}] }]}>
      <Dial id={'cast'+i} hero={heroId} ultimate={i===2} cooldown={me.cd[i]/(me.cd_max?.[i] || hero.casts?.[i].cd || me.cd[i] || 1)}/>
      <View pointerEvents="none" style={{ alignItems:'center' }}>
        <SkillSigil hero={heroId} index={i}/>
        <Text style={s.skillText}>{me.cd[i] ? (me.cd[i]/10).toFixed(1) : skill}</Text>
      </View>
    </View>)}
    <View style={[s.skill, s.attack]} accessibilityRole="button" testID="starfall-auto"
      accessibilityLabel={me.auto ? '关闭自动普攻' : '开启自动普攻'} {...bind('auto')}>
      <Dial id="attack" hero={heroId} ultimate={me.auto}/>
      <View pointerEvents="none" style={{alignItems: 'center'}}>
        <Ionicons name="locate" size={29} color={me.auto ? c.gold : c.steel}/>
        <Text style={s.skillText}>{me.auto ? '自动普攻' : '普攻已关'}</Text>
      </View>
    </View>
    {props.overlay && <PadContext.Provider value={pads}>{props.overlay}</PadContext.Provider>}
  </View>;
}

const noScroll = Platform.OS === 'web' ? {touchAction: 'none' as const, userSelect: 'none' as const} : {};
const s = StyleSheet.create({
  skillText: { color:c.pearl,fontWeight:'800',fontSize:12,textShadowColor:c.ink,textShadowRadius:3,textShadowOffset:{width:0,height:1} },
  stick: { position: 'absolute', bottom: 12, left: 12, width: 112, height: 112, borderRadius: 56, backgroundColor: c.glass,
    borderColor: c.steel, borderWidth: 2, alignItems: 'center', justifyContent: 'center', ...noScroll },
  knob: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderColor: c.steel, borderWidth: 2,
    borderRadius: 24, backgroundColor: c.glass },
  skill: { position: 'absolute', ...noScroll, width: 59, height: 59, borderRadius: 30, backgroundColor: c.panel, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center' },
  attack: { right: 9, bottom: 8, borderColor: c.gold, width: 78, height: 78, borderRadius: 39 },
});
