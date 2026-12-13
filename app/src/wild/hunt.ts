import { angle, clamp, meters, type Order } from '../ridge/world';
import type { Quality } from '../ridge/view';
import type { LandscapeArt } from '../ridge/scene';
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
  quality: Quality;
  sound: boolean;
  first: boolean;
  assist: boolean;
  sensitivity: number;
  fps: boolean;
}
export const defaults: Options = {
  quality: 'high',
  sound: true,
  first: false,
  assist: true,
  sensitivity: 1,
  fps: false,
};
export type Panel = 'pause' | 'leave' | 'map' | 'story' | 'learn' | 'sync' | 'settings' | 'controls' | null;
export interface Audio {
  resume(): void;
  silence(): void;
  mix(s: Wolf, swim: boolean): void;
  play(event: 'sniff' | 'jump' | 'catch' | 'hit' | 'howl' | 'talent' | 'water' | 'alert'): void;
}
export interface Signal {
  index: number;
  kind: number;
  distance: number;
  heading: number;
  status: string;
  reach: number;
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
  mark: number;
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
    const d = meters(a, s) * (i === prefer ? 0.73 : 1);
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
  const distance = meters(a, s);
  const heading = Math.atan2(a.x - s.x, s.z - a.z);
  const dazed = a.daze > s.tick,
    flee = a.flight > s.tick;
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
  const status = !close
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
  'v',
  'm',
  'b',
  'j',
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
  private track = -1;
  private mark = -1;
  private cooldown = 0;
  private message = '';
  private goneAt = 0;
  private clock = 0;
  private fraction = 0;
  private nextReport = 0;
  private stick: [number, number] = [0, 0];
  private pointer?: readonly [number, number];
  private pressed = new Set<string>();
  private jump = false;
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
    this.track = closest(v, this.s);
    this.publish();
  }
  get = () => this.state;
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
      s.y > -this.v.rules.depth + 0.001
    );
  }
  private publish() {
    const sign = track(this.v, this.s, this.track);
    const busy = !!(this.pending || this.inflight?.learn != null || this.inflight?.travel != null);
    this.state = {
      ready: this.ready,
      percent: this.percent,
      active: this.active,
      panel: this.panel,
      opts: this.options,
      revision: this.saved.revision,
      wolf: {
        ...this.s,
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
      mark: this.mark,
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
    if (!this.s.leaps) this.hint('沿金色足迹靠近 · 亮起时扑跃', 5.5);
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
    if (key === 'first') this.pitch = value ? -0.046 : -0.13;
    this.sound();
    this.publish();
  }
  stance(n: number) {
    if (!this.blocked()) {
      this.mode = this.mode === n ? 0 : n;
      this.publish();
    }
  }
  scent() {
    if (this.blocked()) return;
    this.sniff = !this.sniff;
    if (this.sniff) this.lock();
    else this.hint('已收起气味线索', 1.5);
    this.publish();
  }
  private lock() {
    this.mark = -1;
    this.track = closest(this.v, this.s, this.filter);
    const signal = track(this.v, this.s, this.track);
    if (signal) {
      this.yaw = signal.heading;
      this.cooldown = 0;
      this.hint('正在追踪' + this.v.data.species[signal.kind].name, 1.7);
    } else this.hint('这片领地的猎物还没回来');
    this.emit('sniff');
  }
  select(filter: number) {
    this.filter = filter;
    this.sniff = true;
    this.lock();
    this.panel = this.back = null;
    this.sound();
    this.publish();
  }
  markSite(index: number) {
    this.mark = index;
    this.sniff = false;
    const d = this.v.data.places[index];
    this.yaw = Math.atan2(d.x - this.s.x, this.s.z - d.z);
    this.panel = this.back = null;
    this.sound();
    this.hint('前往' + d.name);
    this.publish();
  }
  jumpNow() {
    if (this.blocked()) return;
    if (!this.canLeap()) {
      if (this.s.energy < this.v.data.hunt.cost) this.hint('先缓一缓，恢复体力', 1.4);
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
    this.track = closest(w, p, this.filter, this.track);
    const signal = track(w, p, this.track);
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
        w.ground(a.x, a.z) + w.data.species[signal.kind].center - p.y - 0.82,
        signal.distance,
      );
      const incline = this.options.first ? slope : slope * 0.65 - 0.115;
      this.pitch += clamp(incline - this.pitch, -0.17, 0.17) * 0.28;
    }
    let ax = Math.round((dx * Math.cos(aim) - dz * Math.sin(aim)) * k);
    let az = Math.round((dx * Math.sin(aim) + dz * Math.cos(aim)) * k);
    const leap = this.jump && this.canLeap();
    const flags = (held('shift') ? 2 : this.mode) + (leap ? 4 : 0);
    if (leap) {
      let direction = dx || dz ? Math.atan2(ax, -az) : this.yaw;
      if (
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
    step(w, p, ax, az, flags);
    record(this.queue, ax, az, flags);
    this.count++;
    this.heading = angle(this.heading + angle(p.yaw - this.heading) * (p.leap ? 0.58 : 0.37));
    if (leap) this.emit('jump');
    if (!water && p.y <= -r.depth + 0.001) this.emit('water');
    if (prevEnergy >= h.cost && p.energy < h.cost && p.sprint && !p.leap)
      this.hint('体力不足 · 松开疾跑恢复', 1.6);
    if (signal && !alert && p.beasts[signal.index].flight > p.tick) this.emit('alert');
    if (count < p.kills.reduce((a, b) => a + b, 0)) {
      const kind = p.beasts.findIndex(
        (a, i) => a.down === p.tick + w.data.species[w.data.spawns[i][0]].delay,
      );
      const name = kind >= 0 ? w.data.species[w.data.spawns[kind][0]].name : '猎物';
      const gain = p.stock - stock + p.carry - carry;
      this.hint('捕获' + name + '　口粮 +' + gain + (p.chapter === 1 ? ' · 可回巢交粮' : ''), 3.2);
      this.emit('catch');
      this.mode = 0;
      this.track = closest(w, p, this.filter);
    } else if (!hit && p.hit) {
      this.hint('猎物已减速 · 再扑一次', 2.3);
      this.emit('hit');
    } else if (p.leaps && p.tick === p.ready - h.cooldown + h.leap && !p.hit)
      this.hint('扑空了 · 靠近后再试', 1.55);
    if (p.found.length > found) {
      const i = p.found[p.found.length - 1];
      this.hint('发现' + w.data.places[i].name + ' · 已解锁回巢', 3.2);
      if (this.mark === i) this.mark = -1;
      this.emit('howl');
    } else if (p.stock > stock) {
      this.hint('已交粮 · 巢中共 ' + p.stock + ' 份', 2.6);
      this.emit('howl');
    }
    if (this.mark >= 0 && meters(p, w.data.places[this.mark]) < h.stash) this.mark = -1;
    if (p.chapter !== chapter && p.chapter === h.story.length) {
      this.hint('族群重聚 · 已完成迁徙故事', 4.6);
      this.emit('howl');
    }
    if (this.count >= 76 || p.found.length > found || p.carry !== carry || p.stock !== stock) this.flush();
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
    const yaw = title ? angle(p.yaw + 2.17 + Math.sin(this.clock * 0.13) * 0.28) : this.yaw;
    const pitch = title ? -0.072 : this.pitch;
    const sign = track(this.v, p, this.track);
    const h = this.v.data.hunt;
    const jump = p.leap ? Math.sin(Math.PI * (1 - p.leap / h.leap)) : 0;
    const crouch = p.stealth ? 0.216 : 0;
    const mount = title
      ? {
          anchor: 0.67,
          distance: aspect < 1 ? 2.74 : 2.49,
          lift: aspect < 1 ? 0.58 : 0.215,
          shoulder: aspect < 1 ? 0 : -0.775,
          eyes: 0.96,
        }
      : {
          anchor: 0.765 - crouch,
          distance: aspect < 1 ? 4.7 : 3.89,
          lift: 0.746 - crouch * 0.52 + Math.min(0.48, p.speed * 0.032),
          shoulder: aspect < 1 ? 0 : 0.47,
          eyes: this.v.rules.eyes - crouch + 0.23 * jump,
        };
    return {
      wolf: p,
      trip: { x: p.x, y: p.y, z: p.z, meters: p.meters, yaw: p.yaw, tick: p.tick, vy: 0 },
      lens: { yaw, pitch, zoom: 1, aspect },
      photo: eyes,
      speed: p.speed,
      heading: this.heading,
      clock: this.clock,
      title,
      mount,
      gaze: !title && this.sniff && sign?.close ? sign.heading : this.heading,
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
  travel(site: number) {
    if (!this.state.busy && this.s.found.includes(site)) {
      this.pending = { travel: site };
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
        if (cmd.travel != null) {
          this.heading = this.yaw = this.s.yaw;
          this.pitch = -0.13;
          this.mark = -1;
          this.mode = 0;
          this.track = closest(this.v, this.s, this.filter);
          this.back = this.panel = null;
          this.sound();
          this.hint('回到' + this.v.data.places[cmd.travel].name + ' · 储粮 ' + this.s.stock);
          this.emit('howl');
        } else if (cmd.learn != null) this.emit('talent');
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
