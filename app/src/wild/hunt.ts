import { angle, clamp, meters, type Order } from '../ridge/world';
import type { Quality } from '../ridge/view';
import type { LandscapeArt } from '../ridge/scene';
import { approach, arc, ledge } from './climb';
import { echo } from './pack';
import { copyWeather } from './weather';
import { copyPup } from './young';
import { destination, copyTrail, medals, duration } from './trails';
import { marked, timeOfDay } from './cycle';
import { daylight } from './daylight';
import { channel } from './channel';
import { fishDistance, swimTarget } from './swim';
import { diveTarget } from './air';
import type { WildFrame } from './art';
import {
  clone,
  step,
  record,
  replay,
  wind,
  factor,
  points,
  type Command,
  type Intent,
  type Wolf,
  type Habitat,
  type Save,
} from './sim';

export interface Options {
  adaptive: boolean;
  quality: Quality;
  sound: boolean;
  first: boolean;
  assist: boolean;
  sensitivity: number;
  fps: boolean;
}
export const defaults: Options = {
  adaptive: true,
  quality: 'high',
  sound: true,
  first: false,
  assist: true,
  sensitivity: 1,
  fps: false,
};
export type Panel =
  | 'pause'
  | 'leave'
  | 'map'
  | 'story'
  | 'cycle'
  | 'trials'
  | 'young'
  | 'weather'
  | 'learn'
  | 'sync'
  | 'settings'
  | 'controls'
  | null;
export interface Audio {
  resume(): void;
  silence(): void;
  mix(s: Wolf, swim: boolean): void;
  play(event: 'sniff' | 'jump' | 'catch' | 'hit' | 'howl' | 'reunion' | 'talent' | 'water' | 'alert'): void;
}
export interface Signal {
  index: number;
  kind: number;
  distance: number;
  heading: number;
  status: string;
  reach: number;
  landing?: number[];
  leap: boolean;
  close: boolean;
}
export interface Snapshot {
  ready: boolean;
  percent: number;
  active: boolean;
  panel: Panel;
  opts: Options;
  revision: number;
  wolf: Wolf;
  busy: boolean;
  yaw: number;
  signal: Signal | null;
  scent: boolean;
  filter: number;
  quarry: number;
  mark: number;
  thermal: number;
  shelf: number;
  shell: number;
  route: { x: number; z: number }[];
  mode: number;
  stick: [number, number];
  notice: string;
  error: string;
  saving: boolean;
  fps: number;
  wind: number;
  canLeap: boolean;
}
export function closest(w: Habitat, s: Wolf, filter = -1, prefer = -1) {
  let best = -1,
    dist = Infinity;
  for (let i = 0; i < s.beasts.length; i++) {
    const a = s.beasts[i];
    if (a.down || (filter >= 0 && w.data.spawns[i][0] !== filter)) continue;
    const range = s.water || s.sail ? fishDistance(s, a) : meters(a, s);
    // 掠过正上方后，下一次标记应优先落在前方视野，避免引导玩家反复掉头。
    const ahead = s.air || s.water ? Math.cos(s.yaw - Math.atan2(a.x - s.x, s.z - a.z)) : 1;
    const d = range * (i === prefer ? 0.73 : 1) * (ahead < 0.3 ? 2.3 - 2.5 * ahead : 1);
    if (d < dist) {
      best = i;
      dist = d;
    }
  }
  return best;
}
export function track(w: Habitat, s: Wolf, i: number): Signal | null {
  const a = s.beasts[i];
  if (!a || a.down) return null;
  const kind = w.data.spawns[i][0],
    h = w.data.hunt,
    r = w.rules,
    prey = w.data.species[kind];
  const distance = s.water || s.sail ? fishDistance(s, a) : meters(a, s);
  const heading = Math.atan2(a.x - s.x, s.z - a.z);
  const dazed = a.daze > s.tick,
    flee = a.flight > s.tick;
  const air = w.data.air;
  if (s.water && w.data.water) {
    const f = w.data.water;
    const dy = s.y - a.y!;
    const leap = distance <= f.cast && Math.abs(dy) <= f.drop && swimTarget(w, s, heading) === i;
    const status = s.leap
      ? '突进中'
      : leap
        ? '可以突进'
        : dy > f.drop
          ? '下潜 ' + Math.ceil(dy) + ' m'
          : dy < -f.drop
            ? '上浮 ' + Math.ceil(-dy) + ' m'
            : flee
              ? '正在逃逸'
              : '继续接近';
    return {
      index: i,
      kind,
      distance,
      heading,
      status,
      reach: f.cast,
      leap,
      close: distance < w.rules.reach,
    };
  }
  if (air && s.air) {
    const deltaY = s.y - (a.y ?? w.ground(a.x, a.z));
    const leap = diveTarget(w, s, heading) === i;
    const close = distance < air.eyeReach;
    const status = s.leap
      ? '俯冲中'
      : (s.sail ? meters(a, s) : distance) > air.cast
        ? '继续接近'
        : deltaY > air.cast
          ? '压翼下降'
          : deltaY < -1
            ? '振翅升高'
            : !leap
              ? '转向目标'
              : flee
                ? '追击逃逸'
                : '可以俯冲';
    return { index: i, kind, distance, heading, status, reach: air.cast, leap, close };
  }
  if (s.cat && w.data.cat) {
    const { drop, reach } = approach(w, s, a);
    const hit = !s.leap && distance <= reach ? arc(w, s, heading) : null;
    const leap = hit?.target === i;
    const status = s.leap
      ? s.cat.shelf >= 0
        ? '跃台中'
        : '跃扑中'
      : leap
        ? hit.high
          ? '高处伏击'
          : '可以跃扑'
        : distance > reach
          ? '继续靠近'
          : drop < -w.data.cat.up
            ? '寻找高处'
            : drop > w.data.cat.down
              ? '先下到缓坡'
              : '换个角度';
    return {
      index: i,
      kind,
      distance,
      heading,
      status,
      reach,
      leap,
      landing: leap ? hit.end : undefined,
      close: distance <= r.reach,
    };
  }
  const reach =
    ((h.jumpSpeed * factor(w, s, 2) -
      (dazed ? prey.speed * h.slowed : flee ? prey.speed : prey.speed * 0.48)) *
      h.leap) /
      r.rate +
    h.touch +
    prey.size -
    0.57;
  const close = distance <= r.reach;
  const leap = distance <= reach && Math.abs(w.ground(a.x, a.z) - s.y) < reach * 0.92;
  const status =
    s.pack?.target === i
      ? s.pack.caught
        ? '已拦住 · 快扑'
        : '霜耳追击中'
      : !close
        ? '气味很淡'
        : dazed
          ? '脚步踉跄'
          : flee
            ? '正在逃跑'
            : Math.cos(heading - wind(w, s.tick)) > 0.53
              ? '留意顺风'
              : '尚未察觉';
  return { index: i, kind, distance, heading, status, reach, leap, close };
}

const keys = new Set([
  'w',
  's',
  'a',
  'd',
  'q',
  'e',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'c',
  'r',
  'shift',
  ' ',
  'f',
  'g',
  'v',
  'm',
  'b',
  'j',
  't',
  'h',
  'y',
  'l',
  'p',
  'escape',
  'x',
]);
export class Hunt {
  private listeners = new Set<() => void>();
  private state!: Snapshot;
  private active = false;
  private ready = false;
  private percent = 0;
  private hidden = false;
  private disposed = false;
  private panel: Panel = null;
  private back: Panel = null;
  private prior: Panel = null;
  private s: Wolf;
  private heading: number;
  private yaw: number;
  private pitch = -0.13;
  private mode = 0;
  private sniff = true;
  private filter = -1;
  private quarry = -1;
  private track = -1;
  private mark = -1;
  private thermal = -1;
  private shelf = -1;
  private shell = -1;
  private route: { x: number; z: number }[] = [];
  private shellDelay = 0;
  private cooldown = 0;
  private edgeHint = 0;
  private launched = 0;
  private message = '';
  private goneAt = 0;
  private clock = 0;
  private fraction = 0;
  private nextReport = 0;
  private stick: [number, number] = [0, 0];
  private pointer?: readonly [number, number];
  private pressed = new Set<string>();
  private jump = false;
  private howl = false;
  private queue: Order[] = [];
  private count = 0;
  private inflight?: Command;
  private pending?: Intent;
  private failed?: Command;
  private flushNext = false;
  private error = '';
  private fps = 0;
  private frames = 0;
  private stamp = 0;

  constructor(
    readonly v: Habitat,
    private saved: Save,
    private options: Options,
    private send: (cmd: Command) => Promise<Save>,
    private audio: Audio,
    private remember: (o: Options) => void,
    readonly art: LandscapeArt,
  ) {
    this.s = clone(saved.state);
    this.heading = this.yaw = this.s.yaw;
    if (this.s.water)
      this.pitch = this.s.y < (this.v.data.water?.breath ?? -0.43) ? (this.s.pod ? -0.08 : -0.14) : -0.31;
    if (this.s.cat) this.pitch = -0.351;
    if (this.s.air) this.pitch = this.s.air.flying ? -0.35 : -0.545;
    this.track = closest(v, this.s);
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
  private blocked() {
    return (
      !this.ready ||
      !this.active ||
      this.panel ||
      this.hidden ||
      this.disposed ||
      this.pending ||
      this.failed ||
      this.count >= 192
    );
  }
  private canLeap() {
    const s = this.s;
    return (
      s.energy >= this.v.data.hunt.cost &&
      !s.leap &&
      s.ready <= s.tick + 1 &&
      (s.water ? !s.water.gasping : s.y > -this.v.rules.depth + 0.001)
    );
  }
  private publish() {
    const sign = track(this.v, this.s, this.track);
    if (this.s.cat && sign?.leap && this.v.data.cat) {
      const { aim, near } = this.v.data.cat;
      const cone = this.options.assist && this.sniff ? 1.34 : aim;
      if (sign.distance >= near && Math.abs(angle(sign.heading - this.yaw)) >= cone) {
        sign.leap = false;
        sign.status = '转向猎物';
      }
    }
    const busy = !!(
      this.pending ||
      this.inflight?.learn != null ||
      this.inflight?.travel != null ||
      this.inflight?.forecast != null ||
      this.inflight?.nurture != null ||
      this.inflight?.trial != null
    );
    this.state = {
      ready: this.ready,
      percent: this.percent,
      active: this.active,
      panel: this.panel,
      opts: this.options,
      revision: this.saved.revision,
      wolf: {
        ...this.s,
        ...(this.s.cat ? { cat: { ...this.s.cat, prints: this.s.cat.prints.slice() } } : {}),
        ...(this.s.pod ? { pod: { ...this.s.pod } } : {}),
        ...(this.s.pack ? { pack: { ...this.s.pack, kin: this.s.pack.kin.slice() } } : {}),
        ...(this.s.water ? { water: { ...this.s.water, shells: this.s.water.shells.slice() } } : {}),
        ...(this.s.sail ? { sail: { ...this.s.sail } } : {}),
        ...(this.s.air ? { air: { ...this.s.air, used: this.s.air.used.slice() } } : {}),
        ...(this.s.weather ? { weather: copyWeather(this.s.weather) } : {}),
        ...(this.s.pup ? { pup: copyPup(this.s.pup) } : {}),
        ...(this.s.trail ? { trail: copyTrail(this.s.trail) } : {}),
        cycle: { offset: this.s.cycle.offset, marks: this.s.cycle.marks.slice() },
        kills: this.s.kills.slice(),
        found: this.s.found.slice(),
        talents: this.s.talents.slice(),
      },
      yaw: this.yaw,
      signal:
        sign && (this.sniff || (sign.distance < 13 && Math.abs(angle(sign.heading - this.yaw)) < 1.1))
          ? sign
          : null,
      scent: this.sniff,
      filter: this.filter,
      quarry: this.quarry,
      mark: this.mark,
      thermal: this.thermal,
      shelf: this.shelf,
      shell: this.shell,
      route: this.route.slice(),
      mode: this.mode,
      stick: this.stick,
      busy,
      canLeap: this.canLeap(),
      fps: this.fps,
      wind: wind(this.v, this.s.tick),
      notice: this.clock < this.goneAt ? this.message : '',
      error: this.error,
      saving: !!(this.inflight || this.pending || this.failed || this.flushNext),
    };
    this.listeners.forEach((fn) => fn());
  }
  private hint(msg: string, sec = 2.6) {
    this.message = msg;
    this.goneAt = this.clock + sec;
  }
  private emit(event: Parameters<Audio['play']>[0]) {
    if (this.options.sound && !this.hidden) this.audio.play(event);
  }
  private sound() {
    if (!this.active || !this.ready || this.panel || this.hidden || !this.options.sound) {
      this.audio.silence();
      return;
    }
    this.audio.resume();
  }
  private clear() {
    this.stick = [0, 0];
    this.pressed.clear();
    this.pointer = undefined;
    this.howl = false;
    this.jump = false;
    this.fraction = 0;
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
  start() {
    if (!this.ready) return;
    this.active = true;
    this.sound();
    if (this.s.trail?.run) this.followTrial();
    else if (this.s.cat && ['chain', 'prints'].includes(this.v.data.hunt.story[this.s.chapter]?.field))
      this.locateShelf();
    else if (this.s.water && this.v.data.hunt.story[this.s.chapter]?.field === 'shells') this.toShell();
    else if (this.s.air && this.v.data.hunt.story[this.s.chapter]?.field === 'soar') this.findThermal();
    else if (!this.s.leaps)
      this.hint(
        this.s.pod
          ? '点围猎，等气泡围成圈再突进'
          : this.s.cat
            ? '朝坡下山兔点跃扑 · 高处有额外奖励'
            : this.s.water
              ? '前面有银鲫 · 亮起时点突进'
              : this.s.sail
                ? '对准岩鸽 · 点俯冲出巢'
                : this.s.air
                  ? '瞄准坡下草兔 · 点俯冲出巢'
                  : '沿金色足迹靠近 · 亮起时扑跃',
        5.5,
      );
    this.publish();
  }
  open(panel: Exclude<Panel, null>) {
    if (this.panel === 'sync' || this.state.busy) return;
    this.back = this.panel === 'pause' ? 'pause' : null;
    this.panel = panel;
    this.clear();
    this.sound();
    this.flush();
    this.publish();
  }
  close() {
    if (this.state.busy || this.panel === 'sync') return;
    this.panel = this.back;
    this.back = null;
    this.sound();
    this.publish();
  }
  suspend(hidden: boolean) {
    if (this.hidden === hidden) return;
    this.hidden = hidden;
    if (hidden && this.active && !this.panel) this.open('pause');
    this.clear();
    this.sound();
    this.publish();
  }
  option<K extends keyof Options>(key: K, value: Options[K]) {
    this.options = { ...this.options, [key]: value };
    this.remember(this.options);
    if (key === 'quality') this.ready = false;
    if (key === 'first')
      this.pitch = this.s.water ? (value ? -0.105 : -0.21) : this.s.air ? -0.36 : value ? -0.046 : -0.13;
    this.sound();
    this.publish();
  }
  stance(n: number) {
    if (!this.blocked()) {
      this.mode = this.mode === n ? 0 : n;
      if (this.s.water) this.shellDelay = this.clock + 2;
      if (this.s.water && this.mode) {
        this.pitch = this.mode === 1 ? -0.31 : 0.07;
      }
      this.publish();
    }
  }
  scent() {
    if (this.blocked()) return;
    this.sniff = !this.sniff;
    if (!this.sniff) this.quarry = -1;
    if (this.sniff) this.lock();
    else
      this.hint(
        this.s.pod
          ? '已收起回声指引'
          : this.s.water
            ? '已收起触须感知'
            : this.s.air
              ? '已收起鹰眼'
              : '已收起气味线索',
        1.5,
      );
    this.publish();
  }
  private lock() {
    this.shelf = this.thermal = this.mark = this.shell = -1;
    this.route = [];
    this.track = this.quarry >= 0 ? this.quarry : closest(this.v, this.s, this.filter);
    const signal = track(this.v, this.s, this.track);
    if (signal) {
      this.yaw = signal.heading;
      this.cooldown = this.s.air ? this.clock + 0.45 : 0;
      this.hint('正在追踪' + this.v.data.species[signal.kind].name, 1.7);
    } else this.hint('这片领地的猎物还没回来');
    this.emit('sniff');
  }
  pursue() {
    const id = marked(this.v, this.s);
    if (this.state.busy || id < 0 || this.s.beasts[id].down) return;
    this.select(-1, id);
  }
  select(filter: number, quarry = -1) {
    this.quarry = quarry;
    this.filter = filter;
    this.sniff = true;
    this.lock();
    this.panel = this.back = null;
    this.sound();
    this.publish();
  }
  private findThermal(index = -1) {
    const list = this.v.data.air?.lift;
    const used = this.s.air?.used;
    if (!list || !used) return;
    let closest = Infinity;
    let chosen = index;
    if (chosen < 0)
      list.forEach(([x, z], i) => {
        const d = Math.hypot(this.s.x - x, this.s.z - z);
        if (!used.includes(i) && d < closest) {
          closest = d;
          chosen = i;
        }
      });
    if (chosen < 0 || !list[chosen]) return;
    this.mark = -1;
    this.quarry = -1;
    this.sniff = false;
    this.thermal = chosen;
    const [x, z] = list[chosen];
    this.yaw = Math.atan2(x - this.s.x, this.s.z - z);
    this.pitch = -0.225;
    this.mode = 0;
  }
  markThermal(index = -1) {
    this.findThermal(index);
    this.panel = this.back = null;
    this.sound();
    this.hint('对准风线向前飞 · 松开压翼');
    this.publish();
  }
  private toShell() {
    const points = this.v.data.water?.shells,
      p = this.s;
    if (!points || !p.water) return;
    let best = -1,
      d = Infinity;
    points.forEach(([x, z], i) => {
      const q = Math.hypot(p.x - x, p.z - z);
      if (q < d && !p.water!.shells.includes(i)) {
        best = i;
        d = q;
      }
    });
    if (best < 0) return;
    this.mark = -1;
    this.shell = best;
    this.quarry = -1;
    this.sniff = false;
    this.mode = 0;
    this.shellDelay = 0;
    const [x, z] = points[best];
    this.route = channel(this.v, p, { x, z });
    const next = this.route[0] ?? { x, z };
    this.yaw = Math.atan2(next.x - p.x, p.z - next.z);
    this.pitch = -0.35;
  }
  findShell() {
    this.toShell();
    this.panel = this.back = null;
    this.sound();
    this.hint(this.s.pod ? '跟随气泡 · 下潜到回声礁' : '跟随气泡 · 下潜贴近河蚌');
    this.publish();
  }
  private locateShelf() {
    const s = this.s,
      c = this.v.data.cat;
    if (!c || !s.cat) return;
    const i = ledge(this.v, s, false);
    if (i < 0) return;
    this.shelf = i;
    this.mark = this.quarry = -1;
    this.sniff = false;
    const [x, z] = c.shelves[i];
    this.yaw = Math.atan2(x - s.x, s.z - z);
    this.pitch = -0.27;
  }
  findShelf() {
    this.locateShelf();
    this.panel = this.back = null;
    this.sound();
    this.hint('跟随岩台标记 · 按钮亮起时跃台');
    this.publish();
  }
  climb() {
    if (this.blocked()) return;
    const s = this.s,
      c = this.v.data.cat;
    if (!c || !s.cat || s.leap) return;
    const i = ledge(this.v, s);
    if (i < 0) {
      this.findShelf();
      return;
    }
    if (s.ready > s.tick + 1) this.hint('落稳后再跳', 0.85);
    else if (s.energy < c.cost) this.hint('先停下来恢复体力', 1.4);
    else if (!arc(this.v, s, this.yaw, i)) this.hint('岩壁挡住了去路 · 换个角度', 1.3);
    else {
      this.howl = true;
      this.jump = false;
    }
    this.publish();
  }
  markSite(index: number) {
    this.shelf = -1;
    this.thermal = -1;
    this.mark = index;
    this.shell = -1;
    this.quarry = -1;
    this.sniff = false;
    const d = this.v.data.places[index];
    if (this.s.water) {
      this.route = channel(this.v, this.s, d);
      this.mode = 0;
      this.pitch = -0.19;
    }
    const goal = this.route[0] ?? d;
    this.yaw = Math.atan2(goal.x - this.s.x, this.s.z - goal.z);
    if (this.s.air) this.pitch = -0.17;
    this.panel = this.back = null;
    this.sound();
    this.hint('前往' + d.name);
    this.publish();
  }
  soarFromStory() {
    if (this.state.busy || this.panel !== 'story' || !this.s.sail) return;
    this.panel = this.back = null;
    this.sound();
    this.callPack();
  }
  callPack() {
    const s = this.s,
      p = s.pack,
      f = this.v.data.family;
    if (this.blocked()) return;
    if (s.sail) {
      if (s.leap) this.hint('俯冲结束后可回旋', 1.6);
      else if (!s.sail.charges) this.hint('先俯冲捕猎 · 每次命中可回旋一次', 2.4);
      else if (s.tick < s.sail.until) this.hint('正在回旋上升', 1.3);
      else {
        this.mode = 0;
        this.jump = false;
        this.howl = true;
      }
      this.publish();
      return;
    }
    if (s.pod && this.v.data.pod) {
      if (s.water?.gasping) this.hint('先上浮换气', 1.5);
      else if (s.pod.school >= 0) this.hint(s.pod.formed ? '已合围 · 对准气泡圈突进' : '等待同伴合围', 1.4);
      else if (s.pod.ready > s.tick + 1) this.hint('幼鲸正在恢复体力', 1.4);
      else this.howl = true;
      this.publish();
      return;
    }
    if (!p || !f) return;
    if (s.stock < f.need) this.hint('先回巢交存 ' + f.need + ' 份口粮', 1.7);
    else if (echo(this.v, s) < 0 && (p.target >= 0 || p.ready > s.tick + 1))
      this.hint(p.target >= 0 ? '霜耳正在追击' : '霜耳还需要歇一会儿', 1.3);
    else this.howl = true;
    this.publish();
  }
  jumpNow() {
    if (this.blocked()) return;
    if (!this.canLeap()) {
      if (this.s.energy < this.v.data.hunt.cost) this.hint('先缓一缓，恢复体力', 1.4);
      else if (this.s.water) this.hint(this.s.water.gasping ? '先浮上水面换气' : '突进正在恢复', 1.1);
      else if (this.s.y <= -this.v.rules.depth + 0.001) this.hint('到浅滩上再起跳', 1.4);
      this.publish();
      return;
    }
    this.jump = true;
  }
  move(x: number, y: number) {
    if (this.blocked()) return;
    const r = Math.hypot(x, y),
      d = Math.max(1, r);
    this.stick = r > 0.1 ? [x / d, y / d] : [0, 0];
    this.publish();
  }
  look(pos: readonly [number, number] | undefined | null, w: number, h: number) {
    if (!pos) {
      this.pointer = undefined;
      return;
    }
    if (this.blocked()) return;
    if (this.pointer) {
      const d = (3.02 * this.options.sensitivity) / Math.max(224, Math.min(w, h) * 1.28);
      this.yaw = angle(this.yaw + (pos[0] - this.pointer[0]) * d);
      this.pitch = clamp(this.pitch - (pos[1] - this.pointer[1]) * d, -1.19, 1.12);
      this.cooldown = this.clock + 1.23;
    }
    this.pointer = [...pos];
  }
  keyDown(k: string, repeat = false) {
    if (this.blocked() || !keys.has(k)) return false;
    if (this.pressed.has(k) || repeat) return true;
    this.pressed.add(k);
    switch (k) {
      case 'c':
        this.stance(1);
        break;
      case 'r':
        this.stance(2);
        break;
      case 'g':
        if (this.s.cat) this.climb();
        else this.callPack();
        break;
      case 'f':
        this.scent();
        break;
      case 'v':
        this.option('first', !this.options.first);
        break;
      case ' ':
        this.jumpNow();
        break;
      case 'p':
      case 'escape':
        this.open('pause');
        break;
      case 'm':
        this.open('map');
        break;
      case 'b':
        this.open('learn');
        break;
      case 't':
        this.open('cycle');
        break;
      case 'l':
        if (this.s.weather) this.open('weather');
        break;
      case 'y':
        if (this.s.pup) this.open('young');
        break;
      case 'h':
        this.open('trials');
        break;
      case 'j':
        this.open('story');
        break;
      case 'x':
        if (this.sniff) this.lock();
        else this.yaw = this.heading;
        break;
    }
    return true;
  }
  keyUp(k: string) {
    this.pressed.delete(k);
  }

  private advance() {
    const w = this.v,
      p = this.s,
      r = w.rules,
      h = w.data.hunt;
    const held = (k: string) => Number(this.pressed.has(k));
    const dx = this.stick[0] + held('d') - held('a') + held('arrowright') - held('arrowleft');
    const dz = this.stick[1] + held('s') - held('w') + held('arrowdown') - held('arrowup');
    const q = held('e') - held('q');
    this.yaw = angle(this.yaw + (2.3 * q) / r.rate);
    if (q) this.cooldown = this.clock + 1;
    const k = 100 / Math.max(1, Math.hypot(dx, dz));
    const diving = p.water ?? p.air ?? p.cat;
    this.track =
      p.pack && p.pack.target >= 0
        ? p.pack.target
        : p.leap && diving && diving.target >= 0
          ? diving.target
          : this.quarry >= 0
            ? this.quarry
            : closest(w, p, this.filter, this.track);
    const signal = track(w, p, this.track);
    const air = p.air;
    const diver = p.water;
    const lake = w.data.water;
    const known = diver?.shells.length;
    const gasping = diver?.gasping;
    const oxygen = diver?.oxygen ?? 0;
    const above = lake && p.y >= lake.breath;
    const prevLift = air?.used.length;
    const perched = air && !air.flying;
    const hadDive = diving && p.leap > 0;
    const delta = signal ? angle(signal.heading - this.yaw) : 0;
    const guiding =
      signal &&
      this.sniff &&
      this.options.assist &&
      !this.pointer &&
      this.clock > this.cooldown &&
      dz < -0.41 &&
      Math.abs(dx) < 0.34 &&
      Math.abs(delta) < 1.04 &&
      signal.distance > 1.4;
    let aim = this.yaw;
    if (guiding && signal) {
      this.yaw = angle(this.yaw + delta * 0.27);
      aim = signal.heading;
      const a = p.beasts[signal.index];
      const slope = Math.atan2(
        diver || p.sail
          ? a.y! - p.y - 0.19
          : w.ground(a.x, a.z) + w.data.species[signal.kind].center - p.y - 0.82,
        signal.distance,
      );
      const incline = diver
        ? clamp(slope - 0.13, -0.91, 0.53)
        : air
          ? clamp(slope - 0.032, -1.04, 0.37)
          : this.options.first
            ? slope
            : slope * 0.65 - 0.115;
      this.pitch += clamp(incline - this.pitch, -0.17, 0.17) * 0.28;
    }
    if (air && !this.pointer && this.clock > this.cooldown) {
      const thermal = w.data.air?.lift[this.thermal];
      const to = thermal ? { x: thermal[0], z: thermal[1] } : w.data.places[this.mark];
      // 标记目标后仍由玩家推杆决定是否前往。下降、振翅可随时接管高度。
      if (to && this.options.assist && dz < -0.42 && Math.abs(dx) < 0.3 && meters(p, to) > 5) {
        const desired = Math.atan2(to.x - p.x, p.z - to.z);
        const off = angle(desired - this.yaw);
        if (Math.abs(off) < 1.32) {
          aim = desired;
          this.yaw = angle(this.yaw + 0.22 * off);
        }
      }
      if (p.leap || (!to && !dx && !dz && air.flying)) {
        this.yaw = angle(this.yaw + angle(p.yaw - this.yaw) * (p.leap ? 0.38 : 0.18));
        const dip = p.leap ? clamp(Math.atan2(air.vy, p.speed) - 0.065, -1.1, 0.1) : -0.315;
        this.pitch += (dip - this.pitch) * (p.leap ? 0.25 : 0.054);
      }
    }
    let vertical = held('shift') ? 2 : this.mode;
    if (p.sail && !vertical && this.options.assist && dz < -0.42 && Math.abs(dx) < 0.32) {
      const home = w.data.places[this.mark];
      if (home) {
        const d = meters(p, home),
          dy = w.ground(home.x, home.z) + 9 - p.y;
        vertical = dy > 2 ? 2 : dy < -Math.max(4, d * 0.33) ? 1 : 0;
      } else if (signal && this.sniff && !this.pointer) {
        const y = p.beasts[signal.index].y! - p.y;
        vertical = y > -6 ? 2 : y < -47 ? 1 : 0;
      }
    }
    let thrust = k;
    if (diver && lake) {
      const pt = lake.shells[this.shell];
      while (this.route.length && meters(p, this.route[0]) < 1.12) this.route.shift();
      const to = this.route[0] ?? (pt ? { x: pt[0], z: pt[1] } : w.data.places[this.mark]);
      const assist =
        this.options.assist &&
        !this.pointer &&
        this.clock > this.cooldown &&
        dz < -0.41 &&
        Math.abs(dx) < 0.32;
      // 海沟比水平抵达距离更深。进入礁石正上方时收住水平推进，继续下潜。
      // 转动镜头、横向拨杆或关闭辅助，都立刻恢复手动方向。
      if (p.pod && pt && !this.route.length && to && assist && !diver.gasping) {
        const distance = meters(p, to);
        if (distance < lake.shellRadius * 0.56) thrust = 0;
      }
      if (to && assist) {
        const desired = Math.atan2(to.x - p.x, p.z - to.z);
        const off = angle(desired - this.yaw);
        if (Math.abs(off) < 1.74 && meters(p, to) > 0.65) {
          this.yaw = angle(this.yaw + 0.27 * off);
          aim = desired;
        }
      }
      if (!vertical && assist && this.clock > this.shellDelay && !diver.gasping) {
        if (this.route.length && p.y < -1.3) vertical = 2;
        else if (
          pt &&
          !this.route.length &&
          to &&
          meters(p, to) < Math.max(13, 1.83 * Math.abs(w.height(to.x, to.z)))
        ) {
          this.pitch += (-0.46 - this.pitch) * 0.08;
          vertical = 1;
        } else if (guiding && signal && signal.distance < 30) {
          const dy = p.beasts[signal.index].y! - p.y;
          if (Math.abs(dy) > 2.05) vertical = dy < 0 ? 1 : 2;
        }
      }
      if (p.leap && !this.pointer) {
        this.yaw = angle(this.yaw + angle(p.yaw - this.yaw) * 0.36);
        this.pitch +=
          (clamp(Math.atan2(diver.vy, Math.max(p.speed, 1)) - 0.1, -0.7, 0.4) - this.pitch) * 0.16;
      }
    }
    let ax = Math.round((dx * Math.cos(aim) - dz * Math.sin(aim)) * thrust);
    let az = Math.round((dx * Math.sin(aim) + dz * Math.cos(aim)) * thrust);
    const leap = this.jump && this.canLeap() && !((p.cat || p.sail) && this.howl);
    const howl = this.howl;
    this.howl = false;
    const pack = p.pack,
      family = w.data.family;
    const joined = pack?.joined,
      kin = pack?.kin.length,
      assisted = pack?.helped,
      caught = pack?.caught;
    const pod = p.pod,
      beforeSweeps = p.pod?.sweeps,
      beforeCalls = pod?.calls,
      formed = pod?.formed;
    // 发出呼唤时用轻微的前进输入同步镜头方向。
    if (howl && (pack || pod) && !ax && !az && !leap) {
      ax = Math.round(10 * Math.sin(this.yaw));
      az = -Math.round(10 * Math.cos(this.yaw));
    }
    const flags = vertical + (leap ? 4 : 0) + (howl ? 8 : 0);
    if (leap) {
      let direction = dx || dz ? Math.atan2(ax, -az) : this.yaw;
      if (
        diving &&
        signal &&
        this.sniff &&
        this.options.assist &&
        signal.leap &&
        Math.abs(angle(signal.heading - direction)) < 1.34
      ) {
        direction = signal.heading;
      } else if (
        !diving &&
        signal &&
        this.options.assist &&
        signal.distance < 12 &&
        Math.abs(angle(signal.heading - direction)) < 1.13
      ) {
        const prey = p.beasts[signal.index];
        const lead = Math.min(0.132, signal.distance / (h.jumpSpeed * factor(w, p, 2))) * prey.speed;
        direction = Math.atan2(
          prey.x - p.x + Math.sin(prey.yaw) * lead,
          p.z - prey.z + Math.cos(prey.yaw) * lead,
        );
      }
      ax = Math.round(100 * Math.sin(direction));
      az = -Math.round(100 * Math.cos(direction));
    }
    this.jump = false;
    const carry = p.carry,
      stock = p.stock,
      chapter = p.chapter,
      found = p.found.length;
    const prevEnergy = p.energy,
      water = p.y <= -r.depth + 0.001;
    const count = p.kills.reduce((a, b) => a + b, 0),
      hit = p.hit;
    const alert = signal ? p.beasts[signal.index].flight > p.tick : false;
    const priorPhase = Math.floor(timeOfDay(w, p));
    const climbs = p.sail?.climbs;
    const waypoint = destination(w, p);
    const trophies = p.cycle.marks.length;
    const cat = p.cat,
      c = w.data.cat;
    const prints = cat?.prints.length,
      drops = cat?.drops,
      previousShelf = cat?.shelf ?? -1;
    const front = p.weather?.run;
    const restores = p.pup?.restores;
    step(w, p, ax, az, flags);
    if (p.pup && restores !== p.pup.restores) this.hint(w.data.cycle.pup!.name + ' · 同行恢复体力', 1.7);
    if (p.sail && p.sail.climbs !== climbs) {
      this.emit('talent');
      if (waypoint === -2 && this.sniff && this.options.assist) {
        this.filter = this.quarry = -1;
        this.lock();
      }
      this.hint('回旋上升 · 体力 +' + w.data.ride!.recover, 2.15);
    }
    if (cat && c) {
      if ((howl || leap) && !p.leap) this.hint('前方地形挡住了落点', 1.3);
      if (howl && p.leap) this.emit('jump');
      if (p.leap && cat.shelf >= 0 && !this.pointer) {
        this.yaw = angle(this.yaw + 0.29 * angle(p.yaw - this.yaw));
        this.pitch += (-0.33 - this.pitch) * 0.14;
      }
      if (previousShelf >= 0 && !p.leap) {
        const linked = cat.streak > 1;
        this.hint(
          (linked
            ? '连跳 ×' + cat.streak + ' · 体力 +' + c.refund
            : prints === cat.prints.length
              ? '抵达岩台'
              : '经验 +' + c.prints) +
            '　足迹 ' +
            cat.prints.length +
            '/' +
            c.shelves.length,
          2,
        );
        this.emit(linked ? 'reunion' : 'talent');
        this.shelf = -1;
        this.mode = 0;
        if (['prints', 'chain'].includes(h.story[p.chapter]?.field)) this.locateShelf();
        else {
          this.sniff = true;
          this.quarry = -1;
          this.filter = -1;
        }
      }
    }
    const phase = Math.floor(timeOfDay(w, p));
    if (phase !== priorPhase || trophies !== p.cycle.marks.length) this.quarry = -1;
    if (pod && w.data.pod) {
      if (howl) {
        this.emit('sniff');
        if (pod.calls !== beforeCalls) {
          this.sniff = true;
          this.mark = this.shell = -1;
          this.route = [];
          this.filter = -1;
          this.quarry = -1;
          this.track = p.beasts.findIndex(
            (a, i) => i >= pod.school && i < pod.school + w.data.pod!.count && !a.down,
          );
          this.yaw = Math.atan2(pod.cx - p.x, p.z - pod.cz);
          this.hint('幼鲸正在聚鱼 · 等待合围', 2.25);
        } else this.hint(w.data.pod.radius + ' 米内需要同群的两条鱼', 2.3);
      }
      if (!formed && pod.formed && pod.school >= 0) {
        this.emit('reunion');
        this.hint('已合围 · 朝亮起的气泡圈突进', 3.3);
      }
    }
    if (pack && family) {
      if (howl) {
        this.emit(pack.kin.length !== kin ? 'reunion' : 'howl');
        if (pack.kin.length !== kin) {
          const who = family.voices[family.dens.indexOf(pack.kin[pack.kin.length - 1])];
          this.hint(who + ' 回应了长嗥 · 重聚 ' + pack.kin.length + '/' + family.dens.length, 3);
        } else if (pack.target >= 0) {
          this.mark = -1;
          this.filter = -1;
          this.track = pack.target;
          this.sniff = true;
          this.hint('霜耳出发 · 向前跟上', 1.6);
        } else this.hint(joined ? '朝 ' + family.distance + ' 米内的猎物长嗥' : '霜耳归队 · 朝猎物长嗥', 2.6);
      }
      if (!caught && pack.caught > p.tick) this.hint('霜耳已拦住猎物 · 靠近扑击', 2.3);
    }
    if (diver && lake) {
      if (oxygen > lake.low && diver.oxygen <= lake.low) this.hint('气息不足 · 点上浮换气', 2.3);
      if (!gasping && diver.gasping) {
        this.mode = 0;
        this.hint('正在自动上浮换气', 3.6);
      }
      if (!above && p.y >= lake.breath) {
        this.emit('water');
        if (this.mode === 2) this.mode = 0;
      }
      if (above && p.y < lake.breath) this.emit('water');
      if (this.mode === 2 && p.y >= lake.surface) this.mode = 0;
      if (diver.shells.length !== known) {
        this.hint(
          (p.pod ? '听到鲸歌　' : '发现河蚌　') +
            diver.shells.length +
            ' / ' +
            lake.shells.length +
            '　经验 +' +
            lake.shellXp,
          3.1,
        );
        this.emit('talent');
        if (diver.shells.includes(this.shell)) {
          this.shell = -1;
          this.route = [];
          this.mode = 0;
        }
      }
      if (p.speed < 0.01 && (ax || az) && !p.leap && this.clock > this.edgeHint) {
        this.hint('前方是岩岸 · 上浮或转向绕过', 1.74);
        this.edgeHint = this.clock + 4;
      }
    }
    if (perched && air.flying) this.launched = p.meters;
    if (air && Math.max(Math.abs(p.x), Math.abs(p.z)) >= w.data.limit && this.clock > this.edgeHint) {
      this.hint('已到台地边缘 · 转向内侧', 2.2);
      this.edgeHint = this.clock + 5;
    }
    record(this.queue, ax, az, flags);
    this.count++;
    this.heading = angle(this.heading + angle(p.yaw - this.heading) * (p.leap ? 0.58 : 0.37));
    if (leap) this.emit('jump');
    if (!water && p.y <= -r.depth + 0.001) this.emit('water');
    if (!diver && prevEnergy >= h.cost && p.energy < h.cost && p.sprint && !p.leap)
      this.hint(air ? '松开振翅 · 滑翔恢复体力' : '体力不足 · 松开疾跑恢复', 1.6);
    if (signal && !alert && p.beasts[signal.index].flight > p.tick) this.emit('alert');
    if (count < p.kills.reduce((a, b) => a + b, 0)) {
      const kind = p.beasts.findIndex(
        (a, i) => a.down === p.tick + w.data.species[w.data.spawns[i][0]].delay,
      );
      const name = kind >= 0 ? w.data.species[w.data.spawns[kind][0]].name : '猎物';
      const gain = p.stock - stock + p.carry - carry;
      this.hint(
        (p.sail && p.sail.streak >= 2
          ? '连击 ×' + p.sail.streak + ' · '
          : p.sail?.high
            ? '高空截获'
            : pod && pod.sweeps !== beforeSweeps
              ? '围猎 ' + (p.kills.reduce((a, b) => a + b, 0) - count) + ' 条 · '
              : drops !== cat?.drops
                ? '高处伏击 · '
                : assisted !== pack?.helped
                  ? '协作捕获'
                  : '捕获') +
          name +
          '　口粮 +' +
          gain +
          (p.chapter === 1
            ? cat
              ? ' · 点跃台找足迹'
              : diver
                ? pod
                  ? ' · 等待合围'
                  : ' · 跟随气泡采贝'
                : p.sail
                  ? ' · 点回旋'
                  : air
                    ? ' · 前往风线'
                    : ' · 可回巢交粮'
            : ''),
        3.2,
      );
      this.emit('catch');
      this.mode = 0;
      this.track = this.quarry >= 0 ? this.quarry : closest(w, p, this.filter);
      if (cat && p.chapter !== chapter && h.story[p.chapter]?.field === 'prints') this.locateShelf();
      if (diver && p.chapter !== chapter && h.story[p.chapter]?.field === 'shells') this.toShell();
      if (air && p.chapter !== chapter && h.story[p.chapter]?.field === 'soar') this.findThermal();
    } else if (!hit && p.hit) {
      this.hint('猎物已减速 · 再扑一次', 2.3);
      this.emit('hit');
    } else if (
      diving
        ? hadDive && previousShelf < 0 && !p.leap && !p.hit
        : p.leaps && p.tick === p.ready - h.cooldown + h.leap && !p.hit
    )
      this.hint(
        diver ? '突进落空 · 留意深度差' : air ? '俯冲落空 · 亮起时再试' : '扑空了 · 靠近后再试',
        1.55,
      );
    if (p.cycle.marks.length > trophies) {
      const c = w.data.cycle;
      this.hint(
        c.phases[phase].title +
          ' · 晨昏追迹 ' +
          p.cycle.marks.length +
          '/' +
          c.phases.length +
          (p.cycle.marks.length === c.phases.length ? ' · 猎获加成已解锁' : ' · 经验 +' + c.xp),
        3.8,
      );
      this.emit('reunion');
    } else if (phase !== priorPhase) this.hint(w.data.cycle.phases[phase].name + ' · 晨昏猎物已轮换', 2.5);
    if (air && air.used.length !== prevLift) {
      this.hint('乘风上升 · 已发现 ' + air.used.length + ' 处气流', 3.2);
      this.emit('talent');
    }
    if (air && this.thermal >= 0 && air.thermal === this.thermal && air.used.includes(this.thermal)) {
      this.thermal = -1;
      this.cooldown = this.clock + 1;
    }
    if (p.found.length > found) {
      const i = p.found[p.found.length - 1];
      this.hint('发现' + w.data.places[i].name + ' · 已解锁回巢', 3.2);
      if (this.mark === i && destination(w, p) !== i) {
        this.mark = -1;
        this.route = [];
      }
      this.emit('howl');
    } else if (p.stock > stock) {
      this.hint(
        family && stock < family.need && p.stock >= family.need
          ? '已解锁长嗥 · 呼唤霜耳'
          : '已交粮 · 巢中共 ' + p.stock + ' 份',
        2.6,
      );
      this.emit('howl');
    }
    if (
      this.mark >= 0 &&
      this.mark !== destination(w, p) &&
      meters(p, w.data.places[this.mark]) < h.stash &&
      (!air || p.found.includes(this.mark))
    )
      this.mark = -1;
    if (p.chapter !== chapter && p.chapter === h.story.length) {
      this.hint(
        diver
          ? pod
            ? '鲸群重聚 · 可以继续畅游北岬'
            : '家族团聚 · 可以继续畅游碧流湖'
          : p.sail
            ? '同伴归航 · 自由飞跃列岛'
            : air
              ? '飞越峡江 · 幼雕已经回巢'
              : '族群重聚 · 已完成迁徙故事',
        4.6,
      );
      this.emit('howl');
    }
    const next = destination(w, p);
    if (waypoint !== next) {
      if (next === -2 && p.trail?.last) {
        const last = p.trail.last;
        this.mark = -1;
        this.route = [];
        this.hint(
          medals[last.medal] +
            ' · ' +
            duration(last.ticks, w.rules.rate, true) +
            (last.earned
              ? ' · 经验 +' + last.earned * w.data.cycle.trails.xp
              : last.record
                ? ' · 新纪录'
                : ''),
          5,
        );
        this.emit('reunion');
      } else if (next !== -2) {
        this.followTrial();
        if (next >= 0)
          this.hint((waypoint === -1 ? '捕猎成功' : '已到站') + ' · 前往' + w.data.places[next].name, 2.6);
      }
    }
    if (front && !p.weather?.run && p.weather?.last) {
      const last = p.weather.last;
      this.hint(
        last.fast
          ? '速通达成 · 经验 +' +
              (w.data.cycle.weather!.speed_xp + (last.first ? w.data.cycle.weather!.xp : 0))
          : last.win
            ? last.first
              ? '挑战完成 · 经验 +' + w.data.cycle.weather!.xp
              : last.record
                ? '风雪行踪 · 新纪录'
                : '风雪行踪 · 完成'
            : '天气转晴 · 可再次挑战',
        4,
      );
      this.emit(last.win ? 'reunion' : 'sniff');
    }
    if (
      (front && !p.weather?.run) ||
      waypoint !== next ||
      this.count >= 76 ||
      howl ||
      p.found.length > found ||
      p.carry !== carry ||
      p.stock !== stock ||
      p.chapter !== chapter ||
      diver?.shells.length !== known ||
      air?.used.length !== prevLift
    )
      this.flush();
  }
  tick(dt: number, aspect: number): WildFrame | null {
    if (this.hidden || this.disposed) return null;
    const p = this.s;
    if (!this.panel) this.clock += Math.min(dt, 0.28);
    if (!this.blocked()) {
      this.fraction += Math.min(0.24, dt) * this.v.rules.rate;
      while (this.fraction >= 1 && this.count < 192) {
        this.fraction--;
        this.advance();
      }
      if (this.options.sound) this.audio.mix(p, p.y <= -this.v.rules.depth + 0.001);
      if (this.clock >= this.nextReport) {
        this.nextReport = this.clock + 0.092;
        this.publish();
      }
    }
    const title = !this.active,
      eyes = this.active && this.options.first;
    const yaw = title ? angle(p.yaw + (p.air ? 2.54 : 2.17) + Math.sin(this.clock * 0.13) * 0.28) : this.yaw;
    const submerged = !!p.water && p.y < (this.v.data.water?.breath ?? -0.43);
    const pitch = title ? (p.water ? (submerged ? -0.089 : -0.166) : p.air ? -0.112 : -0.072) : this.pitch;
    const sign = p.cat ? this.state.signal : track(this.v, p, this.track);
    const h = this.v.data.hunt;
    const jump = p.leap ? Math.sin(Math.PI * (1 - p.leap / h.leap)) : 0;
    const crouch = p.stealth ? 0.216 : 0;
    const mount = p.pod
      ? {
          anchor: 0.34,
          distance: title ? (aspect < 1 ? 10.8 : 6.95) : aspect < 1 ? 14.6 : 10.7,
          lift: title ? (submerged ? 0.18 : 0.52) : submerged ? 1.31 : 0.92,
          shoulder: aspect < 1 ? 0 : title ? -2.19 : 0.71,
          eyes: submerged ? 0.61 : 1.52,
        }
      : p.water
        ? {
            anchor: 0.092,
            distance: title ? (aspect < 1 ? 2.07 : 1.57) : aspect < 1 ? 4.05 : 2.78,
            lift: title ? (submerged ? 0.059 : -0.148) : submerged ? 0.374 : 0.052,
            shoulder: aspect < 1 ? 0 : title ? -0.49 : 0.117,
            eyes: submerged ? 0.19 : 0.415,
          }
        : p.air
          ? title
            ? {
                anchor: 0,
                distance: aspect < 1 ? 3.16 : 2.39,
                lift: aspect < 1 ? 0.17 : 0.1,
                shoulder: aspect < 1 ? 0 : -0.87,
                eyes: 0.26,
              }
            : {
                anchor: 0.1,
                distance: aspect < 1 ? 5.45 : 3.24,
                lift: !p.air.flying ? 1.02 : 0.34 + Math.max(0, 1 - (p.meters - this.launched) / 16) * 0.68,
                shoulder: 0,
                eyes: 0.26,
              }
          : title
            ? {
                anchor: 0.67,
                distance: aspect < 1 ? 2.74 : 2.49,
                lift: aspect < 1 ? 0.58 : 0.215,
                shoulder: aspect < 1 ? 0 : -0.775,
                eyes: 0.96,
              }
            : {
                anchor: 0.765 - crouch,
                distance: aspect < 1 ? 4.7 : p.cat ? 4.27 : 3.89,
                lift: (p.cat ? 1.16 : 0.746) - crouch * 0.52 + Math.min(0.48, p.speed * 0.032),
                shoulder: aspect < 1 ? 0 : p.cat ? 0.923 : 0.47,
                eyes: this.v.rules.eyes - crouch + 0.23 * jump,
              };
    return {
      wolf: p,
      marked: marked(this.v, p),
      landing: !title && p.cat && !p.leap && this.state.canLeap && sign?.leap ? sign.landing : undefined,
      light: daylight(timeOfDay(this.v, p), this.art.sun),
      trip: { x: p.x, y: p.y, z: p.z, meters: p.meters, yaw: p.yaw, tick: p.tick, vy: 0 },
      lens: { yaw, pitch, zoom: 1, aspect },
      photo: eyes,
      speed: p.speed,
      heading: this.heading,
      clock: this.clock,
      title,
      mount,
      submerged,
      shell: this.shell,
      gaze: p.water
        ? title
          ? 0.37
          : clamp(angle(yaw - this.heading), -0.62, 0.62)
        : p.air
          ? !title && this.sniff && sign?.close
            ? clamp(angle(sign.heading - this.heading), -1.22, 1.22)
            : 0
          : !title && this.sniff && sign?.close
            ? sign.heading
            : this.heading,
      track: this.track,
      scent: !title && this.sniff && !!sign?.close,
    };
  }
  painted(now: number) {
    if (!this.stamp) {
      this.stamp = now;
      this.frames = 0;
      return;
    }
    this.frames++;
    if (now - this.stamp >= 850) {
      this.fps = Math.round((1000 * this.frames) / (now - this.stamp));
      this.stamp = now;
      this.frames = 0;
    }
  }
  followTrial() {
    const i = destination(this.v, this.s);
    if (i === -2) return;
    if (i >= 0) this.markSite(i);
    else {
      this.sniff = true;
      this.filter = this.quarry = -1;
      this.lock();
      this.panel = this.back = null;
      this.sound();
      this.hint('捕到一只猎物 · 自动指向下一站', 3);
      this.publish();
    }
  }
  forecast(index: number) {
    if (this.panel !== 'weather' || this.state.busy || !this.s.weather) return;
    this.pending = { forecast: index };
    this.flush();
  }
  nurture(index: number) {
    if (this.panel !== 'young' || this.state.busy || !this.s.pup) return;
    if (index >= 0 && (!this.s.pup.stage || this.s.pup.mode === index)) return;
    this.pending = { nurture: index };
    this.flush();
  }
  trial(index: number) {
    if (!this.state.busy && this.s.trail) {
      this.pending = { trial: index };
      this.flush();
    }
  }
  travel(site: number, rest?: number) {
    if (!this.state.busy && this.s.found.includes(site)) {
      this.pending = rest == null ? { travel: site } : { travel: site, rest };
      this.flush();
    }
  }
  learn(i: number) {
    if (
      !this.state.busy &&
      points(this.v, this.s) > 0 &&
      this.s.talents[i] < this.v.data.hunt.talents[i].cap
    ) {
      this.pending = { learn: i };
      this.flush();
    }
  }
  private flush() {
    if (this.failed || this.disposed) return;
    if (this.inflight) {
      this.flushNext = true;
      this.publish();
      return;
    }
    this.flushNext = false;
    if (!this.pending && !this.count) return;
    const cmd = { revision: this.saved.revision, orders: this.queue, ...this.pending };
    this.queue = [];
    this.count = 0;
    this.pending = undefined;
    this.submit(cmd);
  }
  private submit(cmd: Command) {
    this.inflight = cmd;
    this.publish();
    void this.send(cmd)
      .then((save) => {
        if (this.disposed) return;
        this.saved = save;
        this.inflight = undefined;
        this.s = replay(this.v, save.state, this.queue);
        const home = cmd.travel ?? (cmd.trial != null && cmd.trial >= 0 ? 0 : undefined);
        if (home != null) {
          this.heading = this.yaw = this.s.yaw;
          this.pitch = this.s.water ? -0.31 : this.s.air ? -0.545 : this.s.cat ? -0.351 : -0.13;
          this.shelf = this.thermal = this.mark = this.shell = -1;
          this.route = [];
          if (this.s.air || this.s.water || this.s.cat) this.sniff = true;
          this.mode = 0;
          this.launched = this.s.meters;
          this.quarry = -1;
          this.track = closest(this.v, this.s, this.filter);
          this.back = this.panel = null;
          this.sound();
          const pack = this.s.pack,
            f = this.v.data.family;
          this.hint(
            pack && f && this.s.stock >= f.need && (!pack.joined || echo(this.v, this.s) >= 0)
              ? '点长嗥 · 呼唤族群'
              : '回到' + this.v.data.places[home].name + ' · 储粮 ' + this.s.stock,
          );
          if (cmd.trial != null) this.followTrial();
          else if (cmd.rest != null) {
            const id = marked(this.v, this.s);
            const phase = this.v.data.cycle.phases[cmd.rest];
            if (id >= 0 && !this.s.beasts[id].down) {
              this.quarry = id;
              this.filter = -1;
              this.sniff = true;
              this.lock();
              this.hint(phase.name + ' · 追踪' + phase.title, 2.4);
            } else this.hint(phase.name + ' · 回到' + this.v.data.places[home].name);
          }
          this.emit('howl');
        } else if (cmd.forecast != null) {
          this.mark = -1;
          this.route = [];
          this.quarry = -1;
          this.filter = -1;
          const run = this.s.weather?.run;
          if (run && !run.id) {
            this.yaw = run.course;
            this.sniff = false;
          }
          if (run?.id) {
            this.sniff = true;
            this.lock();
          }
          this.panel = this.back = null;
          this.sound();
          this.hint(run ? this.v.data.cycle.weather!.fronts[run.id].task : '天气转晴 · 自由探索', 2.7);
          this.emit(run ? 'howl' : 'sniff');
        } else if (cmd.trial === -1) {
          this.mark = -1;
          this.route = [];
          this.panel = this.back = null;
          this.sound();
          this.hint('已结束试炼 · 可以自由探索');
        } else if (cmd.learn != null || cmd.nurture != null) this.emit('talent');
        if (this.flushNext || this.pending || this.count >= 76) this.flush();
        this.publish();
      })
      .catch((e: unknown) => {
        if (this.disposed) return;
        this.failed = cmd;
        this.inflight = undefined;
        this.prior = this.panel;
        this.panel = 'sync';
        this.clear();
        this.sound();
        this.error = e instanceof Error && e.name !== 'AbortError' ? e.message : '足迹保存超时，请检查网络';
        this.publish();
      });
  }
  retry() {
    const cmd = this.failed;
    if (!cmd) return;
    this.error = '';
    this.failed = undefined;
    this.panel = this.prior;
    this.submit(cmd);
    this.sound();
  }
  dispose() {
    this.disposed = true;
    this.listeners.clear();
    this.clear();
    this.audio.silence();
  }
}
