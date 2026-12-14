import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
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
