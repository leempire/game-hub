import type { LandscapeArt } from '../ridge/scene';
import { angle, bearing, clamp, meters } from '../ridge/world';
import type { Action, Driver, FarmFrame, Match, Options, Panel, Request, Truck, UI } from './types';
import { amount, Farmland } from './farm';

export type Sounds = {
  resume: () => void;
  silence: () => void;
  dispose: () => void;
  play: (name: 'mill' | 'rare' | 'upgrade' | 'gust' | 'festival' | 'whistle') => void;
  mix: (speed: number, gather: boolean, wind: boolean) => void;
};
const directions = ['a', 's', 'd', 'w', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
const keys = new Set([
  ...directions,
  'q',
  'e',
  'r',
  'b',
  'v',
  'm',
  'h',
  'j',
  'k',
  't',
  ' ',
  'escape',
  'p',
  'x',
]);
const pitch = [-0.263, -0.94, -0.127];

type Revenue = { at: number; stock: number };
type Vehicle = Truck & { fromX: number; fromZ: number; span: number; turn: number };
function vehicle(driver: Driver): Vehicle {
  return {
    driver,
    x: driver.x,
    z: driver.z,
    yaw: driver.yaw,
    speed: driver.speed,
    meters: 0,
    fromX: driver.x,
    fromZ: driver.z,
    span: 0.1,
    turn: driver.yaw,
  };
}

export class Drive {
  private listeners = new Set<() => void>();
  private state!: UI;
  private ready = false;
  private percent = 0;
  private online = true;
  private hidden = false;
  private disposed = false;
  private match: Match;
  private me: Driver;
  private cars = new Map<number, Vehicle>();
  private channelAge = 0;
  private count = 0;
  private seq = 0;
  private previous: [number, number] = [0, 0];
  private next = 0;
  private since = 0;
  private keys = new Set<string>();
  private stick: [number, number] = [0, 0];
  private pointer?: readonly [number, number];
  private heading = 0;
  private pitch = pitch[0];
  private view = 0;
  private mark = -1;
  private seek = -1;
  private cruise = false;
  private lookUntil = 0;
  private panel: Panel = null;
  private back: Panel = null;
  private pending = -1;
  private pendingFrame = 0;
  private needReport = false;
  private nextAudio = 0;
  private waiting = false;
  private millAngle: number[];
  private clock = 0;
  private report = 0;
  private message = '';
  private until = 0;
  private grainUntil = 0;
  private gain = 0;
  private rate = 0;
  private samples: Revenue[] = [];
  private frameStamp = 0;
  private frames = 0;
  private fps = 0;
  constructor(
    readonly v: Farmland,
    initial: Match,
    readonly uid: number,
    private options: Options,
    private send: (payload: Request) => boolean,
    private audio: Sounds,
    private remember: (o: Options) => void,
    readonly art: LandscapeArt,
  ) {
    this.match = initial;
    this.me = initial.players.find((p) => p.id === uid)!;
    this.heading = this.me.yaw;
    this.millAngle = v.data.places.map(() => 0);
    this.sync(initial);
    if (!this.me.area)
      this.hint(
        initial.train
          ? '赤岩高原 · 进田备货，打开地图看班次'
          : initial.flow
            ? '云溪梯田 · 分区收割启动水车'
            : '向前开进麦田 · 试试巡航和顺风',
        6,
      );
    this.publish();
  }
  get = () => this.state;
  get adaptive() {
    return this.options.adaptive;
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  private publish() {
    if (this.disposed) return;
    const p = this.me;
    this.needReport = false;
    this.state = {
      me: p,
      match: this.match,
      field: this.v.locate(p.x, p.z),
      active: !this.match.finished,
      percent: this.percent,
      ready: this.ready,
      connected: this.online,
      panel: this.panel,
      mark: this.mark,
      seek: this.seek,
      revision: this.count,
      options: this.options,
      view: this.view,
      heading: this.heading,
      cruise: this.cruise,
      stick: this.stick,
      notice: this.clock < this.until ? this.message : '',
      rate: this.rate,
      gain: this.grainUntil > this.clock ? this.gain : 0,
      fps: this.fps,
      pending: this.pending,
      windReady: this.match.frame >= p.ready,
    };
    this.listeners.forEach((fn) => fn());
  }
  private hint(message: string, seconds = 2.6) {
    this.message = message;
    this.until = this.clock + seconds;
  }
  private sound() {
    if (
      this.options.sound &&
      this.ready &&
      !this.hidden &&
      this.online &&
      !this.disposed &&
      !this.match.finished
    ) {
      this.audio.resume();
    } else this.audio.silence();
  }
  private canDrive() {
    return this.online && this.ready && !this.hidden && !this.panel && !this.disposed && !this.match.finished;
  }
  private command(op: Action, args: { index?: number; level?: number; revision?: number } = {}) {
    if (this.online && !this.disposed && !this.match.finished)
      return this.send({ type: 'harvest_action', seed: this.match.seed, op, ...args });
    return false;
  }
  // 只接受权威快照。每份增量都带上一次入队帧，不连续时请求一份完整地块。
  sync(msg: Match, op?: Action) {
    if (this.disposed || this.match.seed !== msg.seed) return;
    if (!msg.full && (this.waiting || msg.base !== this.match.frame)) {
      if (!this.waiting) this.waiting = this.command('sync');
      return;
    }
    const me = msg.players.find((p) => p.id === this.uid);
    if (!me || me.departed) return;
    const prev = this.me,
      before = this.match;
    const reset = msg.full && (this.waiting || !this.online || msg.frame < before.frame);
    const hz = this.v.rules.rate,
      initial = this.cars.size === 0;
    this.waiting = false;
    this.online = true;
    this.seq = Math.max(this.seq, me.seq);
    this.v.receive(msg);
    if (reset) {
      this.samples = [];
      this.pending = -1;
      this.heading = me.yaw;
      this.clear();
      this.sound();
    }
    for (const p of msg.players) {
      if (p.departed) {
        this.cars.delete(p.id);
        continue;
      }
      const car = this.cars.get(p.id);
      if (!car || reset || meters(car, p) > 12 || (p.id === this.uid && op === 'home')) {
        this.cars.set(p.id, vehicle(p));
        continue;
      }
      if (p.id !== this.uid || p.pilot) {
        car.fromX = car.x;
        car.fromZ = car.z;
        car.turn = car.yaw;
        car.span = clamp((msg.frame - before.frame) / hz, 0.05, 0.22);
      }
      car.driver = p;
    }
    this.channelAge = 0;
    this.match = msg;
    this.me = me;
    if (
      op === 'modify' ||
      op === 'draft' ||
      op === 'cook' ||
      op === 'buy' ||
      op === 'research' ||
      op === 'assign' ||
      op === 'navigator' ||
      op === 'seal' ||
      op === 'invest' ||
      op === 'work' ||
      op === 'dispatch' ||
      msg.frame > this.pendingFrame + hz * 3
    )
      this.pending = -1;
    if (op === 'navigator' || op === 'invest' || op === 'seal') {
      this.audio.play('upgrade');
      this.hint(op === 'invest' ? '印记已生效' : op === 'seal' ? '丰收印 +1' : '导航仪已升级');
    }
    if (op === 'cook' || op === 'draft') this.audio.play('upgrade');
    if (op === 'modify') {
      this.audio.play('upgrade');
      this.hint('风仪改造已生效', 2);
    }
    if (op === 'assign' && me.career && this.v.data.career) {
      this.audio.play('upgrade');
      this.hint('岗位生效 · ' + this.v.data.career.jobs[me.career.job].name, 2.1);
    }
    if ((op === 'work' || op === 'dispatch') && me.pilot) {
      this.mark = this.seek = -1;
      this.lookUntil = 0;
      this.hint(me.pilot.follow ? '按订单换田 · 推摇杆接管' : '自动作业 · 推摇杆接管');
      if (this.panel === 'map') this.resume();
      if (this.hidden || this.panel === 'pause') this.command('brake');
    } else if (op === 'brake') {
      this.hint('已停止作业', 1.45);
    }
    if (op === 'home') {
      this.heading = 0;
      this.mark = -1;
      this.hint('已回到谷仓');
      this.count++;
    }
    if (!initial && !reset) {
      const k = me.kitchen,
        book = this.v.data.kitchen;
      if (k && book && prev.kitchen && k.until > prev.kitchen.until && k.active >= 0) {
        this.audio.play('mill');
        if (this.clock >= this.until)
          this.hint(
            book.recipes[k.active].name + '出炉 · ' + book.recipes[k.active].duration + ' 秒加成',
            2.2,
          );
      } else if (
        k &&
        book &&
        prev.kitchen &&
        !k.revision &&
        k.stock.some(Boolean) &&
        !prev.kitchen.stock.some(Boolean)
      ) {
        this.hint('第一袋粉已磨好 · 到研究页选配方', 3.3);
      }
      if (me.area > prev.area) {
        const plus = me.stock - prev.stock - (me.assisted - prev.assisted);
        this.gain = (this.clock < this.grainUntil - 0.42 ? this.gain : 0) + plus;
        this.grainUntil = this.clock + 0.56;
        if (me.rare > prev.rare) this.audio.play('rare');
      }
      if (op === 'buy') {
        const at = me.levels.findIndex((level, i) => level > prev.levels[i]);
        if (at >= 0) this.hint(this.v.data.upgrades[at].name + ' · ' + me.levels[at] + ' 级', 1.7);
        this.audio.play('upgrade');
      }
      if (op === 'research') {
        const branch = me.tech?.findIndex((t, i) => t > (prev.tech?.[i] ?? 0)) ?? -1;
        const choice = this.v.data.research?.tracks[branch]?.nodes[(me.tech?.[branch] ?? 0) - 1];
        if (choice) this.hint('已掌握 · ' + choice[0], 1.9);
        this.audio.play('upgrade');
      }
      if (op === 'wind') {
        this.audio.play('gust');
        this.hint('顺风 · 收成 ×' + me.rate / this.v.data.upgrades[2].levels[me.levels[2]], 1.9);
      }
      if (msg.order && before.order && msg.order.batch > before.order.batch) {
        const found = (me.papers ?? 0) > (prev.papers ?? 0);
        this.hint('交付第 ' + msg.order.batch + ' 单 · 全队丰收' + (found ? ' · 图纸 +1' : ''), 3.4);
        this.audio.play('mill');
      }
      if (msg.years && before.years && msg.years.index > before.years.index) {
        this.hint(
          '第 ' + (msg.years.index + 1) + ' 年 · ' + this.v.data.crops[msg.years.crop].name + ' 丰产',
          4.2,
        );
        this.audio.play('festival');
        this.count++;
      } else if (msg.mills > before.mills && !msg.finished) {
        this.hint(this.v.data.places[msg.mills - 1].name + '复工 · 全队 ×' + msg.bonus, 3.6);
        this.audio.play('mill');
        this.count++;
      } else if (!prev.coins && !prev.stock && me.stock > 0)
        this.hint('收获 +' + amount(me.stock) + ' · 继续向前', 1.6);
    }
    if (!initial && !reset && msg.pilot_ready && !before.pilot_ready) {
      this.hint('地图已解锁自动收割 · 图纸 +1', 3.8);
    } else if (
      msg.years &&
      before.years?.index === msg.years.index &&
      msg.years.earned > before.years.earned
    ) {
      this.hint('丰收印 +1 · 到研究页投入', 3.4);
    }
    if (!initial && !reset && msg.train && before.train && msg.train.no > before.train.no) {
      const t = msg.train;
      this.hint(
        t.last.length
          ? '列车发车 · ' + t.last.length + ' 节 · 收割 +' + (t.permanent + t.extra) + '%'
          : '余粮已保留 · 地图查看下班列车',
        3,
      );
      this.audio.play('whistle');
    }
    if (!initial && !reset && msg.flow && msg.flow.opened > (before.flow?.opened ?? 0)) {
      const water = msg.flow;
      const i = water.progress.findIndex(
        (n, k) => n >= water.goal && (before.flow?.progress[k] ?? 0) < water.goal,
      );
      const gate = this.v.data.flow?.wheels[i]?.name ?? '水车';
      this.hint(
        (water.opened === water.progress.length ? '全线通水' : gate + '开闸') +
          ' · 收割 +' +
          water.bonus +
          '%',
        3.35,
      );
      this.audio.play('festival');
    }
    if (!this.samples.length || this.samples[this.samples.length - 1].at < msg.frame)
      this.samples.push({ at: msg.frame, stock: me.stock });
    while (this.samples.length > 1 && this.samples[1].at <= msg.frame - hz * 3) this.samples.shift();
    const first = this.samples[0];
    this.rate = Math.round((Math.max(0, me.stock - first.stock) * hz) / Math.max(hz, msg.frame - first.at));
    if (this.mark >= 0 && this.v.locate(me.x, me.z) === this.mark) {
      this.hint('到达' + this.v.data.fields[this.mark].name);
      this.mark = -1;
    }
    if (msg.relics) {
      const item = msg.relics.pieces[this.seek];
      const found = msg.relics.count - (before.relics?.count ?? 0);
      if (item?.by != null) this.seek = -1;
      if (!initial && found > 0 && !msg.finished) {
        const n = msg.relics.count;
        this.hint(
          (n === msg.relics.pieces.length ? '风仪复原' : '风仪 ' + n + '/' + msg.relics.pieces.length) +
            ' · 铜齿 +' +
            found +
            ' · 地图里改造',
          3.9,
        );
        this.audio.play('festival');
      } else if (item?.x != null && before.relics?.pieces[this.seek]?.x == null) {
        this.hint('发现零件 · 点方向箭头对准', 2.6);
        this.audio.play('rare');
      }
    }
    if (msg.finished) {
      this.panel = null;
      this.clear();
      this.audio.silence();
      if (!initial && this.options.sound && !this.hidden) {
        this.audio.resume();
        this.audio.play('festival');
      }
      this.count++;
    }
    // 地块增量按序接收。网络峰值期间不要为每一条快照重绘 UI、操纵音轨。
    // 进入面板时计时器仍推进。控制、购买、重连、结算单独立即刷新。
    this.needReport = true;
    if (
      initial ||
      op ||
      reset ||
      msg.finished ||
      msg.mills !== before.mills ||
      msg.flow?.opened !== before.flow?.opened ||
      msg.train?.no !== before.train?.no ||
      msg.years?.index !== before.years?.index ||
      this.state.pending !== this.pending
    )
      this.publish();
  }
  offline() {
    this.online = false;
    this.pending = -1;
    this.clear();
    this.sound();
    this.publish();
  }
  error(message: string) {
    this.pending = -1;
    this.waiting = false;
    this.hint(message, 3);
    this.publish();
  }
  move(x: number, y: number) {
    if (!this.canDrive()) return;
    const len = Math.hypot(x, y);
    const old = this.stick;
    this.stick = len < 0.105 ? [0, 0] : [x / Math.max(1, len), y / Math.max(1, len)];
    if (len > 0.1) this.cruise = false;
    this.input(!len || (!old[0] && !old[1]));
    this.publish();
  }
  look(pos: readonly [number, number] | null | undefined, w: number, h: number) {
    if (!pos || !this.canDrive()) {
      this.pointer = undefined;
      return;
    }
    if (this.pointer) {
      this.lookUntil = this.clock + 3.4;
      const k = 2.25 / Math.max(240, Math.min(w, h) * 1.14);
      this.heading = angle(this.heading + (pos[0] - this.pointer[0]) * k);
      this.pitch = clamp(this.pitch - (pos[1] - this.pointer[1]) * k, -1.35, this.view === 2 ? 0.95 : 0.21);
    }
    this.pointer = [...pos];
  }
  keyDown(key: string, repeat = false) {
    if (!this.canDrive() || !keys.has(key)) return false;
    if (this.keys.has(key) || repeat) return true;
    this.keys.add(key);
    if (directions.includes(key)) {
      this.cruise = false;
      this.input(true);
      this.publish();
    }
    if (key === 'b') this.open('garage');
    if (key === 't' && this.match.order && this.v.data.research) this.open('lab');
    if (key === 'm') this.open('map');
    if (key === 'j' && this.match.rush && this.me.draft && this.v.data.rush) this.open('rush');
    if (key === 'k' && this.match.millhouse && this.v.data.kitchen) this.open('kitchen');
    if (key === 'h' && this.v.data.relics && this.match.relics) this.open('hunt');
    if (key === 'p' || key === 'escape') this.open('pause');
    if (key === ' ') this.wind();
    if (key === 'v') this.camera();
    if (key === 'r') this.auto();
    if (key === 'x') this.align();
    return true;
  }
  keyUp(key: string) {
    this.keys.delete(key);
    if (directions.includes(key)) this.input(true);
  }
  private clear() {
    this.cruise = false;
    this.keys.clear();
    this.pointer = undefined;
    this.stick = [0, 0];
    this.input(true);
  }
  private input(force = false) {
    if (this.disposed || this.match.finished || !this.online) return;
    const held = (k: string) => Number(this.keys.has(k));
    let x = 0,
      z = 0;
    if (this.canDrive()) {
      x = this.stick[0] + held('d') - held('a') + held('arrowright') - held('arrowleft');
      z = this.stick[1] + held('s') - held('w') + held('arrowdown') - held('arrowup') - Number(this.cruise);
    }
    const k = 100 / Math.max(1, Math.hypot(x, z)),
      c = Math.cos(this.heading),
      s = Math.sin(this.heading);
    const dx = Math.round((x * c - z * s) * k),
      dz = Math.round((x * s + z * c) * k);
    const changed = dx !== this.previous[0] || dz !== this.previous[1];
    if (!changed && (!(dx || dz) || this.clock < this.since + 0.36)) return;
    if (!force && this.clock < this.next) return;
    if (this.send({ type: 'harvest_drive', dx, dz, seed: this.match.seed, seq: ++this.seq })) {
      this.previous = [dx, dz];
      this.next = this.clock + 0.044;
      this.since = this.clock;
    }
  }
  loading(n: number) {
    this.percent = n;
    this.publish();
  }
  setReady(ready: boolean) {
    this.ready = ready;
    this.percent = ready ? 100 : 0;
    this.clear();
    this.sound();
    this.publish();
  }
  suspend(hidden: boolean) {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    if (hidden && !this.panel && this.ready && !this.match.finished) this.open('pause');
    else if (hidden && this.me.pilot) this.command('brake');
    this.clear();
    this.sound();
    this.publish();
  }
  open(panel: Exclude<Panel, null>) {
    if (this.match.finished || this.panel === panel) return;
    if ((panel === 'pause' || panel === 'exit') && this.me.pilot) this.command('brake');
    if (
      panel === 'rush' ||
      panel === 'kitchen' ||
      panel === 'hunt' ||
      panel === 'garage' ||
      panel === 'lab' ||
      panel === 'map'
    )
      this.until = 0;
    this.back = this.panel === 'pause' ? 'pause' : null;
    this.panel = panel;
    this.clear();
    this.audio.silence();
    if (this.options.sound && !this.hidden && this.online) this.audio.resume();
    this.publish();
  }
  close() {
    this.panel = this.back;
    this.back = null;
    this.sound();
    this.publish();
  }
  private resume() {
    this.back = null;
    this.close();
  }
  option<K extends keyof Options>(key: K, value: Options[K]) {
    this.options = { ...this.options, [key]: value };
    this.remember(this.options);
    if (key === 'quality') {
      this.ready = false;
      this.percent = 0;
    }
    this.sound();
    this.publish();
  }
  wind() {
    if (this.canDrive() && this.me.ready <= this.match.frame) this.command('wind');
  }
  buy(index: number) {
    if (this.panel !== 'garage' || this.pending !== -1) return;
    const level = this.me.levels[index];
    if (this.command('buy', { index, level })) {
      this.pending = index;
      this.pendingFrame = this.match.frame;
      this.publish();
    }
  }
  research(index: number) {
    if (this.panel !== 'lab' || this.pending !== -1 || !this.match.order) return;
    const level = this.me.tech?.[index];
    if (level != null && this.command('research', { index, level })) {
      this.pending = this.v.data.upgrades.length + index;
      this.pendingFrame = this.match.frame;
      this.publish();
    }
  }
  assign(index: number) {
    const badge = this.me.career;
    if (!badge || this.panel !== 'lab' || this.pending !== -1) return;
    if (this.command('assign', { index, revision: badge.revision })) {
      this.pending = this.v.data.upgrades.length + 20 + index;
      this.pendingFrame = this.match.frame;
      this.publish();
    }
  }
  invest(index?: number) {
    if (this.panel !== 'lab' || this.pending !== -1 || !this.match.years) return;
    const level = index == null ? this.me.extra_seals : this.me.seals?.[index];
    if (level != null && this.command(index == null ? 'seal' : 'invest', { index, level })) {
      this.pending = this.v.data.upgrades.length + 12 + (index ?? -1);
      this.pendingFrame = this.match.frame;
      this.publish();
    }
  }
  tune() {
    const level = this.me.navigator;
    if (this.panel !== 'map' || level == null || this.pending !== -1) return;
    if (this.command('navigator', { level })) {
      this.pending = this.v.data.upgrades.length + 10;
      this.pendingFrame = this.match.frame;
      this.publish();
    }
  }
  work(index?: number) {
    if (this.panel !== 'map' || this.pending !== -1) return;
    if (this.command(index === undefined ? 'dispatch' : 'work', { index })) {
      this.pending = this.v.data.upgrades.length + 11;
      this.pendingFrame = this.match.frame;
      this.publish();
    }
  }
  brake() {
    if (this.me.pilot) this.command('brake');
  }
  home() {
    if (this.command('home')) this.resume();
  }
  draft(index: number) {
    const d = this.me.draft;
    if (!d || this.panel !== 'rush' || this.pending !== -1 || !d.available || (index === -1 && !d.rerolls))
      return;
    if (this.command('draft', { index, revision: d.revision })) {
      this.pending = this.v.data.upgrades.length + 25;
      this.pendingFrame = this.match.frame;
      this.publish();
    }
  }
  cook(index: number) {
    const k = this.me.kitchen;
    if (!k || this.panel !== 'kitchen' || this.pending !== -1 || index === k.next) return;
    if (this.command('cook', { index, revision: k.revision })) {
      this.pending = this.v.data.upgrades.length + 24;
      this.pendingFrame = this.match.frame;
      this.publish();
    }
  }
  fieldFor(crop: number) {
    const best = this.recommend(crop);
    if (best >= 0) this.destination(best);
  }
  recommend(crop: number) {
    let best = -1,
      cost = Infinity;
    const me = this.me,
      m = this.match,
      v = this.v;
    v.data.fields.forEach((f, i) => {
      if (f.crop !== crop) return;
      const score =
        meters(v.center(i), me) +
        220 * (1 - v.uncut(i, m.frame)) +
        180 * m.players.filter((p) => p.id !== me.id && p.online && p.pilot?.field === i).length;
      if (score < cost) {
        cost = score;
        best = i;
      }
    });
    return best;
  }
  modify(i: number) {
    const level = this.me.mods?.[i];
    if (this.panel !== 'hunt' || this.pending !== -1 || level == null || !this.me.gears) return;
    if (this.command('modify', { index: i, level })) {
      this.pending = this.v.data.upgrades.length + 19 + i;
      this.pendingFrame = this.match.frame;
      this.publish();
    }
  }
  seekPiece(i: number) {
    if (i !== -1 && this.match.relics?.pieces[i]?.by != null) return;
    this.brake();
    this.mark = -1;
    this.seek = i;
    this.align();
    this.resume();
  }
  target() {
    const item = this.match.relics?.pieces[this.seek];
    if (!item || item.by != null) return null;
    if (item.x != null && item.z != null) {
      return { name: this.v.data.relics?.names[this.seek] ?? '零件', x: item.x, z: item.z };
    }
    return this.v.center(item.field);
  }
  destination(i: number) {
    this.brake();
    this.seek = -1;
    this.mark = i;
    this.align();
    this.resume();
  }
  align() {
    const site = this.target() ?? (this.mark >= 0 ? this.v.center(this.mark) : null);
    this.heading = site ? bearing(this.me.x, this.me.z, site) : this.me.yaw;
    this.pitch = pitch[this.view];
    this.publish();
  }
  auto() {
    if (!this.canDrive()) return;
    if (this.me.pilot) {
      this.brake();
      return;
    }
    const was = this.cruise;
    this.clear();
    this.cruise = !was;
    this.input(true);
    this.hint(this.cruise ? '巡航中 · 滑动转向' : '巡航已关闭', 1.45);
    this.publish();
  }
  camera() {
    if (!this.canDrive()) return;
    this.view = (this.view + 1) % 3;
    this.pitch = pitch[this.view];
    this.hint(['跟车视角', '俯视视角', '驾驶视角'][this.view], 1.38);
    this.publish();
  }

  // 靠上一份服务器坐标校正本机短暂预测。收益、作物消失和升级反馈都等待服务端确认。
  private simulate(car: Vehicle, dt: number) {
    const p = car.driver;
    const x = car.x,
      z = car.z;
    if (p.id !== this.uid || (p.pilot && !this.previous[0] && !this.previous[1])) {
      const u = Math.min(1, this.channelAge / car.span);
      car.x = car.fromX + (p.x - car.fromX) * u;
      car.z = car.fromZ + (p.z - car.fromZ) * u;
      car.yaw = angle(car.turn + angle(p.yaw - car.turn) * u);
      car.speed = p.speed;
    } else {
      const [dx, dz] = this.previous,
        v = this.v;
      const speed = v.height(x, z) < 0.2 ? v.rules.swim : p.max_speed;
      const scale = speed * 0.01;
      const moving = this.canDrive() && !!(dx || dz) && this.channelAge < 0.24;
      const age = moving ? this.channelAge : 0;
      const ax = dx * scale,
        az = dz * scale;
      const acknowledged = p.seq >= this.seq || this.clock - this.since > 0.345;
      const ease = acknowledged ? 1 - Math.exp(-dt * 14) : 0;
      const advance = moving ? Math.min(dt, age) : 0;
      const a = clamp(x + ax * advance, -v.data.limit, v.data.limit);
      const b = clamp(z + az * advance, -v.data.limit, v.data.limit);
      const r = v.rules.radius;
      const validX = !v.blocked(a, v.ground(a, z) + 0.55, z, r);
      const validZ = !v.blocked(validX ? a : x, v.ground(validX ? a : x, b) + 0.55, b, r);
      const tx = validX ? a : x,
        tz = validZ ? b : z;
      car.x = tx + (p.x + (validX ? ax * age : 0) - tx) * ease;
      car.z = tz + (p.z + (validZ ? az * age : 0) - tz) * ease;
      const heading = moving ? Math.atan2(dx, -dz) : p.yaw;
      car.yaw = angle(car.yaw + angle(heading - car.yaw) * (1 - Math.exp(-dt * 17)));
      car.speed = p.speed;
    }
    car.meters += Math.hypot(car.x - x, car.z - z);
  }
  tick(elapsed: number, aspect: number): FarmFrame | null {
    if (this.hidden || this.disposed) return null;
    const dt = clamp(elapsed, 0, 0.16);
    this.clock += clamp(elapsed, 0, 1);
    this.channelAge += elapsed;
    if (!this.panel && !this.match.finished) {
      this.heading = angle(
        this.heading + 1.93 * dt * (Number(this.keys.has('e')) - Number(this.keys.has('q'))),
      );
      this.input();
      for (let i = 0; i < this.match.mills; i++)
        this.millAngle[i] = angle(this.millAngle[i] - dt * (0.62 + 0.043 * i));
    }
    for (const car of this.cars.values()) this.simulate(car, dt);
    const p = this.cars.get(this.uid)!;
    if (this.me.pilot && this.canDrive() && p.speed > 0.1) {
      if (this.pointer || this.keys.has('q') || this.keys.has('e')) this.lookUntil = this.clock + 3.4;
      if (this.clock >= this.lookUntil)
        this.heading = angle(this.heading + clamp(angle(p.yaw - this.heading), -2.35 * dt, 2.35 * dt));
    }
    if (this.clock >= this.nextAudio && this.canDrive() && this.options.sound) {
      this.nextAudio = this.clock + 0.12;
      this.audio.mix(this.me.speed, this.clock < this.grainUntil - 0.21, this.me.power > this.match.frame);
    }
    if (this.ready && this.clock >= this.report && !this.match.finished) {
      this.report = this.clock + (this.panel ? 0.19 : 0.12);
      if (
        this.needReport ||
        this.state.heading !== this.heading ||
        (this.state.notice && this.clock >= this.until) ||
        (this.state.gain && this.clock >= this.grainUntil) ||
        (this.options.counter && this.fps !== this.state.fps)
      )
        this.publish();
    }
    const height = this.v.ground(p.x, p.z);
    const overhead = this.view === 1;
    const zoomOut = Math.min(0.79, Math.max(0, 0.036 * (this.me.width - 6)));
    return {
      trucks: Array.from(this.cars.values()),
      uid: this.uid,
      millhouse: this.match.millhouse,
      mills: this.match.mills,
      millAngle: this.millAngle,
      flow: this.match.flow,
      train: this.match.train,
      railTime: this.match.frame / this.v.rules.rate + Math.min(0.14, this.channelAge),
      relics: this.match.relics,
      trip: { x: p.x, y: height, z: p.z, yaw: p.yaw, vy: 0, tick: this.match.frame, meters: p.meters },
      lens: { yaw: this.heading, pitch: this.pitch, zoom: 1, aspect },
      photo: this.view === 2,
      speed: p.speed,
      heading: p.yaw,
      clock: this.clock,
      mount: {
        distance: (overhead ? 15.1 : 11.6) * (aspect < 1 ? 1.21 : 1) * (1 + zoomOut),
        lift: overhead ? 1.32 : 1.55,
        anchor: 1.55,
        shoulder: 0,
        eyes: 2.5,
      },
    };
  }
  painted(now: number) {
    if (this.panel || !this.frameStamp) {
      this.frameStamp = now;
      this.frames = 0;
      return;
    }
    this.frames++;
    if (now - this.frameStamp > 875) {
      this.fps = Math.round((1000 * this.frames) / (now - this.frameStamp));
      this.frames = 0;
      this.frameStamp = now;
    }
  }
  dispose() {
    if (this.disposed) return;
    this.clear();
    this.disposed = true;
    this.audio.dispose();
    this.listeners.clear();
  }
}
