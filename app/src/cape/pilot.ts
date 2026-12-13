import {
  angleDelta,
  bearing,
  clamp,
  compress,
  distance,
  move,
  replay,
  type Chart,
  type Hull,
  type Mark,
  type Mode,
  type Order,
  type Progress,
  type Route,
  type Weather,
} from './helm';
import type { CameraMode, Lens } from './water';
import type { Frame, Quality } from './scene';

export interface Options {
  sound: boolean;
  steady: boolean;
  assist: boolean;
  quality: Quality;
}
export const defaults: Options = { sound: true, steady: false, assist: true, quality: 'high' };
export type Panel = 'pause' | 'settings' | 'help' | 'map' | 'leave' | 'replace' | 'sync' | null;
export type Phase = 'port' | 'drive' | 'result';
export type Payload = { revision: number } & ({ route: string } | { orders: Order[] } | { recover: true });
export interface Effects {
  resume: () => void;
  silence: () => void;
  mix: (h: Hull) => void;
  play: (event: 'buoy' | 'arrival' | 'impact') => void;
}

export interface Snapshot {
  mode: Mode;
  route: Route;
  phase: Phase;
  panel: Panel;
  ready: boolean;
  loading: number;
  busy: boolean;
  saving: boolean;
  options: Options;
  camera: CameraMode;
  progress: Progress;
  time: number;
  leg: number;
  mark?: Mark;
  hold: number;
  hits: number;
  hull: Hull;
  throttle: number;
  steer: number;
  jet: number;
  brake: boolean;
  assisting: boolean;
  notice: string;
  error: string;
  aim?: { x: number; y: number; w: number };
}
const keys = new Set([
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'w',
  's',
  'a',
  'd',
  'q',
  'e',
  ' ',
  'x',
  'c',
  'm',
  'escape',
  'p',
  'r',
]);
const axis = (n: number) => Math.round(clamp(n, -100, 100));

// 模拟与 React 解耦。键鼠、双指和服务端回包共用同一条舵令队列。
export class Pilot {
  private listeners = new Set<() => void>();
  private state: Snapshot;
  private phase: Phase = 'port';
  private panel: Panel = null;
  private mode: Mode = 'light';
  private route: Route;
  private hull: Hull;
  private lens: Lens = { mode: 'chase', azimuth: 0, elevation: 0, steady: false };
  private held = new Set<string>();
  private throttle = 0;
  private steer = 0;
  private side = 0;
  private stopping = false;
  private assisting = false;
  private steps = 0;
  private seconds = 0;
  private fraction = 0;
  private lastReport = -1;
  private noticeUntil = 0;
  private notice = '';
  private error = '';
  private prevPanel: Panel = null;
  private aim?: Snapshot['aim'];
  private ready = false;
  private percent = 0;
  private busy = false;
  private suspended = false;
  private failed?: Payload;
  private inflight?: Payload;
  private queued: Order[] = [];
  private frames = 0;
  private drag?: { x: number; y: number; a: number; e: number };
  private disposed = false;
  constructor(
    readonly chart: Chart,
    private progress: Progress,
    private options: Options,
    private save: (p: Payload) => Promise<Progress>,
    private effects: Effects,
    private preferences: (options: Options) => void,
  ) {
    this.mode = progress.voyage?.route ?? 'light';
    this.route = chart.routes[this.mode];
    this.hull = { ...chart.start };
    this.lens.steady = options.steady;
    this.state = this.snapshot();
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  get = () => this.state;
  private get run() {
    return this.phase === 'port' || this.mode === 'free' ? null : this.progress.voyage;
  }
  private get mark() {
    return this.route.marks[this.run?.leg ?? 0];
  }
  private get live() {
    return this.ready && !this.panel && this.phase === 'drive' && !this.suspended && !this.busy;
  }
  private snapshot(): Snapshot {
    const run = this.run;
    return {
      mode: this.mode,
      route: this.route,
      phase: this.phase,
      panel: this.panel,
      ready: this.ready,
      loading: this.percent,
      busy: this.busy,
      saving: !!this.inflight || !!this.frames,
      options: this.options,
      camera: this.lens.mode,
      progress: this.progress,
      time: this.steps / this.chart.boat.hz,
      leg: run?.leg ?? 0,
      mark: this.mark,
      hold: run?.hold ?? 0,
      hits: run?.hits ?? 0,
      hull: { ...this.hull },
      throttle: this.throttle,
      steer: this.steer,
      jet: this.side,
      brake: this.stopping,
      assisting: this.assisting,
      notice: this.seconds < this.noticeUntil ? this.notice : '',
      error: this.error,
      aim: this.aim,
    };
  }
  private publish() {
    if (this.disposed) return;
    this.lastReport = this.seconds;
    this.state = this.snapshot();
    this.listeners.forEach(fn => fn());
  }
  private message(text: string, duration = 2.75) {
    this.notice = text;
    this.noticeUntil = this.seconds + duration;
  }
  loading(percent: number) {
    if (this.percent === percent || this.ready) return;
    this.percent = percent;
    this.publish();
  }
  setReady(ready: boolean) {
    if (this.ready === ready) return;
    this.ready = ready;
    this.percent = ready ? 100 : 0;
    if (!ready && this.phase === 'drive' && !this.panel) this.pause();
    else this.publish();
  }
  change<K extends keyof Options>(key: K, value: Options[K]) {
    if (key === 'quality' && value !== this.options.quality) {
      this.ready = false;
      this.percent = 0;
    }
    this.options = { ...this.options, [key]: value };
    this.lens.steady = this.options.steady;
    this.preferences(this.options);
    if (!this.options.sound) this.effects.silence();
    else if (this.live) this.effects.resume();
    this.publish();
  }
  select(id: Mode, weather: Weather = 'day') {
    if (this.phase !== 'port' || this.busy) return;
    this.mode = id;
    this.route = id === 'free' ? { ...this.chart.free, weather } : this.chart.routes[id];
    this.publish();
  }
  embark(resume = false, replace = false) {
    if (!this.ready || this.busy || this.inflight || this.frames) return;
    const saved = this.progress.voyage;
    if (!resume && this.mode !== 'free' && !replace && saved && !saved.result && saved.tick) {
      this.panel = 'replace';
      this.publish();
      return;
    }
    if (this.options.sound) this.effects.resume();
    this.panel = null;
    this.error = '';
    if (resume && saved && !saved.result) {
      this.mode = saved.route;
      this.route = this.chart.routes[this.mode];
      this.depart();
      return;
    }
    if (this.mode === 'free') {
      this.depart();
      return;
    }
    this.busy = true;
    void this.send({ revision: this.progress.revision, route: this.mode });
  }
  private depart() {
    this.phase = 'drive';
    const run = this.run;
    this.steps = run?.tick ?? 0;
    this.hull = { ...(run?.hull ?? this.chart.start) };
    this.fraction = 0;
    this.center();
    this.cancel();
    this.throttle = 0;
    this.assisting = false;
    this.noticeUntil = 0;
    this.aim = undefined;
    if (this.suspended) this.panel = 'pause';
    this.publish();
  }
  port() {
    if (this.busy || this.inflight || this.frames || this.failed) return;
    this.phase = 'port';
    this.panel = null;
    this.steps = 0;
    this.hull = { ...this.chart.start };
    this.aim = undefined;
    this.noticeUntil = 0;
    this.throttle = 0;
    this.cancel();
    this.effects.silence();
    this.publish();
  }
  recover() {
    if (this.busy || this.inflight || this.frames || this.phase !== 'drive') return;
    this.cancel();
    this.throttle = 0;
    this.center();
    if (this.mode === 'free') {
      this.hull = { ...this.chart.start };
      this.close();
      return;
    }
    this.busy = true;
    void this.send({ revision: this.progress.revision, recover: true });
  }
  private flush() {
    if (!this.frames || this.inflight || this.failed || this.disposed) return;
    const orders = this.queued;
    this.queued = [];
    this.frames = 0;
    void this.send({ revision: this.progress.revision, orders });
  }
  private async send(action: Payload) {
    this.inflight = action;
    if (this.busy || this.panel) this.publish();
    try {
      const next = await this.save(action);
      if (this.disposed) return;
      this.inflight = undefined;
      this.busy = false;
      const before = this.progress.voyage;
      this.progress = next;
      if ('route' in action) {
        this.depart();
        return;
      }
      const run = next.voyage!;
      this.hull = replay(this.chart, this.route, run.hull, this.queued);
      this.steps = run.tick + this.frames;
      if (run.result) {
        this.steps = run.tick;
        this.hull = { ...run.hull };
        this.queued = [];
        this.frames = 0;
        this.phase = 'result';
        this.panel = null;
        this.cancel();
        this.effects.silence();
        if (this.options.sound && !this.suspended) this.effects.play(run.result.success ? 'arrival' : 'impact');
      } else if ('recover' in action) {
        this.message('已回到安全水域');
        this.close();
      } else if (before && before.leg !== run.leg) {
        const was = this.route.marks[before.leg];
        this.message(was.hold ? '停靠完成 · ' + this.mark.label : '已通过 · ' + was.label, 1.56);
        if (this.live && this.options.sound) this.effects.play('buoy');
      }
      if (!this.live || this.frames >= this.chart.boat.hz) this.flush();
      this.publish();
    } catch (err) {
      if (this.disposed) return;
      this.failed = action;
      this.inflight = undefined;
      this.busy = false;
      this.error = err instanceof Error ? err.message : '连接中断';
      this.panel = 'sync';
      this.cancel();
      this.effects.silence();
      this.publish();
    }
  }
  retry() {
    if (!this.failed || this.inflight) return;
    const packet = this.failed;
    this.failed = undefined;
    this.error = '';
    this.busy = true;
    this.panel = null;
    if (this.options.sound && !this.suspended) this.effects.resume();
    void this.send(packet);
  }
  pause(panel: Panel = 'pause') {
    if (this.busy || this.failed || this.disposed) return;
    if (panel === 'help' || panel === 'settings' || panel === 'map') this.prevPanel = this.panel;
    this.panel = panel;
    this.cancel();
    this.effects.silence();
    this.flush();
    this.publish();
  }
  close() {
    if (this.panel === 'sync' || this.busy) return;
    this.panel = this.panel === 'help' || this.panel === 'settings' || this.panel === 'map' ? this.prevPanel : null;
    this.prevPanel = null;
    if (this.live && this.options.sound) this.effects.resume();
    this.publish();
  }
  suspend(flag: boolean) {
    this.suspended = flag;
    if (flag) {
      this.effects.silence();
      if (this.phase === 'drive' && !this.panel) this.pause();
    }
  }
  dispose() {
    this.disposed = true;
    this.effects.silence();
    this.listeners.clear();
  }

  private cancel() {
    this.held.clear();
    this.steer = 0;
    this.side = 0;
    this.stopping = false;
    this.drag = undefined;
  }
  center() {
    this.lens.azimuth = 0;
    this.lens.elevation = 0;
  }
  camera(mode?: CameraMode) {
    const m = this.lens.mode;
    this.lens.mode = mode ?? (m === 'chase' ? 'deck' : m === 'deck' ? 'overhead' : 'chase');
    this.center();
    this.aim = undefined;
    this.publish();
  }
  look(point: [number, number] | null, width: number, height: number) {
    if (!point) {
      this.drag = undefined;
      return;
    }
    if (!this.live) return;
    const [x, y] = point;
    this.drag ??= { x, y, a: this.lens.azimuth, e: this.lens.elevation };
    this.lens.azimuth = this.drag.a - ((x - this.drag.x) * 4.8) / Math.max(width, 340);
    this.lens.elevation = clamp(this.drag.e + ((y - this.drag.y) * 1.25) / Math.max(290, height), -0.27, 0.67);
  }
  gear(value: number) {
    if (!this.live) return;
    this.throttle = axis(value);
    this.assisting = false;
    this.publish();
  }
  wheel(value: number) {
    if (this.live) {
      this.steer = axis(value);
      this.publish();
    }
  }
  jet(value: number) {
    if (this.live) {
      this.side = axis(value);
      this.publish();
    }
  }
  brake(down: boolean) {
    if (!this.live) return;
    this.stopping = down;
    if (down) this.throttle = 0;
    this.publish();
  }
  keyDown(key: string, repeated = false) {
    if (!this.live || !keys.has(key)) return false;
    this.held.add(key);
    if (!repeated) {
      if (key === 'p' || key === 'escape') this.pause();
      if (key === 'c') this.camera();
      if (key === 'm') this.pause('map');
      if (key === 'r') this.center();
      if (key === ' ') this.brake(true);
      if (key === 'x') this.gear(0);
      if (key === 'w' || key === 'arrowup') this.gear(this.throttle + 6);
      if (key === 's' || key === 'arrowdown') this.gear(this.throttle - 6);
    }
    return true;
  }
  keyUp(key: string) {
    if (!this.held.delete(key)) return;
    if (key === ' ') this.brake(false);
    if (['arrowright', 'arrowleft', 'a', 'd'].includes(key)) this.steer = 0;
    if (key === 'q' || key === 'e') this.side = 0;
  }
  private step() {
    const k = this.held;
    const gear = Number(k.has('w') || k.has('arrowup')) - Number(k.has('s') || k.has('arrowdown'));
    const turn = Number(k.has('d') || k.has('arrowright')) - Number(k.has('a') || k.has('arrowleft'));
    const push = Number(k.has('e')) - Number(k.has('q'));
    if (gear) this.throttle = axis(this.throttle + gear * 3);
    if (turn || k.has('a') || k.has('arrowleft')) this.steer = turn * 100;
    if (push || k.has('q')) this.side = push * 100;
    const mark = this.mark;
    const h = this.hull;
    let brake = this.stopping;
    this.assisting = false;
    if (mark?.hold && this.options.assist && this.throttle >= 0 && h.speed >= 0 && !brake) {
      // 只代收油和反推，舵角仍由玩家控制。到达点前留出水流漂移的余量。
      const d = distance(h, mark);
      const slowing = (h.speed * h.speed) / (2 * this.chart.boat.braking);
      if (
        d < mark.radius * 0.78 ||
        (d < slowing + mark.radius * 0.65 && Math.abs(angleDelta(bearing(h, mark) - h.heading)) < 0.75)
      ) {
        this.assisting = true;
        this.throttle = 0;
        brake = true;
      }
    }
    const order: Order = [1, this.throttle, this.steer, this.side, Number(brake)];
    const hit = move(h, this.chart, this.route.current, order);
    this.steps++;
    if (hit) {
      this.message('碰撞 · 收油倒车或侧推脱离');
      if (this.options.sound) this.effects.play('impact');
      this.throttle = 0;
    }
    if (this.mode === 'free') return;
    compress(this.queued, order);
    this.frames++;
    const close = mark && distance(h, mark) < mark.radius + 4.8;
    if (this.frames >= (close ? 6 : this.chart.boat.hz)) this.flush();
    if (this.frames >= 300) {
      this.message('等待航次同步');
      this.pause();
    }
  }
  // 同步和操作均使用 30 Hz 固定小步，长时间失焦不补算。
  tick(dt: number): Frame | null {
    if (this.suspended || this.disposed) return null;
    if (this.live) {
      this.seconds += dt;
      this.fraction += Math.min(0.32, dt) * this.chart.boat.hz;
      while (this.fraction >= 1 && this.live) {
        this.fraction -= 1;
        this.step();
      }
      if (this.seconds - this.lastReport > 0.085) {
        if (this.options.sound) this.effects.mix(this.hull);
        this.publish();
      }
    } else if (this.phase === 'port' && !this.panel) this.seconds += dt;
    if (this.phase === 'port') {
      return {
        hull: this.hull,
        lens: {
          mode: 'chase',
          azimuth: -0.646 + Math.sin(this.seconds * 0.165) * 0.218,
          elevation: 0.064,
          steady: true,
        },
        time: this.seconds,
        weather: this.route.weather,
        intro: true,
      };
    }
    return {
      hull: this.hull,
      lens: this.lens,
      time: this.seconds,
      weather: this.route.weather,
      mark: this.mark,
      previous: this.route.marks[(this.run?.leg ?? 0) - 1],
      holding: !!this.run?.hold,
    };
  }
  aimAt(point: Snapshot['aim']) {
    this.aim = point;
  }
}
