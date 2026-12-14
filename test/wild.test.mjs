import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const ts = createRequire(new URL('../app/package.json', import.meta.url))('typescript');
const modules = new Map();
function load(name) {
  if (modules.has(name)) return modules.get(name);
  const source = readFileSync(new URL('../app/src/' + name + '.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  modules.set(name, exports);
  runInNewContext(js, { exports, Error, require: (k) => load(path.posix.join(path.posix.dirname(name), k)) });
  return exports;
}
const { world, initial, cases } = JSON.parse(
  execFileSync(
    'python',
    [
      '-c',
      `
from pathlib import Path
import copy,math,json,random
from app.game import wild as g
from app.game.wild_world import Range,DENS,SPAWNS
w=Range(Path("app/game/wild_land.bin").read_bytes())
cases=[]
def add(s,cmd):
 old=copy.deepcopy(s)
 g.advance(w,s,cmd)
 cases.append(dict(old=old,current=s,cmd=cmd))
add(g.start(w), [[36,0,-100,1],[8,0,-100,5]])
add(g.start(w), [[18,0,-100,2],[13,0,-100,6],[41,0,-100,0]])
add(g.start(w), [[1,0,-100,4],[50,0,-100,2],[200,63,47,0]])
rng=random.Random(349)
for i in range(60):
 s=g.start(w)
 if i%3==1:
  j=i%len(SPAWNS)
  _,x,z=SPAWNS[j]
  s.update(x=x,y=w.ground(x,z+6.5),z=z+6.5)
 elif i%3==2:
  x,z=rng.uniform(-486,486),rng.uniform(-486,486)
  s.update(x=x,y=w.ground(x,z),z=z)
 else:
  s['found']=list(range(len(DENS)))
  g.travel(w,s,rng.randrange(len(DENS)))
 s.update(tick=rng.randrange(20000),talents=[rng.randrange(4) for _ in range(4)])
 orders=[[8,0,-100,5]]+[[rng.randint(1,20),rng.randint(-100,100),rng.randint(-100,100),rng.randrange(8)] for _ in range(13)]
 add(s,orders)
for i in range(32):
 s=g.start(w)
 s["stock"]=2
 s["found"]=list(range(len(DENS)))
 g.travel(w,s,i%6)
 add(s,[[15,0,0,8],[35,0,-100,10],[7,0,-100,6]]+[[rng.randint(4,24),rng.randint(-100,100),rng.randint(-100,100),rng.randrange(16)] for _ in range(10)])
from app.game import wild_trails
for offset in (0,175,480):
 s=g.start(w)
 wild_trails.begin(s,0)
 add(s,[[36,0,-100,1],[8,0,-100,5],[6,0,0,0]]+([[offset,0,0,0]] if offset else [])+[[54,0,100,2]])
s=g.start(w)
wild_trails.begin(s,2)
site=DENS[2]
s.update(x=site['x'],z=site['z'],y=w.ground(site['x'],site['z']),energy=4)
add(s,[[1,0,0,0]])
print(json.dumps(dict(initial=g.start(w),world=w.data,cases=cases)))
`,
    ],
    { cwd: new URL('../server/', import.meta.url), encoding: 'utf8', maxBuffer: 5_000_000 },
  ),
);
const { Habitat, clone, step, record, replay, points } = load('wild/sim');
const w = new Habitat(world);
function compare(a, b, k = '') {
  if (typeof b === 'number') assert.ok(Math.abs(a - b) < 1e-6, k + ' ' + a + ' / ' + b);
  else if (b !== null && typeof b === 'object') {
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), k);
    for (const key of Object.keys(b)) compare(a[key], b[key], k + '.' + key);
  } else assert.equal(a, b, k);
}
test('野境预测对齐服务端的风向、移动、猎物逃逸、扑跃、再生和成长', () => {
  let hits = 0;
  for (const [i, c] of cases.entries()) {
    const result = replay(w, c.old, c.cmd);
    compare(result, c.current, 'replay ' + i);
    hits += result.kills.reduce((a, b) => a + b);
  }
  assert.ok(hits >= 12);
  assert.equal(points(w, cases[0].current), 1);
});
test('合并输入保留扑跃触发，未确认的进度不写回旧存档', () => {
  const s = clone(initial);
  const queue = [];
  for (let i = 0; i < 190; i++) {
    const flags = i === 35 || i === 135 ? 5 : 1;
    record(queue, 0, -100, flags);
    step(w, s, 0, -100, flags);
  }
  compare(replay(w, initial, queue), s);
  assert.equal(s.leaps, 2);
  assert.equal(queue.length, 3);
  assert.equal(initial.kills[0], 0);
  assert.equal(s.kills[0], 1);
});

test('长嗥只在首帧触发，重演后不会更改先前的族群状态', () => {
  const first = clone(initial);
  first.stock = 2;
  const queue = [];
  for (let i = 0; i < 80; i++) record(queue, 0, 0, i === 0 || i === 20 ? 8 : 0);
  assert.equal(queue.length, 2);
  const s = replay(w, first, queue);
  assert.equal(s.pack.calls, 1);
  assert.equal(s.pack.target, 0);
  assert.ok(s.pack.caught > s.tick);
  assert.equal(first.pack.joined, false);
  assert.ok(cases.some((c) => c.current.pack.kin.length));
});

const { Hunt, defaults } = load('wild/hunt');
const next = () => new Promise((resolve) => setImmediate(resolve));
function pendingGame() {
  const requests = [],
    sound = [];
  const game = new Hunt(
    w,
    { revision: 0, state: initial },
    defaults,
    (c) => new Promise((resolve, reject) => requests.push({ c, resolve, reject })),
    { resume() {}, silence() {}, mix() {}, play: (key) => sound.push(key) },
    () => {},
    {},
  );
  const run = (frames) => {
    for (let i = 0; i < frames; i++) game.tick(0.05, 2);
  };
  game.setReady(true);
  game.start();
  return { game, run, requests, sound };
}
test('延迟回执只能重演待发送的操作，暂停后等待最后一批同步', async () => {
  const { game, run, requests } = pendingGame();
  game.move(0, -4);
  assert.equal(game.get().stick[1], -1);
  run(100);
  game.move(0, 0);
  game.open('pause');
  assert.equal(requests.length, 1);
  const before = game.get().wolf;
  const first = requests[0],
    base = replay(w, initial, first.c.orders);
  assert.equal(base.tick, 76);
  first.resolve({ revision: 1, state: base });
  await next();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].c.revision, 1);
  const end = replay(w, base, requests[1].c.orders);
  compare(end, before);
  compare(game.get().wolf, end);
  assert.equal(end.tick, 100);
  requests[1].resolve({ revision: 2, state: end });
  await next();
  assert.equal(game.get().saving, false);
  run(80);
  compare(game.get().wolf, end);
  game.dispose();
});
test('捕获后掉线，重传原指令，再按顺序处理回巢，未确认前不能重复交粮', async () => {
  const { game, run, requests, sound } = pendingGame();
  game.keyDown('c');
  game.keyDown('w');
  run(40);
  game.keyUp('w');
  game.keyDown(' ');
  run(10);
  assert.equal(game.get().wolf.kills[0], 1);
  assert.ok(sound.includes('catch'));
  game.open('story');
  game.travel(0);
  game.travel(0);
  assert.equal(requests.length, 1);
  requests[0].reject(new Error('中断'));
  await next();
  assert.equal(game.get().panel, 'sync');
  assert.equal(game.get().error, '中断');
  game.close();
  assert.equal(game.get().panel, 'sync');
  game.retry();
  game.retry();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].c, requests[0].c);
  const base = replay(w, initial, requests[0].c.orders);
  requests[1].resolve({ revision: 1, state: base });
  await next();
  assert.equal(requests.length, 3);
  const deposit = requests[2];
  assert.equal(deposit.c.travel, 0);
  assert.equal(deposit.c.revision, 1);
  const end = replay(w, base, deposit.c.orders);
  assert.equal(end.carry, 2);
  const done = { ...end, carry: 0, stock: end.carry, x: initial.x, z: initial.z, y: initial.y };
  deposit.resolve({ revision: 2, state: done });
  await next();
  assert.equal(game.get().panel, null);
  assert.equal(game.get().wolf.stock, 2);
  assert.equal(game.get().saving, false);
  assert.equal(requests.length, 3);
  game.dispose();
});
test('离开后迟到的同步回执不会重新打开旧页面或提交后续指令', async () => {
  const { game, run, requests } = pendingGame();
  run(400);
  assert.equal(requests.length, 1);
  game.dispose();
  requests[0].resolve({ revision: 1, state: initial });
  await next();
  assert.equal(requests.length, 1);
  assert.equal(game.get().revision, 0);
  assert.equal(game.tick(1, 2), null);
});
test('金雕滑翔、热气流、目标转向与三维俯冲对齐权威模拟', () => {
  const sample = JSON.parse(
    execFileSync(
      'python',
      [
        '-c',
        `
from pathlib import Path
from app.game import wild_sky as g
from app.game.wild_sky_world import Plateau
import random, copy, json
w=Plateau(Path("app/game/wild_sky_land.bin").read_bytes())
rng=random.Random(3471)
cases=[]
def add(s,cmd):
 old=copy.deepcopy(s)
 g.advance(w,s,cmd)
 cases.append(dict(old=old,current=copy.deepcopy(s),cmd=cmd))
add(g.start(w),[[1,0,-100,4],[115,0,-100,0]])
for i in range(36):
 s=g.start(w)
 s['found']=list(range(len(w.data['places'])))
 g.travel(w,s,i%len(s['found']))
 s.update(tick=rng.randint(0,2800),talents=[rng.randint(0,3) for _ in range(4)])
 add(s,[[rng.randint(1,15),rng.randint(-100,100),rng.randint(-100,100),rng.randrange(8)] for _ in range(21)])
s=g.start(w)
for j in range(7):
 add(s,[[156,100,0,2],[44,100,-6,5]])
print(json.dumps(dict(world=w.data,cases=cases)))
`,
      ],
      { cwd: new URL('../server/', import.meta.url), encoding: 'utf8', maxBuffer: 6_000_000 },
    ),
  );
  const land = new Habitat(sample.world);
  for (const [i, c] of sample.cases.entries()) {
    const backup = JSON.stringify(c.old);
    compare(replay(land, c.old, c.cmd), c.current, 'flight ' + i);
    assert.equal(JSON.stringify(c.old), backup);
  }
  assert.equal(sample.cases[0].current.chapter, 2);
  assert.equal(sample.cases[0].current.kills[0], 1);
});

test('水獭预测跟随三维鱼群、冲刺、采贝、水底水面约束与耗尽气息后的强制上浮', () => {
  const sample = JSON.parse(
    execFileSync(
      'python',
      [
        '-c',
        `
from pathlib import Path
from app.game import wild_lake as g
from app.game.wild_lake_world import Lake
import random,copy,json
w=Lake(Path('app/game/wild_lake_land.bin').read_bytes())
rng=random.Random(527)
cases=[]
def add(s,cmd):
 old=copy.deepcopy(s)
 g.advance(w,s,cmd)
 cases.append(dict(old=old,current=copy.deepcopy(s),cmd=cmd))
s=g.start(w)
add(s, [[17,0,-100,4],[36,0,-100,1]])
for i in range(4):
 add(s,[[200,0,0,0]])
for i in range(33):
 s=g.start(w)
 s['found']=list(range(6))
 g.travel(w,s,i%6)
 s.update(tick=rng.randint(0,1900),talents=[rng.randint(0,3) for _ in range(4)])
 add(s,[[rng.randint(1,15),rng.randint(-100,100),rng.randint(-100,100),rng.randrange(8)] for _ in range(22)])
print(json.dumps(dict(world=w.data,cases=cases)))
`,
      ],
      { cwd: new URL('../server/', import.meta.url), encoding: 'utf8', maxBuffer: 8_000_000 },
    ),
  );
  compareSwimming(sample);
  assert.equal(sample.cases[0].current.chapter, 2);
  assert.deepEqual(sample.cases[0].current.water.shells, [0]);
  assert.equal(sample.cases[4].current.water.oxygen, 100);
});

function compareSwimming(sample) {
  const bay = new Habitat(sample.world);
  const { channel } = load('wild/channel');
  const { rules, water, places } = sample.world;
  const goals = [...places, ...water.shells.map(([x, z]) => ({ x, z }))];
  for (const from of places)
    for (const to of goals) {
      if (from === to) continue;
      let a = from;
      const bends = channel(bay, from, to);
      for (const b of [...bends, to]) {
        const n = Math.ceil(Math.hypot(a.x - b.x, a.z - b.z));
        for (let i = 0; i <= n; i++) {
          const t = n ? i / n : 1;
          const x = a.x + (b.x - a.x) * t,
            z = a.z + (b.z - a.z) * t;
          assert.ok(
            bay.height(x, z) + water.floor <= water.surface &&
              !bay.blocked(x, water.surface, z, rules.radius),
            JSON.stringify({ from, to, bends, x, z }),
          );
        }
        a = b;
      }
    }
  for (const [i, c] of sample.cases.entries()) {
    const backup = JSON.stringify(c.old);
    compare(replay(bay, c.old, c.cmd), c.current, 'diving ' + i);
    assert.equal(JSON.stringify(c.old), backup);
  }
}

test('星夜指定目标只领一次，时段奖励不写回已确认的存档', () => {
  const { timeOfDay, marked } = load('wild/cycle');
  const s = clone(initial);
  s.cycle.offset = world.cycle.duration * 2;
  assert.equal(timeOfDay(w, s), 2);
  assert.equal(marked(w, s), 0);
  const r = replay(w, s, cases[0].cmd);
  assert.deepEqual([...r.cycle.marks], [2]);
  assert.equal(s.cycle.marks.length, 0);
  assert.equal(marked(w, r), -1);
  assert.equal(r.xp - cases[0].current.xp, world.cycle.xp);
  assert.equal(r.carry - cases[0].current.carry, world.cycle.supply);
  const again = clone(s);
  again.cycle.marks = [2];
  assert.equal(replay(w, again, cases[0].cmd).xp, cases[0].current.xp);
  again.cycle.marks = [2, 3, 1, 0];
  assert.equal(replay(w, again, cases[0].cmd).carry, cases[0].current.carry + world.cycle.extra);
});

test('四个时段的光源与雾色在换相时连续，午夜过后可以循环', () => {
  const { daylight } = load('wild/daylight');
  for (let t = 0; t < 4; t += 0.005) {
    const { sun, tint } = daylight(t);
    assert.ok(Math.abs(Math.hypot(...sun) - 1) < 1e-6 && sun[1] > 0);
    assert.ok(tint.every((n) => n >= 0 && n <= 1));
  }
  for (let i = 1; i <= 4; i++) {
    compare(daylight(i - 1e-7), daylight(i % 4));
  }
});

test('雪豹的滞空位置、高差、落点、连跳和伏击与服务端逐项一致', () => {
  const sample = JSON.parse(
    execFileSync(
      'python',
      [
        '-c',
        `
from pathlib import Path
from app.game import wild_frost as g
from app.game.wild_frost_world import Massif
import random,copy,json
w=Massif(Path("app/game/wild_frost_land.bin").read_bytes())
cases=[]
rng=random.Random(2048)
def add(s,cmd):
 old=copy.deepcopy(s)
 g.advance(w,s,cmd)
 cases.append(dict(old=old,current=copy.deepcopy(s),cmd=cmd))
s=g.start(w)
add(s,[[8,0,0,4]])
add(s,[[8,0,0,0]])
for i in range(6):
 s=g.start(w)
 s["found"]=list(range(6))
 g.travel(w,s,i)
 add(s,[[26,0,0,8],[28,0,0,8]])
 add(s,[[15,0,-100,5],[24,-40,85,1]])
for i in range(53):
 s=g.start(w)
 s['found']=list(range(6))
 g.travel(w,s,i%6)
 s.update(tick=rng.randint(0,7000),talents=[rng.randint(0,3) for _ in range(4)])
 add(s,[[rng.randint(1,14),rng.randint(-100,100),rng.randint(-100,100),rng.randrange(16)] for _ in range(17)])
print(json.dumps(dict(world=w.data,cases=cases)))
`,
      ],
      { cwd: new URL('../server/', import.meta.url), encoding: 'utf8', maxBuffer: 8_000_000 },
    ),
  );
  const land = new Habitat(sample.world);
  for (const [i, c] of sample.cases.entries()) {
    const backup = JSON.stringify(c.old);
    compare(replay(land, c.old, c.cmd), c.current, 'crag ' + i);
    assert.equal(JSON.stringify(c.old), backup);
  }
  assert.equal(sample.cases[0].current.leap, 8);
  assert.equal(sample.cases[1].current.cat.drops, 1);
  assert.equal(sample.cases[2].current.cat.best, 2);
});

test('鲸湾 102 条路线与围猎、接近、跟随、换气、恢复对齐服务端', () => {
  const sample = JSON.parse(
    execFileSync(
      'python',
      [
        '-c',
        `
from pathlib import Path
import random,copy,json
from app.game.wild_ocean_world import Ocean
from app.game import wild_ocean as g
w=Ocean(Path('app/game/wild_ocean_land.bin').read_bytes())
cases=[]
rng=random.Random(2035)
def add(s,cmd):
 old=copy.deepcopy(s)
 g.advance(w,s,cmd)
 cases.append(dict(old=old,current=copy.deepcopy(s),cmd=cmd))
s=g.start(w)
add(s,[[60,0,0,8],[19,0,0,4]])
add(s,[[50,0,-51,1]])
for _ in range(6):add(s,[[200,0,0,0]])
for i in range(36):
 s=g.start(w)
 s['found']=list(range(6))
 g.travel(w,s,i%6)
 s.update(tick=rng.randint(0,2900),talents=[rng.randint(0,3) for _ in range(4)])
 add(s,[[rng.randint(1,22),rng.randint(-100,100),rng.randint(-100,100),rng.randrange(16)] for _ in range(20)])
print(json.dumps(dict(world=w.data,cases=cases)))
`,
      ],
      { cwd: new URL('../server/', import.meta.url), encoding: 'utf8', maxBuffer: 12_000_000 },
    ),
  );
  compareSwimming(sample);
  assert.equal(sample.cases[0].current.pod.best, 3);
  assert.equal(sample.cases[0].current.chapter, 2);
  assert.equal(sample.cases[7].current.water.oxygen, 100);
});

test('归途时钟精确到模拟帧，奖章只奖励新档，传送回执前不能重复报名', async () => {
  const { duration, grade, destination } = load('wild/trails');
  const race = w.data.cycle.trails.races[0];
  assert.equal(duration(1201, 20, true), '01:00.05');
  assert.equal(duration(11999, 20, true), '09:59.95');
  assert.equal(duration(12000, 20), '10:00');
  assert.equal(grade(race, 0, 20), 0);
  assert.equal(grade(race, race.gold * 20, 20), 3);
  assert.equal(grade(race, race.silver * 20 + 1, 20), 1);
  const { game, run, requests } = pendingGame();
  game.keyDown('h');
  assert.equal(game.get().panel, 'trials');
  game.trial(0);
  game.trial(1);
  assert.equal(game.get().busy, true);
  assert.equal(requests.length, 1);
  const fresh = clone(initial);
  fresh.trail.run = { id: 0, leg: 0, since: 0, base: 0 };
  requests[0].resolve({ revision: 1, state: fresh });
  await next();
  assert.equal(game.get().panel, null);
  assert.equal(destination(w, game.get().wolf), -1);
  game.keyDown('c');
  game.keyDown('w');
  run(36);
  game.keyUp('w');
  game.keyDown(' ');
  run(14);
  assert.equal(destination(w, game.get().wolf), 0);
  assert.equal(game.get().mark, 0);
  game.keyDown('h');
  const clock = game.get().wolf.tick;
  run(77);
  assert.equal(game.get().wolf.tick, clock);
  const old = game.get().wolf;
  game.followTrial();
  game.keyDown('w');
  run(60);
  assert.equal(game.get().wolf.trail.last?.medal, 3);
  assert.equal(old.trail.run.leg, 0);
  assert.equal(fresh.trail.best[0], 0);
  assert.equal(initial.trail.run, null);
});

test('游隼三维追逐、回旋、错时起飞、受惊和复飞对齐权威回放', () => {
  const sample = JSON.parse(
    execFileSync(
      'python',
      [
        '-c',
        `
from pathlib import Path
from app.game import wild_sky as g
from app.game.wild_falcon_world import Isles
import random, copy, json
w=Isles(Path("app/game/wild_falcon_land.bin").read_bytes())
rng=random.Random(6917)
cases=[]
def add(s,cmd):
 old=copy.deepcopy(s)
 g.advance(w,s,cmd)
 cases.append(dict(old=old,current=copy.deepcopy(s),cmd=cmd))
s=g.start(w)
add(s,[[1,0,-100,4],[25,0,0,0],[40,0,-100,8]])
for j in range(6):add(s,[[194,0,0,0]])
for i in range(36):
 s=g.start(w)
 s['found']=list(range(len(w.data['places'])))
 g.travel(w,s,i%len(s['found']))
 s.update(tick=rng.randint(0,2800),talents=[rng.randint(0,3) for _ in range(4)])
 add(s,[[rng.randint(1,15),rng.randint(-100,100),rng.randint(-100,100),rng.randrange(16)] for _ in range(21)])
s=g.start(w)
for j in range(7):
 add(s,[[156,100,0,2],[44,100,-6,5]])
print(json.dumps(dict(world=w.data,cases=cases)))
`,
      ],
      { cwd: new URL('../server/', import.meta.url), encoding: 'utf8', maxBuffer: 12_000_000 },
    ),
  );
  const land = new Habitat(sample.world);
  for (const [i, c] of sample.cases.entries()) {
    const backup = JSON.stringify(c.old);
    compare(replay(land, c.old, c.cmd), c.current, 'pursuit ' + i);
    assert.equal(JSON.stringify(c.old), backup);
  }
  assert.equal(sample.cases[0].current.chapter, 2);
  assert.equal(sample.cases[0].current.sail.climbs, 1);
  assert.equal(sample.cases[0].current.kills[0], 1);
});

test('六个物种的幼伴同行距离、额外口粮与恢复均逐帧对齐，离巢喂养按回执生效', async () => {
  for (const key of ['wolf', 'eagle', 'falcon', 'leopard', 'otter', 'orca']) {
    const sample = JSON.parse(
      execFileSync(
        'python',
        [
          '-c',
          `
import json,copy
from app.routers.wild import ENGINES
from app.game import wild_young as pup
g,region=ENGINES.get("${key}",ENGINES[None])
w=region()
s=g.start(w)
s["stock"]=6
pup.train(w,s,-1)
s["pup"]["meals"]=2
cases=[]
def add(cmd):
 old=copy.deepcopy(s)
 g.advance(w,s,cmd)
 cases.append(dict(old=old,current=copy.deepcopy(s),cmd=cmd))
first=dict(wolf=[[36,0,-100,1],[15,0,-100,5]],eagle=[[27,0,-100,4]],falcon=[[28,0,-100,4]],
  leopard=[[4,0,-100,2],[19,0,-100,4]],otter=[[45,0,-100,4]],orca=[[60,0,0,8],[19,0,0,4]])
add(first["${key}"])
pup.train(w,s,2)
s['pup']['steps']=w.data['cycle']['pup']['stages'][0]['stride']-.11
add([[80,0,-100,2],[35,100,13,1],[40,86,52,0]])
pup.train(w,s,0)
add([[35,75,-48,2]])
print(json.dumps(dict(world=w.data,cases=cases)))
`,
        ],
        { cwd: new URL('../server/', import.meta.url), encoding: 'utf8', maxBuffer: 7_000_000 },
      ),
    );
    const map = new Habitat(sample.world);
    for (const c of sample.cases) {
      const before = JSON.stringify(c.old);
      compare(replay(map, c.old, c.cmd), c.current, key);
      assert.equal(JSON.stringify(c.old), before);
    }
    assert.ok(sample.cases[1].current.pup.restores >= 1);
    assert.equal(sample.cases[2].old.pup.distance, sample.cases[2].current.pup.distance);
  }
  const { game, requests } = pendingGame();
  game.keyDown('y');
  assert.equal(game.get().panel, 'young');
  game.nurture(-1);
  game.nurture(-1);
  assert.equal(requests.length, 1);
  assert.equal(game.get().busy, true);
  assert.equal(game.get().wolf.pup.stage, 0);
  const fresh = clone(initial);
  Object.assign(fresh.pup, { stage: 1, mode: 1, fed: 2 });
  requests[0].resolve({ revision: 1, state: fresh });
  await next();
  assert.equal(game.get().busy, false);
  assert.equal(game.get().wolf.pup.stage, 1);
  assert.equal(game.get().wolf.pup.mode, 1);
  game.nurture(1);
  assert.equal(requests.length, 1);
});

test('风雪行踪的顺风、计时、雨雪捕获、集齐奖励和回执在六个物种逐帧对齐', async () => {
  for (const key of ['wolf', 'eagle', 'falcon', 'leopard', 'otter', 'orca']) {
    const sample = JSON.parse(
      execFileSync(
        'python',
        [
          '-c',
          `
import json,copy
from app.routers.wild import ENGINES
from app.game import wild_weather as storm
g,region=ENGINES.get("${key}",ENGINES[None])
w=region()
cases=[]
def add(cmd):
 old=copy.deepcopy(s)
 g.advance(w,s,cmd)
 cases.append(dict(old=old,current=copy.deepcopy(s),cmd=cmd))
first=dict(wolf=[[36,0,-100,1],[15,0,-100,5]],eagle=[[27,0,-100,4]],falcon=[[28,0,-100,4]],
  leopard=[[4,0,-100,2],[19,0,-100,4]],otter=[[45,0,-100,4]],orca=[[60,0,0,8],[19,0,0,4]])
for i in (1,2):
 s=g.start(w)
 storm.begin(s,i)
 q=s["weather"]
 q["run"]["progress"]=w.data["cycle"]["weather"]["fronts"][i]["goal"]-1
 if i==2:q["best"]=[1000,1000,0]
 add(first["${key}"])
 if i==2:
    storm.begin(s,2)
    q["run"]["since"]=s["tick"]+1-w.data["cycle"]["weather"]["fronts"][i]["limit"]
    add([[5,0,0,0]])
s=g.start(w)
storm.begin(s,0)
s["energy"]=33
step=w.data["cycle"]["weather"]["step"]
s["weather"]["run"]["progress"]=step-.05
add([[35,0,-100,2],[24,0,90,0]])
s["weather"]["run"]["progress"]=6*step-.1
add([[35,0,-100,2]])
s=g.start(w)
s["weather"]["best"]=[1000,800,900]
add(first["${key}"])
print(json.dumps(dict(world=w.data,cases=cases)))
`,
        ],
        { cwd: new URL('../server/', import.meta.url), encoding: 'utf8', maxBuffer: 7_000_000 },
      ),
    );
    const map = new Habitat(sample.world);
    for (const c of sample.cases) {
      const before = JSON.stringify(c.old);
      compare(replay(map, c.old, c.cmd), c.current, key);
      assert.equal(JSON.stringify(c.old), before);
    }
    const after = sample.cases.map((c) => c.current.weather);
    assert.ok(after[0].last?.first && after[1].last?.first, key);
    assert.equal(after[2].last?.win, false);
    assert.ok(after[3].run?.restores >= 1);
    assert.ok(after[4].last?.win);
  }
  const { game, requests } = pendingGame();
  game.keyDown('l');
  assert.equal(game.get().panel, 'weather');
  game.forecast(1);
  game.forecast(0);
  assert.equal(requests.length, 1);
  assert.equal(game.get().wolf.weather.run, null);
  const s = clone(initial);
  s.weather.run = { id: 1, since: s.tick, course: s.yaw, x: s.x, z: s.z, progress: 0, kinds: 0, restores: 0 };
  requests[0].resolve({ revision: 1, state: s });
  await next();
  assert.equal(game.get().wolf.weather.run.id, 1);
  assert.equal(game.get().panel, null);
});
