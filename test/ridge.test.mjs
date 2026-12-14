import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const ts = createRequire(new URL('../app/package.json', import.meta.url))('typescript');
const modules = new Map();
function load(name) {
  if (modules.has(name)) return modules.get(name);
  const src = readFileSync(new URL('../app/src/ridge/' + name + '.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  modules.set(name, exports);
  runInNewContext(js, { exports, require: load });
  return exports;
}

const { world, initial, cases } = JSON.parse(
  execFileSync(
    'python',
    [
      '-c',
      `
import random,json,math
from pathlib import Path
from app.game import ridge
from app.game.ridge_world import World,PLACES,HERDS
w=World(Path("app/game/ridge_land.bin").read_bytes())
rng=random.Random(301)
cases=[]
for i in range(110):
    p=ridge.start(w)
    if i>1:
        if i%3==0:
            x,z=rng.uniform(-500,500),rng.uniform(-500,500)
        elif i%3==1:
            _,x,z,_=rng.choice(w.objects)
            x-=3.5
        else:
            place=rng.choice(PLACES)
            x,z=place['x'],place['z']
        p.update(x=x,y=w.ground(x,z),z=z)
    before=p.copy()
    orders=[[rng.randrange(1,35),rng.randrange(-100,101),rng.randrange(-100,101),rng.randrange(4)] for _ in range(19)]
    if i==0:orders=[[300,0,-100,2],[130,0,100,2]]
    if i==1:orders=[]
    ridge.advance(w,p,orders)
    dx,dy,dz=min([w.animal(h,p["tick"]) for h in HERDS],key=lambda k: math.dist(k,(p["x"],p["y"],p["z"])))
    lens=dict(yaw=math.atan2(dx-p["x"],p["z"]-dz),pitch=math.atan2(dy-p["y"]-w.data["rules"]["eyes"],math.hypot(dx-p["x"],dz-p["z"])),aspect=rng.uniform(.4,2.5),zoom=rng.choice([1,2,4,8]))
    cases.append(dict(before=before,after=p,orders=orders,lens=lens,target=ridge.target(w,p,**lens)))
print(json.dumps(dict(world=w.data,initial=ridge.start(w),cases=cases)))
`,
    ],
    { encoding: 'utf8', cwd: new URL('../server/', import.meta.url), maxBuffer: 4_000_000 },
  ),
);

const { Valley, record, replay, sight, step } = load('./world');
const valley = new Valley(world);

test('雾岭地形、坡速、树石碰撞、水面、跳跃和取景逐批对齐服务端', () => {
  let hit = 0;
  for (const sample of cases) {
    const p = replay(valley, sample.before, sample.orders);
    for (const k of ['x', 'y', 'z', 'vy', 'yaw', 'tick', 'meters'])
      assert.ok(Math.abs(p[k] - sample.after[k]) < 1e-7, k + ' ' + p[k] + ' / ' + sample.after[k]);
    const target = sight(valley, p, sample.lens);
    assert.deepEqual([target?.kind ?? null, target?.score ?? 0], sample.target);
    if (target) hit++;
  }
  assert.ok(hit > 2);
});

test('帧合并不丢跳跃沿，也不在落地后重复跳跃', () => {
  const a = { ...initial },
    queue = [];
  for (let i = 0; i < 210; i++) {
    const flags = i === 10 || i === 108 ? 3 : 2;
    record(queue, 0, -100, flags);
    step(valley, a, 0, -100, flags);
  }
  assert.equal(queue.length, 3);
  assert.deepEqual({ ...replay(valley, initial, queue) }, a);
});

const { Expedition, defaults } = load('./expedition');
const drain = () => new Promise((resolve) => setImmediate(resolve));
function session() {
  const requests = [],
    audio = [];
  const game = new Expedition(
    valley,
    { revision: 0, trip: initial },
    defaults,
    (payload) => new Promise((resolve, reject) => requests.push({ payload, resolve, reject })),
    {
      resume: () => audio.push('on'),
      silence: () => audio.push('off'),
      play: (k) => audio.push(k),
      mix: () => {},
    },
    () => {},
  );
  game.setReady(true);
  game.start();
  return {
    requests,
    game,
    audio,
    frames: (n) => {
      for (let i = 0; i < n; i++) game.tick(1 / 30, 2);
    },
  };
}

test('慢回执期间的输入不回跳，暂停和切后台会清键并保存余帧', async () => {
  const { requests, game, audio, frames } = session();
  game.keyDown('w');
  frames(139);
  game.open('pause');
  assert.equal(requests.length, 1);
  const first = requests[0];
  assert.equal(first.payload.revision, 0);
  const before = game.get().trip.z;
  const server = replay(valley, initial, first.payload.orders);
  first.resolve({ revision: 1, trip: server });
  await drain();
  assert.equal(requests.length, 2);
  assert.equal(game.get().trip.z, before);
  const second = requests[1];
  const canonical = replay(valley, server, second.payload.orders);
  assert.equal(canonical.tick, 139);
  second.resolve({ revision: 2, trip: canonical });
  await drain();
  assert.equal(game.get().saving, false);
  game.close();
  frames(19);
  assert.equal(game.get().trip.z, before);
  game.suspend(true);
  assert.equal(game.tick(0.2, 2), null);
  assert.equal(audio.at(-1), 'off');
  game.dispose();
});

test('快门回执丢失后按原样重试一次，图鉴与快门号只更新一次', async () => {
  const { requests, game, frames } = session();
  frames(3);
  game.camera();
  game.shutter();
  game.shutter();
  assert.equal(requests.length, 1);
  const first = requests[0];
  first.reject(new Error('network'));
  await drain();
  assert.equal(game.get().panel, 'sync');
  game.retry();
  game.retry();
  assert.equal(requests.length, 2);
  assert.equal(first.payload, requests[1].payload);
  const p = replay(valley, initial, first.payload.orders);
  const shot = { kind: 0, score: 72, no: 1, site: 0, tick: p.tick, ...first.payload.lens };
  requests[1].resolve({ revision: 1, trip: { ...p, shots: 1, album: [shot], best: { 0: shot } } });
  await drain();
  assert.equal(game.get().trip.shots, 1);
  assert.equal(game.get().busy, false);
  assert.equal(game.get().panel, null);
  game.dispose();
});

test('仰俯与横竖屏切换后，回看仍使用保存的镜头与画幅', () => {
  const { camera } = load('./view');
  const { game, frames } = session();
  frames(13);
  const shot = {
    x: initial.x,
    y: initial.y + world.rules.eyes,
    z: initial.z,
    yaw: 0.15,
    pitch: -0.102,
    zoom: 4,
    aspect: 2.14,
    tick: 10,
  };
  game.open('journal');
  game.review(shot);
  const frame = game.tick(0.02, 0.46);
  const { main, hide } = camera(valley, frame, frame.shot.aspect);
  assert.ok(hide);
  assert.deepEqual([...main.eye], [shot.x, shot.y, shot.z]);
  assert.ok(Math.abs(Math.hypot(...main.across) / Math.hypot(...main.up) - shot.aspect) < 1e-6);
  game.dispose();
});

test('自适应渲染以持续提交为准，暂停、短暂掉帧和 30 帧节奏保持画质', () => {
  const { FrameBudget, pictureScale } = load('budget');
  const control = new FrameBudget();
  let now = 0;
  function play(count, dt) {
    let level = -1;
    for (let i = 0; i < count; i++) level = control.submit((now += dt));
    return level;
  }
  assert.equal(play(80, 33.33), 0);
  assert.equal(play(1, 2300), 0);
  assert.equal(play(80, 33.33), 0);
  assert.equal(play(6, 90), 0);
  control.pause();
  assert.equal(play(1, 300000), 0);
  assert.equal(play(9, 90), 1);
  assert.equal(play(70, 16), 1);
  assert.equal(play(220, 16), 0);
  assert.equal(play(40, 132), 3);
  control.pause();
  assert.equal(play(90, 33), 3);
  assert.equal(play(1000, 16.6), 0);
  assert.equal(pictureScale(3, 1920, 1080), 0.6);
  assert.equal(pictureScale(3, 480, 222), 1);
  assert.equal(pictureScale(3, 272, 593), 236 / 272);
  assert.equal(pictureScale(3, 593, 272), 236 / 272);
});

test('临时深度回收只对浏览器 WebGL2 提示，Expo GL 不调用可选接口', () => {
  const { depthDiscard } = load('resolve');
  let calls = 0;
  const gl = {
    FRAMEBUFFER: 10,
    DEPTH_ATTACHMENT: 5,
    invalidateFramebuffer(k, attachments) {
      assert.equal(k, this.FRAMEBUFFER);
      assert.deepEqual([...attachments], [this.DEPTH_ATTACHMENT]);
      calls++;
    },
  };
  depthDiscard({ ...gl, endFrameEXP() {} })();
  depthDiscard({})();
  assert.equal(calls, 0);
  const discard = depthDiscard(gl);
  discard();
  discard();
  assert.equal(calls, 2);
});

test('横竖屏、倒影与正交光源的六面裁剪不遗漏与视野相交的包围盒', () => {
  const { frustum } = load('clip');
  const { perspective, orthographic, multiply, view, seeded } = load('../cape/space');
  const r = seeded(4806);
  for (const proj of [
    perspective(1.14, 2.35, 0.065, 3400),
    perspective(0.73, 0.64, 0.065, 3400),
    orthographic(43, 1, 223),
  ]) {
    for (const eye of [
      [201, 23, -168],
      [23, -18, 12],
      [-1, -2, 30],
    ]) {
      const m = multiply(proj, view(eye, [1, 3, -2]).matrix);
      const inside = frustum(m);
      for (let k = 0; k < 800; k++) {
        const x = r() * 720 - 360,
          y = r() * 80 - 30,
          z = r() * 720 - 360;
        const a = r() * 102 + 1,
          b = r() * 6 + 1,
          c = r() * 55 + 1,
          radius = Math.hypot(a, b, c);
        const test = inside(x, y, z, radius, a, b, c);
        if (test) assert.ok(inside(x, y, z, radius));
        else {
          const corners = [];
          for (const u of [x - a, x + a])
            for (const v of [y - b, y + b])
              for (const w of [z - c, z + c]) {
                corners.push(
                  [0, 1, 2, 3].map((i) => m[i] * u + m[i + 4] * v + m[i + 8] * w + m[i + 12]),
                );
              }
          assert.ok(
            [0, 1, 2].some((i) => [-1, 1].some((sign) => corners.every((p) => p[3] + sign * p[i] < 0))),
          );
        }
      }
    }
  }
  const lens = frustum(perspective(Math.PI / 2, 2, 1, 100));
  assert.equal(lens(0, 35, -20, 21, 20, 2, 2), false);
  assert.equal(lens(0, 35, -20, 21), true);
  assert.equal(lens(0, 0, 1, 2), true);
  assert.equal(lens(0, 0, 8, 1), false);
});

test('角色扫掠表面共享顶点，展开后的骨骼、三角形顺序和分色保持一致', () => {
  const { Sculpt } = load('sculpt');
  const mesh = new Sculpt();
  mesh.bone = 5;
  mesh.shape(
    [
      [0, 1, 1],
      [1, 2, 2],
      [2, 2, 1],
    ],
    0xaabbcc,
    1,
    12,
  );
  mesh.bone = 8;
  mesh.shape(
    [
      [0, 1, 1],
      [1, 1, 1],
    ],
    (i, j) => (j % 2 ? 0xff0000 : 0x00ff00),
    6,
    12,
  );
  mesh.triangle([0, 0, 0], [0, 0, 1], [1, 0, 0], 0x001122, 3);
  let data, idx;
  const device = {
    buffer: (v) => {
      data = v;
      return { count: v.length / 11 };
    },
    indices: (_, i) => {
      idx = i;
    },
  };
  mesh.upload(device);
  const expanded = mesh.vertices;
  assert.equal(idx.BYTES_PER_ELEMENT, 2);
  assert.equal(idx.length, (24 + 12) * 6 + 3);
  assert.equal(data.length / 11, 12 * 3 + 12 * 4 + 3);
  for (let i = 0; i < idx.length; i++) {
    assert.equal(expanded[i * 11 + 10], i < 144 ? 5 : 8);
    for (let j = 0; j < 11; j++) assert.equal(data[idx[i] * 11 + j], expanded[i * 11 + j]);
    if (i >= 144 && i < 216) assert.equal(expanded[i * 11 + 6], Math.floor(i / 6) % 2);
  }
  const b = mesh.bounds();
  assert.equal(b.y, 1);
  assert.equal(b.dx, 2);
  for (let j = 0; j < 22000; j++) mesh.triangle([0, 0, 0], [1, 0, 0], [1, 1, 0], 0xffffff);
  mesh.upload(device);
  assert.equal(idx.BYTES_PER_ELEMENT, 4);
  assert.equal(idx[idx.length - 1], data.length / 11 - 1);
});

test('仅在持续低帧时同步调整阴影与倒影的精度', () => {
  const { auxiliaryScale } = load('budget');
  assert.deepEqual([0, 1, 2, 3].map(auxiliaryScale), [1, 1, 0.8, 0.6]);
  for (const n of [320, 180, 640, 360]) {
    for (const step of [0, 1, 2, 3]) assert.ok(Number.isInteger(n * auxiliaryScale(step)));
  }
});

test('草木四角索引保持纹理朝向，整批超过 65535 个顶点时避开固定重启值', () => {
  const { foliageIndices } = load('forest');
  for (const n of [0, 1, 2, 16383, 16384, 19001]) {
    const index = foliageIndices(n);
    assert.equal(index.length, n * 6);
    assert.equal(index.BYTES_PER_ELEMENT, n * 4 >= 65536 ? 4 : 2);
    if (!n) continue;
    const a = (n - 1) * 4;
    assert.deepEqual(Array.from(index.slice(-6)), [a, a + 1, a + 2, a + 2, a + 1, a + 3]);
  }
});

test('动态草木索引扩容只使用同一个 GPU 缓冲，按批次回收一次', () => {
  const { Device } = load('../cape/gl');
  const created = [],
    deleted = [],
    bound = [];
  const gl = {
    UNSIGNED_SHORT: 10,
    UNSIGNED_INT: 11,
    createBuffer: () => {
      created.push('b');
      return {};
    },
    bindVertexArray() {},
    bindBuffer: (_, id) => bound.push(id),
    bufferData() {},
    deleteBuffer: (id) => deleted.push(id),
    useProgram() {},
    bindFramebuffer() {},
  };
  const d = new Device(gl);
  const b = { array: {}, count: 8 };
  d.indices(b, new Uint16Array(12));
  assert.equal(b.elements.type, 10);
  d.indices(b, new Uint32Array(300000));
  assert.equal(b.elements.type, 11);
  assert.equal(b.elements.count, 300000);
  assert.equal(created.length, 1);
  assert.equal(bound[0], bound[1]);
  d.release();
  assert.deepEqual(deleted, [bound[0]]);
});

test('六张地图各自解码，动物、足迹和视线在两端保持一致', () => {
  const routes = JSON.parse(
    execFileSync(
      'python',
      [
        '-c',
        `
import math,json
from app.routers.ridge import world, AREAS, ridge
def sample(key):
    w=world(key)
    cases=[]
    for i,site in enumerate(w.data['places']):
        p=ridge.start(w)
        p['found']=list(range(8))
        ridge.travel(w,p,i)
        before=p.copy()
        orders=[[5,60,-70,3],[17,-50,91,2],[11,0,0,0]]
        ridge.advance(w,p,orders)
        herd=min(w.data['herds'],key=lambda h:math.hypot(h[1]-p['x'],h[2]-p['z']))
        x,y,z=w.animal(herd,p['tick'])
        dx,dz=x-p['x'],z-p['z']
        lens=dict(yaw=math.atan2(dx,-dz),pitch=math.atan2(y-p['y']-w.rules['eyes'],math.hypot(dx,dz)),aspect=1.85,zoom=4)
        cases.append(dict(before=before,after=p,orders=orders,lens=lens,target=ridge.target(w,p,**lens)))
    return dict(data=w.data,cases=cases)
print(json.dumps([sample(k) for k in AREAS]))
`,
      ],
      { encoding: 'utf8', cwd: new URL('../server/', import.meta.url), maxBuffer: 16 * 1024 * 1024 },
    ),
  );
  assert.equal(routes.length, 6);
  const { animalRig } = load('./animals');
  for (const { data, cases } of routes) {
    const place = new Valley(data);
    for (const { before, after, orders, lens, target } of cases) {
      const trip = replay(place, before, orders);
      for (const field of ['x', 'y', 'z', 'yaw', 'vy', 'tick', 'meters'])
        assert.ok(Math.abs(trip[field] - after[field]) < 1e-7, data.name + ' ' + field);
      const focus = sight(place, trip, lens);
      assert.deepEqual([focus?.kind ?? null, focus?.score ?? 0], target);
    }
    for (const herd of data.herds)
      assert.ok(Array.from(animalRig(place, herd, 126)).every(Number.isFinite));
  }
});

const { Party, here } = load('./party');
function outing() {
  const player = {id:4,seat:0,...initial,pose:'',speed:0,online:true,seq:50,moved:0,photos:0};
  return {
    match:'route',area:'songhu',frame:177,host:4,you:4,found:[0],finished:false,
    roster:[{id:4,name:'山山'},{id:7,name:'小河'}],cue:null,marker:null,
    players:[player,{...player,id:7,seat:1,x:player.x+1,seq:18,yaw:3.1}],
    book:{album:[],best:{},shots:0,group:0},emotes:['wave','cheer','heart'],timer:90,
  };
}

test('结伴只传操作，摇杆续约限频，重连后旧输入不重发',()=>{
  const sent=[];
  const initial=outing();
  const party=new Party(initial,m=>sent.push(m)>0);
  const game=new Expedition(valley,{revision:0,trip:here(initial)},defaults,()=>assert.fail('不能写进个人存档'),
    {resume(){},silence(){},play(){},mix(){}},()=>{},party);
  game.setReady(true);
  const run=n=>{for(let i=0;i<n;i++)game.tick(1/30,2)};
  run(20);
  assert.equal(sent.length,0);
  game.keyDown('w');
  run(31);
  assert.ok(sent.length>4 && sent.length<9,sent.length);
  assert.equal(sent[0].seq,51);
  assert.ok(sent.every(m=>m.match==='route'&&m.type==='ridge_input'&& !('x' in m)));
  assert.ok(game.get().trip.meters>0);
  game.keyDown(' ');
  run(1);
  assert.equal(sent.at(-1).flags,1);
  game.open('crew');
  assert.equal(sent.at(-1).dx,0);
  assert.equal(sent.at(-1).dz,0);
  game.close();
  game.keyDown('w');
  run(1);
  game.connectionLost();
  const n=sent.length;
  run(20);
  assert.equal(n,sent.length);
  const restored=outing();
  restored.players[0].seq=90;
  game.receive(restored,true);
  run(120);
  assert.equal(n,sent.length);
  assert.equal(game.get().trip.meters,0);
  game.camera();
  game.changeMode();
  game.zoom(8);
  game.shutter();
  game.shutter();
  assert.equal(sent.length,n+1);
  const {op,seq,group,lens,timer}=sent.at(-1);
  assert.deepEqual([op,seq,group,lens.zoom,timer],['photo',91,true,1,true]);
  game.warn('请站稳');
  assert.equal(game.get().busy,false);
  game.dispose();
});

test('旅伴插值走最近转角，传送不掠过山体，旧局数据不覆盖新行程',()=>{
  const start=outing(), party=new Party(start,()=>true);
  const later=outing();
  later.frame+=3;
  const peer=later.players[1];
  peer.x+=.72;
  peer.yaw=-3.1;
  party.receive(valley,later,here(start),0,false);
  const half=party.sample(.05)[1];
  assert.ok(Math.abs(half.x-peer.x+.36)<1e-8);
  assert.ok(Math.abs(Math.cos(half.yaw)+1)<1e-7);
  const moved=outing();
  moved.frame+=6;
  Object.assign(moved.players[1],{x:90,moved:87});
  party.receive(valley,moved,here(later),.1,false);
  assert.equal(party.sample(.1)[1].x,90);
  assert.equal(party.receive(valley,later,here(later),.2,false),undefined);
  assert.equal(party.receive(valley,{...moved,match:'other'},here(start),.2,true),undefined);
  assert.equal(party.view.frame,moved.frame);
});

test('六处景区的合影，预览与服务器快门在不同站位、画幅及坡度下对齐', () => {
  const { tripod } = load('./view');
  const setup = JSON.parse(
    execFileSync(
      'python',
      [
        '-c',
        `
import json,math
from app.game import ridge_party
from app.game.ridge_scenery import AREAS
from app.ridge_map import world
def sample(area):
    w=world(area)
    cases=[]
    for site in w.data['places']:
        x,z=site['x'],site['z']
        a,b=math.sin(site['yaw']),math.cos(site['yaw'])
        crew=[]
        for i in range(6):
            u=x+(i-2.5)*b
            v=z+(i-2.5)*a
            crew.append(dict(x=u,y=w.ground(u,v),z=v,online=True))
        for i,aspect in enumerate((.45,.78,1,1.33,1.7,2,2.35,3)):
            lens=dict(yaw=site['yaw']+i*.71, pitch=-.78+.15*i, aspect=aspect, zoom=1)
            seat=i%len(crew)
            result=ridge_party.tripod(w,crew[seat],lens,crew)
            cases.append(dict(seat=seat,lens=lens,crew=crew,result=result))
    return dict(data=w.data,cases=cases)
print(json.dumps([sample(k) for k in AREAS]))
`,
      ],
      { encoding: 'utf8', cwd: new URL('../server/', import.meta.url), maxBuffer: 16 * 1024 * 1024 },
    ),
  );
  let count = 0;
  for (const { data, cases } of setup) {
    const place = new Valley(data);
    for (const { seat, lens, crew, result } of cases) {
      const actual = tripod(place, crew[seat], lens, crew);
      assert.equal(!!actual, !!result, data.name);
      if (!result) continue;
      assert.ok(Math.abs(actual.pitch - result[1]) < 1e-7);
      actual.eye.forEach((n, i) => assert.ok(Math.abs(n - result[0][i]) < 1e-7));
      count++;
    }
  }
  assert.ok(count > 300);
});

test('静止恢复画质，转身、滑步、跳跃和切镜头立刻退出静止状态', () => {
  const { ViewRest } = load('budget');
  const rest = new ViewRest();
  const frame = { trip: { ...initial }, lens: { yaw: 0, pitch: 0.18 }, speed: 0, photo: false };
  assert.equal(rest.standing(0, frame), false);
  assert.equal(rest.standing(348, frame), false);
  assert.equal(rest.standing(367, frame), true);
  let now = 386;
  for (const edit of [
    () => (frame.lens.yaw += 0.015),
    () => (frame.lens.pitch -= 0.013),
    () => (frame.trip.x -= 0.2),
    () => (frame.trip.z += 0.2),
    () => (frame.trip.y -= 0.08),
  ]) {
    edit();
    assert.equal(rest.standing(now, frame), false);
    assert.equal(rest.standing(now + 398, frame), true);
    now += 421;
  }
  assert.equal(rest.standing(now, { ...frame, speed: 4 }), false);
  assert.equal(rest.standing(now + 466, { ...frame, trip: { ...initial, vy: 1 } }), false);
  assert.equal(rest.standing(now + 938, { ...frame, photo: true }), false);
  assert.equal(rest.standing(now + 1445, { ...frame, shot: {} }), false);
});

const scenery = JSON.parse(
  gunzipSync(readFileSync(new URL('../server/app/game/ridge_vistas/songhu.land', import.meta.url))),
);

test('远景解码拒绝错版、截断、非法编码和异常的太阳方向', () => {
  const { skyline } = load('terrain');
  assert.equal(skyline(undefined, 385), undefined);
  for (const change of [
    { version: 2 },
    { growth: 0 },
    { sun: [0, 0, 0] },
    { sun: [1, -1, 0] },
    { extra: 42 },
    { light: scenery.light.slice(4) },
    { elevations: '!' + scenery.elevations.slice(1) },
  ])
    assert.throws(() => skyline({ ...scenery, ...change }, 385), /山谷|山脊/);
});

test('山体接缝在各级细节下两两吻合，行走高程不变，树根与岩层使用同一位移', () => {
  const v = new Valley({ ...world, area: 'songhu', vista: scenery });
  const { skyline, mountains } = load('terrain');
  const shape = load('strata').strata(v);
  const sky = skyline(scenery, v.side);
  const { mirrorWeight } = load('ripples');
  assert.equal(mirrorWeight(53), 1);
  assert.equal(mirrorWeight(122), 0);
  assert.equal(mirrorWeight(87.5), 0.5);
  const calls = [];
  let data, index;
  const device = {
    gl: {
      bindVertexArray() {},
      drawElements(_, count, type, offset) {
        calls.push([offset / 4, count]);
      },
    },
    buffer(vertices, layout) {
      assert.deepEqual([...layout], [3, 3, 2, 1]);
      data = vertices;
      return {};
    },
    indices(_mesh, values) {
      index = values;
    },
  };
  const hills = mountains(device, v, sky, shape);
  const stride = 9,
    size = data.length / stride;
  assert.ok(size < 255000 && size > v.side ** 2);
  let inside = 0;
  for (let i = 0; i < data.length; i += stride) {
    const x = data[i],
      z = data[i + 2];
    if (!(data[i + 6] >= 0 && data[i + 6] <= 1 && data[i + 7] >= 0 && data[i + 7] <= 1))
      assert.fail('天光或日照越界');
    if (Math.max(Math.abs(x), Math.abs(z)) <= 576) {
      const k = (z / 3 + 192) * 385 + x / 3 + 192;
      if (data[i + 1] !== v.heights[k]) assert.fail('内圈高度发生变化');
      if (k % 421 === 0) assert.equal(data[i + 8], shape.anchor(x, z));
      inside++;
    }
  }
  assert.equal(inside, v.side ** 2);
  for (const id of index) if (id >= size) assert.fail('网格索引越界 ' + id);
  const lines = new Set();
  for (let i = -336; i <= 336; i += 48) {
    const beyond = Math.max(0, Math.abs(i) - 192);
    lines.add(Math.fround(i * 3 + Math.sign(i) * beyond * beyond * scenery.growth));
  }
  const boundary = Math.abs(data[0]);
  for (const [eye, scale] of [
    [[7, 24, 190], 1.08],
    [[-390, 76, 484], 4.1],
    [[455, 28, 3], 0.47],
  ]) {
    const edges = new Map();
    function edge(a, b) {
      const x = data[a * stride],
        z = data[a * stride + 2];
      if (
        !(x === data[b * stride] && lines.has(x) && Math.abs(x) !== boundary) &&
        !(z === data[b * stride + 2] && lines.has(z) && Math.abs(z) !== boundary)
      )
        return;
      const key = Math.min(a, b) * size + Math.max(a, b);
      edges.set(key, (edges.get(key) || 0) + 1);
    }
    calls.length = 0;
    hills.draw(() => true, eye, scale);
    assert.equal(calls.length, 196);
    for (const [start, count] of calls) {
      assert.ok(count > 0 && start + count <= index.length);
      for (let i = start; i < start + count; i += 3) {
        const a = index[i],
          b = index[i + 1],
          c = index[i + 2];
        const x = data[a * stride],
          z = data[a * stride + 2];
        const area =
          (data[b * stride + 2] - z) * (data[c * stride] - x) -
          (data[c * stride + 2] - z) * (data[b * stride] - x);
        if (!(area > 0)) assert.fail('山体三角形反向或退化');
        edge(a, b);
        edge(b, c);
        edge(c, a);
      }
    }
    assert.ok(edges.size > 8000);
    for (const count of edges.values()) if (count !== 2) assert.fail('细节层级之间有裂口或叠面');
  }
});

test('四格枝叶贴图在重进时一致，边缘透明，枝梗从左侧中心接入', () => {
  const { twigs } = load('twigs');
  const { rgba, width, height } = twigs();
  assert.ok(rgba.byteLength <= 768 * 1024);
  assert.deepEqual(twigs().rgba, rgba);
  const w = width / 2,
    h = height / 2;
  for (let cell = 0; cell < 4; cell++) {
    const left = (cell % 2) * w,
      top = Math.floor(cell / 2) * h;
    const alpha = (u, v) => rgba[((v + top) * width + left + u) * 4 + 3];
    let covered = 0;
    for (let v = 0; v < h; v++)
      for (let u = 0; u < w; u++) {
        if (!alpha(u, v)) continue;
        if (u < 2 || u >= w - 2 || v < 2 || v >= h - 2) assert.fail('叶片越过格子边缘');
        covered++;
      }
    assert.ok(covered > w * h * 0.084 && covered < w * h * 0.81);
    assert.equal(alpha(2, h / 2), 255);
  }
});

test('竹丛与阔叶树从同一根点分枝，远近画质保留秆数与朝向', () => {
  const { broadTree, isBamboo } = load('branches');
  const { seeded } = load('../cape/space');
  assert.equal(isBamboo('dunhuang', 0), false);
  assert.equal(isBamboo('guilin', 0), true);
  const root = [4, 3, -9];
  for (const bamboo of [true, false]) {
    const render = (close) => {
      const tips = [],
        bases = [];
      let count = 0;
      const quad = (center, vertices, uv, type, tint, h) => {
        assert.equal(center, root);
        assert.equal(h, 12);
        assert.ok(vertices.flat().every(Number.isFinite) && uv.every(Number.isFinite) && tint > 0);
        count++;
        if (type === 1) {
          assert.ok(uv[0] >= 0 && uv[2] <= 1);
          assert.equal(uv[1] < 0.5, bamboo);
          assert.equal(uv[3] < 0.5, bamboo);
          return;
        }
        assert.equal(type, bamboo ? 4 : 3);
        if (vertices[0][1] < 0) bases.push(vertices[0][1]);
        if (type === 4 && vertices[2][1] > h * 0.9) tips.push(vertices[2][1]);
      };
      broadTree({ quad }, root, 12, bamboo, seeded(734), close);
      assert.ok(count < 500);
      return { count, bases: [...new Set(bases)], tips: [...new Set(tips)] };
    };
    const low = render(false),
      high = render(true);
    assert.ok(high.count > low.count);
    assert.equal(high.bases.length, bamboo ? 7 : 1);
    assert.deepEqual(high.bases, low.bases);
    assert.deepEqual(high.tips, low.tips);
  }
});

test('植被按相机和阴影视锥独立筛选，剔除远块并正确合并两种索引', () => {
  const { PlantRanges } = load('plantRanges');
  const ranges = new PlantRanges(),
    calls = [];
  const gl = {
    UNSIGNED_SHORT: 5123,
    TRIANGLES: 4,
    bindVertexArray() {},
    drawElements(mode, n, type, offset) {
      calls.push([n, type, offset]);
    },
  };
  const buffer = { array: {}, count: 2000, elements: { type: 5123 } };
  const quad = (x) =>
    Float32Array.from([0, 1, 2, 3].flatMap((i) => [x, 0, 0, i % 2, Math.floor(i / 2), 0]));
  const tree = quad(1);
  const at = (data, i) => ranges.add(data, i * 24, 6);
  const render = (visible, eye = [0, 0, 0]) => {
    calls.length = 0;
    ranges.draw({ gl }, buffer, visible, eye, 26);
    return calls;
  };
  at(new Float32Array(), 0);
  at(quad(74), 0);
  at(quad(-8), 1);
  at(tree, 3);
  at(quad(5), 120);
  assert.deepEqual(
    render(() => true),
    [
      [18, 5123, 12],
      [6, 5123, 1440],
    ],
  );
  assert.deepEqual(
    render((x) => x > 0),
    [
      [6, 5123, 36],
      [6, 5123, 1440],
    ],
  );
  assert.deepEqual(
    render(() => false),
    [],
  );
  assert.deepEqual(
    render(() => true, [74, 0, 0]),
    [[6, 5123, 0]],
  );
  ranges.reset();
  buffer.elements.type = 5125;
  at(tree, 22);
  assert.deepEqual(
    render(() => true),
    [[6, 5125, 528]],
  );
  ranges.reset();
  assert.deepEqual(
    render(() => true),
    [],
  );
});

test('远处沙梁在坐标边界收平，沿湖植被与玩家仍沿用行走网格', () => {
  const pack = JSON.parse(
    gunzipSync(
      readFileSync(new URL('../server/app/game/ridge_maps/dunhuang.land', import.meta.url)),
    ),
  );
  const v = new Valley({ ...world, ...pack, area: 'dunhuang', vista: scenery });
  const before = v.heights.slice();
  const shape = load('strata').strata(v);
  assert.deepEqual(v.heights, before);
  let crests = 0;
  for (let i = 0; i < before.length; i++) {
    const rise = shape.profile[i] - before[i];
    const vtx = shape.vertex(i);
    if (!Number.isInteger(vtx) || vtx < 0 || vtx > 16777215) assert.fail('位移编码越界');
    if (
      (i < v.side ||
        i >= before.length - v.side ||
        i % v.side === 0 ||
        i % v.side === v.side - 1) &&
      vtx !== 0
    )
      assert.fail('地形边缘不连续');
    if (before[i] <= 0 && vtx !== 0) assert.fail('改变了湖岸');
    if (vtx !== 0 && Math.abs((((vtx >> 8) & 255) - 128) * 1.25 - rise) > 0.626)
      assert.fail('远山高差超出编码范围');
    if (i < v.half * v.side && rise > 1) crests++;
  }
  assert.ok(crests > 1200);
  for (const [, x, z] of v.data.objects) assert.equal(shape.anchor(x, z), 0);
});
