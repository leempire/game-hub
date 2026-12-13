import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import * as input from '../app/src/starfallInput.ts';

const require = createRequire(new URL('../app/package.json', import.meta.url));
const React = require('react'), ts = require('typescript');

test('capture is per finger even when crossing the other controls or a duplicate arrives', () => {
  const c = input.createBattleInput();
  assert.ok(c.begin('1', 'stick', 0, 0));
  assert.ok(!c.begin('1', 2, 100, 0));
  assert.ok(!c.begin('2', 'stick', 100, 0));
  c.move('1', 82, 0);
  c.begin('3', 2, 82, 0);
  c.move('3', -82, 0);
  assert.deepEqual(c.direction(), [1,0]);
  assert.equal(c.aim().cancel, true);
  c.end('3');
  c.end('2');
  assert.deepEqual(c.direction(), [1,0]);
  c.clear();
  assert.deepEqual(c.direction(), [0,0]);
});

test('keyboard direction survives skill, joystick and opposite keys', () => {
  const c = input.createBattleInput();
  c.keyboard('w', true);
  c.keyboard('arrowdown', true);
  assert.deepEqual(c.direction(), [0,0]);
  c.keyboard('arrowdown', false);
  c.begin('7', 'stick', 40, 40);
  c.move('7', 8, 40);
  c.begin('9', 1, 90, 90);
  c.end('7');
  assert.equal(c.aim().skill, 1);
  c.end('9');
  assert.deepEqual(c.direction(), [0,-1]);
  c.keyboard('d', true);
  assert.ok(Math.abs(Math.hypot(...c.direction()) - 1) < 0.00001);
});

// Exercise the real Android event handlers with React Native's first target and
// changedTouches (including a batched move), using a nonzero safe area offset.
function android() {
  const out = {}, packets = [], moves = [], aims = [], cleanups = [];
  let onBackground;
  const pads = input.createBattlePads();
  const modules = {
    react: {...React, useState: callback => [typeof callback === 'function' ? callback() : callback, () => {}],
      useRef: value => ({current:value}), useCallback: f => f, useEffect: f => cleanups.push(f())},
    'react-native': {View:'view', Text:'text', Platform:{OS:'android'}, StyleSheet:{create:v=>v},
      AppState:{addEventListener:(_, callback) => { onBackground=callback; return {remove(){}}; }}},
    '@expo/vector-icons':{Ionicons:'icon'}, './StarfallDial':{Dial:'dial'}, './StarfallField':{SkillSigil:'sigil'},
    './backGuard':{useWebHeldKeys(){}}, './starfallInput':{...input, createBattlePads:()=>pads}, './theme':{starfallColors:{}},
  };
  const source = readFileSync(new URL('../app/src/StarfallControls.tsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,
    jsx:ts.JsxEmit.React,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText;
  runInNewContext(compiled, {require:name=>modules[name], exports:out, setInterval:()=>1, clearInterval(){}});
  const game = {players:[{id:4, cd:[0,0,0]}], you:4, heroes:[{skills:['一','二','三']}],
    units:[['h4', 'hero',0,0,0,1,1,0]]};
  const surface = out.Controls({game, enabled:true, move:(...args)=>moves.push(args), act:(...args)=>packets.push(args),
    setAim:v=>aims.push(v), feedback(){}});
  surface.props.ref.current = {measure:f=>f(0,0,400,800,20,40)};
  surface.props.onLayout();
  const nodes = React.Children.toArray(surface.props.children);
  for (const [i,node] of nodes.entries()) {
    node.props.onLayout({nativeEvent:{layout:{x:10+i*72,y:680,width:65,height:65}}});
  }
  const event = (kind, ...touches) => {
    surface.props['onTouch'+kind]({nativeEvent:{identifier:888, target:'first', changedTouches:
      touches.map(([identifier,x,y=747]) => ({identifier,pageX:x,pageY:y}))}});
  };
  return {pads,packets,moves,aims,event,background:()=>onBackground('background'),exit:()=>cleanups.forEach(f=>f?.())};
}

test('Android batched events release a skill while walking, then a second aimed skill after stopping', () => {
  const {event,moves,packets,aims,exit} = android();
  event('Start',[35,42]);
  event('Move',[35,78]);
  event('Start',[0,193]);
  event('Start',[8,247]);
  event('Move',[8,211],[35,78],[0,193]);
  event('End',[0,193]);
  assert.deepEqual(packets[0],['skill',1,undefined]);
  assert.deepEqual(moves.at(-1),[1,0]);
  assert.equal(aims.at(-1).skill,2);
  event('End',[35,78]);
  assert.deepEqual(moves.at(-1),[0,0]);
  event('End',[8,207]);
  assert.equal(packets[1][1],2);
  assert.equal(packets[1][2].dx,-1);
  assert.equal(aims.at(-1),null);
  exit();
});

test('Android starting on a skill, moving, cancelling and backgrounding never fires stale casts', () => {
  const {event,moves,packets,aims,exit,background} = android();
  event('Start',[3,123]);
  event('Start',[30,52]);
  event('Move',[30,52,700]);
  event('Cancel',[3,123]);
  assert.deepEqual(moves.at(-1),[0,-1]);
  event('Start',[5,255]);
  background();
  event('End',[5,255],[30,52]);
  assert.deepEqual(moves.at(-1),[0,0]);
  assert.equal(aims.at(-1),null);
  assert.equal(packets.length,0);
  exit();
});

test('Android shop and map keep independent targets while walking or releasing another finger', () => {
  const {pads,event,moves,packets,exit,background} = android();
  const actions = [], peek = [];
  const register = (x,y,priority,props) => pads.register({
    priority, measure: set => set({x,y,width:64,height:60}), ...props,
  });
  register(84,84,1,{drag:point => peek.push(point)});
  register(180,710,1,{press:()=>actions.push('map')});
  register(180,710,4,{});
  const order = register(180,710,5,{press:()=>actions.push('buy')});
  register(278,160,5,{press:()=>actions.push('second')});
  event('Start',[22,47]);
  event('Move',[22,87]);
  event('Start',[4,190],[5,298,199]);
  event('End',[5,298,199],[4,190]);
  assert.deepEqual(actions,['second','buy']);
  assert.deepEqual(moves,[[1,0]]);
  assert.deepEqual(packets,[]);
  event('Start',[1,190]);
  order(); // purchase re-render replaced this card under a finger
  register(180,710,5,{press:()=>actions.push('forge')});
  event('End',[1,190]);
  event('Start',[1,190]);
  event('Move',[1,214],[22,87]);
  event('End',[1,190]);
  event('Start',[1,190]);
  event('Cancel',[1,190]);
  assert.deepEqual(actions,['second','buy']);
  event('Start',[2,107,124]);
  assert.deepEqual(peek.at(-1),[23,40]);
  event('Start',[1,190]);
  event('End',[22,87],[1,190]);
  assert.deepEqual(actions,['second','buy','forge']);
  assert.deepEqual(moves,[[1,0],[0,0]]);
  assert.deepEqual(peek.at(-1),[23,40]);
  event('Start',[3,190]);
  background();
  event('End',[3,190],[2,107,124]);
  assert.equal(peek.at(-1),null);
  assert.deepEqual(actions,['second','buy','forge']);
  exit();
});

test('unmounted and duplicate pads cannot fire through a newer layout', () => {
  const p = input.createBattlePads();
  let done, count = 0;
  const pad = {priority: 4, measure: f => { done = f; }, press:()=>{ count++; }};
  const rect = {x:10,y:20,width:56,height:50};
  p.register(pad)();
  done(rect);
  assert.equal(p.hit(25,35),undefined);
  p.register(pad);
  done(rect);
  assert.equal(p.hit(25,35),pad);
  assert.equal(p.begin('a',pad,25,35),true);
  assert.equal(p.begin('b',pad,25,35),false);
  assert.equal(p.end('b',false,25,35),false);
  p.end('a',false,25,35);
  assert.equal(count,1);
});
