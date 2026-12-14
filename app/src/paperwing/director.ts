import {
  Airspace,
  bearing,
  clamp,
  complete,
  compress,
  copyRun,
  move,
  nextFlight,
  position,
  replay,
  spawn,
  wrap,
  type Chart,
  type City,
  type Command,
  type Input,
  type Mode,
  type Order,
  type Plane,
  type Progress,
  type Run,
  type Sky,
  type Sight,
  type Event,
} from './flight';
import type { Options } from './prefs';
import { shadow, difference, type Shadow } from './ghost';
import { capacity, editView, expose, frameRun, type Postcard, type ViewChange } from './postcard';
import type { Effects } from './sound';

export type Page = 'port' | 'fly' | 'result';
export type Panel =
  | 'pause'
  | 'help'
  | 'settings'
  | 'chart'
  | 'leave'
  | 'replace'
  | 'sync'
  | 'photo'
  | 'journal'
  | 'splits';
export type Lens = 'trail' | 'nose' | 'wide';
export type Aim = { x: number; y: number; w: number };
export type Snapshot = {
  page: Page;
  panel?: Panel;
  mode: Mode;
  spot: number;
  sky: Sky;
  lens: Lens;
  ready: boolean;
  loading: number;
  opts: Options;
  progress: Progress;
  reference?: number[];
  run: Run;
  steer: number;
  pitch: number;
  boost: boolean;
  editing: boolean;
  saving: boolean;
  warning: string;
  note: string;
  aim?: Aim;
  sight?: Sight;
  assist: boolean;
  photo?: Postcard;
  photoIndex: number;
  photoSaved: boolean;
};
export type Frame = {
  shadow?: Shadow;
  sight?: Sight;
  run: Run;
  preview: boolean;
  sky: Sky;
  time: number;
  lens: Lens;
  opts: Options;
  snap: number;
  spin: number;
  tilt: number;
  glow: number;
  manual: boolean;
  photo?: Postcard;
};

const movement = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ']);
const supported = new Set([...movement, 'r', 'c', 'm', 'j', 'p', 'escape']);
const messages: Record<Event, string> = {
  water: '触水了 · 重新放飞',
  building: '碰到楼宇 · 重新放飞',
  edge: '到达边界 · 已返回',
  center: '穿心',
  ring: '过环',
  finish: '送达',
};

export class Director {
  readonly c: Chart;
  readonly space: Airspace;
  private subscribers = new Set<() => void>();
  private state!: Snapshot;
  private closed = false;
  private hidden = false;
  private loadingPct = 0;
  private ready = false;
  private progress: Progress;
  private opts: Options;
  private page: Page = 'port';
  private panel?: Panel;
  private lastPanel?: Panel;
  private photo?: Postcard;
  private photoIndex = -1;
  private photoSaved = false;
  private mode: Mode = 'letter';
  private trace: Progress['ghost'];
  private reference?: number[];
  private spot = 0;
  private sky: Sky = 'sunset';
  private lens: Lens = 'trail';
  private run: Run;
  private held = new Set<string>();
  private stick = [0, 0];
  private boost = false;
  private assisting = false;
  private spin = 0;
  private tilt = 0;
  private drag = false;
  private display = 0;
  private time = 0;
  private last = 0;
  private before?: Plane;
  private snap = 0;
  private note = '';
  private until = 0;
  private light = 0;
  private aim?: Aim;
  private sight?: Sight;
  private orders: Order[] = [];
  private count = 0;
  private editing = false;
  private resetPending = false;
  private sending?: Command;
  private again?: Command;
  private warning = '';
  constructor(
    data: City,
    options: Options,
    private post: (action: Command) => Promise<Progress>,
    private savePrefs: (opts: Options) => void,
    private sound: Effects,
  ) {
    const { chart, ...saved } = data;
    this.progress = saved;
    this.trace = saved.ghost;
    this.c = chart;
    this.space = new Airspace(chart);
    this.opts = {
      ...options,
      // 旧服务短暂滚动时没有观景点，保留本机记录。
      stamps: chart.sights
        ? options.stamps.filter((k) => chart.sights?.some((q) => q.key === k))
        : options.stamps,
    };
    this.mode = nextFlight(saved, 'free')?.key ?? 'letter';
    this.sky = chart.routes[this.mode].sky;
    this.run = spawn(chart, this.mode);
    this.publish();
  }

  get = () => this.state;
  subscribe = (fn: () => void) => {
    this.subscribers.add(fn);
    return () => {
      this.subscribers.delete(fn);
    };
  };

  private publish() {
    if (this.closed) return;
    this.state = {
      page: this.page,
      panel: this.panel,
      mode: this.mode,
      sky: this.sky,
      lens: this.lens,
      spot: this.spot,
      ready: this.ready,
      loading: this.loadingPct,
      opts: this.opts,
      progress: this.progress,
      reference: this.reference,
      run: copyRun(this.run),
      steer: this.stick[0],
      pitch: this.stick[1],
      boost: this.boost,
      editing: this.editing,
      warning: this.warning,
      saving: !!(this.sending || this.count || this.again),
      note: this.time < this.until ? this.note : '',
      aim: this.aim,
      sight: this.mode === 'free' ? this.sight : undefined,
      assist: this.assisting,
      photo: this.panel === 'photo' ? this.photo : undefined,
      photoIndex: this.photoIndex,
      photoSaved: this.photoSaved,
    };
    this.last = this.time;
    for (const fn of this.subscribers) fn();
  }
  private clear() {
    this.stick = [0, 0];
    this.boost = this.drag = this.assisting = false;
    this.held.clear();
    this.spin = this.tilt = this.display = 0;
    this.before = undefined;
  }
  private play() {
    if (!this.hidden && this.opts.sound && !this.panel && this.page === 'fly')
      this.sound.resume(this.opts.music);
  }
  dispose() {
    this.closed = true;
    this.sound.dispose();
    this.subscribers.clear();
    this.clear();
  }
  setReady(ready: boolean, pct = ready ? 100 : 0) {
    if (this.closed || (this.ready === ready && this.loadingPct === pct)) return;
    this.ready = ready;
    this.loadingPct = pct;
    if (!ready && this.page === 'fly' && !this.panel) this.open('pause');
    this.publish();
  }
  suspend(hidden: boolean) {
    this.hidden = hidden;
    if (hidden) {
      if (this.page === 'fly' && !this.panel) this.open('pause');
      this.clear();
      this.sound.silence();
    }
  }
  private show(note: string, duration = 1.45) {
    this.note = note;
    this.until = this.time + duration;
  }
  private resetView() {
    this.clear();
    this.lens = 'trail';
    this.snap++;
    this.aim = undefined;
    this.until = this.light = 0;
  }
  setOption(change: Partial<Options>) {
    this.opts = { ...this.opts, ...change };
    this.savePrefs(this.opts);
    this.publish();
  }

  select(mode: Mode, spot = this.spot, sky = this.sky) {
    if (this.editing || this.page !== 'port') return;
    this.mode = mode;
    if (mode !== 'free') this.sight = undefined;
    this.spot = spot;
    this.sky = mode === 'free' ? sky : this.c.routes[mode].sky;
    this.run = spawn(this.c, mode, spot);
    this.resetView();
    this.publish();
  }

  private enter(run: Run) {
    this.resetView();
    this.page = 'fly';
    this.mode = run.route;
    if (run.route !== 'free') this.sight = undefined;
    this.reference = run.route === 'free' ? undefined : this.progress.records[run.route]?.fast?.splits;
    if (run.route !== 'free') this.sky = this.c.routes[run.route].sky;
    this.run = copyRun(run);
    this.panel = this.lastPanel = undefined;
    if (this.hidden) this.panel = 'pause';
    this.play();
    this.sound.cue('cast');
    this.publish();
  }
  start(force = false) {
    if (this.editing || this.sending || this.again || !this.ready || this.count) return;
    if (this.mode === 'free') {
      this.enter(spawn(this.c, this.mode, this.spot));
      return;
    }
    if (!force && nextFlight(this.progress, this.mode)) {
      this.open('replace');
      return;
    }
    if (this.opts.sound) this.sound.resume(this.opts.music);
    void this.submit({ revision: this.progress.revision, route: this.mode });
  }
  resume() {
    if (this.editing || this.sending || this.again || !this.ready || this.page !== 'port') return;
    const selected = nextFlight(this.progress, this.mode);
    if (!selected) return;
    const run = this.progress.run;
    if (run && !run.result && run.route === selected.key) this.enter(run);
    else void this.submit({ revision: this.progress.revision, route: selected.key, resume: true });
  }
  port() {
    if (this.sending || this.again || this.count) return;
    this.sound.silence();
    this.panel = this.lastPanel = undefined;
    this.page = 'port';
    this.select(this.mode);
  }
  open(panel: Panel) {
    if (this.panel === 'sync' || this.editing) return;
    if (this.page !== 'fly' && panel === 'pause') return;
    if (panel === 'journal' && (this.mode !== 'free' || !this.c.sights?.length)) return;
    if (panel === 'photo') {
      if (!this.ready) return;
      const browse = this.page === 'port';
      if (browse && !this.opts.album.length) return;
      this.photoIndex = browse ? 0 : -1;
      this.photoSaved = false;
      this.photo = browse ? this.opts.album[0] : expose(this.run, this.sky, this.time, this.opts.skin);
      this.snap++;
    }
    this.lastPanel = this.panel === 'pause' ? 'pause' : undefined;
    this.panel = panel;
    this.clear();
    this.sound.silence();
    this.flush();
    this.publish();
  }
  close() {
    if (this.panel === 'sync' || this.editing || this.resetPending) return;
    if (this.panel === 'photo') {
      this.photo = undefined;
      this.snap++;
    }
    this.panel = this.lastPanel;
    this.lastPanel = undefined;
    if (!this.panel) this.play();
    this.publish();
  }
  // 可自选起点，也可直接从服务器建议的地点放飞。途中切换目标时保留纸机姿态。
  navigate(key?: string, depart = false) {
    if ((this.panel !== 'journal' && this.panel !== 'chart') || this.mode !== 'free' || this.editing)
      return;
    const sight = this.c.sights?.find((item) => item.key === key);
    if (key && !sight) return;
    if (
      depart &&
      (!sight || !this.ready || this.page !== 'port' || this.sending || this.again || this.count)
    )
      return;
    this.sight = sight;
    this.aim = undefined;
    if (depart && sight) {
      this.spot = sight.spot;
      this.start();
      return;
    }
    this.lastPanel = undefined;
    this.close();
  }

  // 漫游没有积分，印章和邮册一样只保存在本机。跳过重生帧，不从碰撞前的位置跨越判定。
  private visit() {
    const p = this.run.plane;
    for (const sight of this.c.sights ?? []) {
      const [x, y, z] = sight.point;
      if ((x - p.x) ** 2 + (y - p.y) ** 2 + (z - p.z) ** 2 > sight.radius ** 2) continue;
      const found = this.opts.stamps.includes(sight.key);
      if (this.sight?.key === sight.key) {
        this.sight = undefined;
        this.aim = undefined;
      } else if (found) continue;
      this.light = this.time + 0.69;
      this.sound.cue(found ? 'ring' : 'center');
      const stamps = this.opts.stamps;
      this.show(
        (found ? '抵达' : '新章 ' + (stamps.length + 1) + '/' + this.c.sights!.length) +
          ' · ' +
          sight.name,
        2.8,
      );
      if (!found) this.setOption({ stamps: [...stamps, sight.key] });
      return;
    }
  }

  compose(change: ViewChange) {
    if (this.panel !== 'photo' || !this.photo || this.photoIndex >= 0) return;
    this.photo = editView(this.photo, change);
    this.photoSaved = false;
    this.snap++;
    this.publish();
  }
  storeView() {
    if (this.panel !== 'photo' || !this.photo || this.photoIndex >= 0 || this.photoSaved) return;
    this.photoSaved = true;
    this.setOption({ album: [this.photo, ...this.opts.album].slice(0, capacity) });
  }
  browse(step: number, remove = false) {
    if (this.panel !== 'photo' || this.photoIndex < 0) return;
    const album = this.opts.album.slice();
    if (remove) album.splice(this.photoIndex, 1);
    if (!album.length) {
      this.close();
      this.setOption({ album });
      return;
    }
    this.photoIndex = (this.photoIndex + album.length + step) % album.length;
    this.photo = album[this.photoIndex];
    this.snap++;
    if (remove) this.setOption({ album });
    else this.publish();
  }
  retry() {
    if (this.again && !this.sending) void this.submit(this.again);
  }

  // 发包之后的操纵暂存在 orders。收到回执时只回放尚未提交的输入。
  private async submit(cmd: Command) {
    if (this.closed || this.sending) return;
    this.editing = !('orders' in cmd);
    this.sending = cmd;
    this.warning = '';
    this.publish();
    try {
      const ack = await this.post(cmd);
      if (this.closed) return;
      this.sending = this.again = undefined;
      this.editing = false;
      this.progress = ack;
      const run = ack.run!;
      if (this.panel === 'sync') this.panel = 'pause';
      if ('route' in cmd) {
        this.trace = ack.ghost;
        this.enter(run);
        return;
      }
      if (run.result) {
        this.resetPending = false;
        this.orders = [];
        this.count = 0;
        this.clear();
        this.run = copyRun(run);
        this.page = 'result';
        this.panel = this.lastPanel = undefined;
        this.sound.silence();
        if (this.opts.sound && !this.hidden) {
          this.sound.resume(false);
          this.sound.cue('finish');
        }
      } else {
        const next = replay(this.space, run, this.orders);
        if (next.hits !== this.run.hits || next.leg !== this.run.leg) {
          this.snap++;
          this.before = undefined;
        }
        this.run = next;
        if ('recover' in cmd) {
          this.clear();
          this.snap++;
          this.show('已返回安全位置');
          this.panel = this.lastPanel = undefined;
          if (this.hidden) this.panel = 'pause';
          this.play();
        }
        if (this.panel || complete(this.c, next) || this.count >= this.c.rules.hz) this.flush();
        if (this.resetPending && !this.sending) {
          this.resetPending = false;
          this.recover();
        }
      }
      this.publish();
    } catch (error) {
      if (this.closed) return;
      this.again = cmd;
      this.sending = undefined;
      this.editing = false;
      this.warning = error instanceof Error ? error.message : '保存中断，请检查网络';
      this.clear();
      this.panel = 'sync';
      this.lastPanel = undefined;
      this.sound.silence();
      this.publish();
    }
  }
  private flush() {
    if (!this.count || this.sending || this.again || this.mode === 'free') return;
    const orders = this.orders;
    this.count = 0;
    this.orders = [];
    void this.submit({ revision: this.progress.revision, orders });
  }
  recover() {
    if (!this.ready || this.editing || this.again || this.page !== 'fly') return;
    if (this.mode === 'free') {
      this.space.reset(this.run, this.spot);
      this.resetView();
      this.panel = this.lastPanel = undefined;
      this.play();
      this.publish();
    } else if (this.sending || this.count) {
      this.resetPending = true;
      this.open('pause');
    } else {
      void this.submit({ revision: this.progress.revision, recover: true });
    }
  }

  cycleLens() {
    this.lens = this.lens === 'trail' ? 'wide' : this.lens === 'wide' ? 'nose' : 'trail';
    this.spin = this.tilt = 0;
    this.drag = false;
    this.snap++;
    this.publish();
  }
  moveStick(x: number, y: number) {
    this.stick = [clamp(x, -1, 1), clamp(y, -1, 1)];
    this.publish();
  }
  wind(on: boolean) {
    this.boost = on;
    this.publish();
  }
  look(x: number, y: number, down: boolean) {
    this.drag = down;
    if (down) {
      this.spin = wrap(this.spin - x);
      this.tilt = clamp(this.tilt + y, -0.7, 0.82);
    }
  }

  keyDown(key: string, repeat: boolean) {
    if (!supported.has(key)) return false;
    if (this.panel || repeat) return true;
    if (movement.has(key)) this.held.add(key);
    if (key === 'p' || key === 'escape') this.open('pause');
    if (key === 'm') this.open('chart');
    if (key === 'j') {
      if (this.mode !== 'free' || !this.c.sights?.length) return false;
      this.open('journal');
    }
    if (key === 'c') this.cycleLens();
    if (key === 'r') this.recover();
    return true;
  }
  keyUp(key: string) {
    this.held.delete(key);
  }

  private input(): Input {
    const axis = (k: string, alt: string) => Number(this.held.has(k) || this.held.has(alt));
    const x = this.stick[0] || axis('d', 'arrowright') - axis('a', 'arrowleft');
    const y = this.stick[1] || axis('w', 'arrowup') - axis('s', 'arrowdown');
    let steer = x,
      incline = this.opts.invert ? -y : y;
    const boost = this.boost || this.held.has(' ');
    this.assisting = false;
    const r = this.run;
    if (this.opts.assist && r.route !== 'free' && !complete(this.c, r)) {
      const ring = this.c.routes[r.route].rings[r.leg];
      const p = r.plane;
      const diff = wrap(bearing(position(p), ring) - p.heading);
      const range = Math.hypot(ring[0] - p.x, ring[2] - p.z);
      // 松杆且已大致瞄准时修正余量，不干涉主动转向或使用借风。
      if (range < 365 && Math.abs(diff) < 0.37 && range > 5) {
        if (!x) steer = clamp((diff - 0.155 * p.bank) * 2.1, -0.45, 0.45);
        if (!y && !boost) {
          const slope = (ring[1] - p.y) / Math.max(28, range) + this.c.rules.glide - p.draft / p.speed;
          incline = clamp(slope / (slope > 0 ? this.c.rules.climb : this.c.rules.dive), -0.45, 0.48);
        }
        this.assisting = Math.abs(steer - x) > 0.028 || (!y && Math.abs(incline) > 0.037);
      }
    }
    return [Math.round(steer * 100), Math.round(incline * 100), Number(boost)];
  }

  updateAim(value?: Aim) {
    this.aim = value;
  }

  tick(delta: number): Frame | undefined {
    if (this.closed || this.hidden) return;
    const dt = clamp(delta, 0, 0.2);
    const rolling = this.page === 'fly' && this.ready && !this.panel && !this.editing;
    if (!this.panel) this.time += dt;
    if (rolling) {
      if (!this.drag) {
        const f = Math.exp(-dt * 5.2);
        this.spin *= f;
        this.tilt *= f;
      }
      this.display += dt * this.c.rules.hz;
      const official = this.run.route !== 'free';
      while (this.display >= 1 && !complete(this.c, this.run)) {
        this.display--;
        const input = this.input();
        this.before = { ...this.run.plane };
        const event = move(this.space, this.run, this.spot, input);
        if (official) {
          this.count++;
          compress(this.orders, input);
        } else if (!event) this.visit();
        if (event) {
          if (event === 'edge' || event === 'water' || event === 'building') {
            this.before = undefined;
            this.snap++;
            this.clear();
          } else this.light = this.time + 0.69;
          if (event !== 'finish') this.sound.cue(event);
          const comparison =
            this.opts.ghost && (event === 'center' || event === 'ring')
              ? this.reference?.[this.run.leg - 1]
              : undefined;
          if (comparison)
            this.show(
              messages[event] + ' · ' + difference(this.run.ticks - comparison, this.c.rules.hz),
              1.95,
            );
          else this.show(messages[event]);
        }
        if (this.count >= 210) {
          this.open('pause');
          break;
        }
        if (official && (event || this.count >= this.c.rules.hz)) this.flush();
      }
      if (this.time - this.last >= 0.056 || this.run.result) {
        this.sound.update(this.run.plane);
        this.publish();
      }
    }
    const run = copyRun(this.run);
    if (rolling && this.before && !complete(this.c, run)) {
      const f = this.display,
        a = this.before,
        b = run.plane;
      for (const k of ['x', 'y', 'z', 'bank', 'pitch'] as const) b[k] = a[k] + (b[k] - a[k]) * f;
      b.heading = a.heading + wrap(b.heading - a.heading) * f;
    }
    if (this.panel === 'photo' && this.photo) {
      const shot = this.photo;
      return {
        run: frameRun(this.run, shot),
        preview: false,
        sky: shot.sky,
        time: shot.time,
        lens: 'trail',
        opts: { ...this.opts, skin: shot.skin, steady: true, guides: false },
        snap: this.snap,
        spin: shot.spin,
        tilt: shot.tilt,
        glow: 0,
        manual: false,
        photo: shot,
      };
    }
    // 插值进度与当前纸机相同，暂停、浏览邮册和自由探索不显示航迹。
    const tick = run.ticks - (rolling && this.before ? 1 - this.display : 0);
    return {
      run,
      sight: this.page === 'fly' && run.route === 'free' ? this.sight : undefined,
      shadow:
        rolling && this.opts.ghost && run.route !== 'free' && !complete(this.c, run)
          ? shadow(this.trace, tick, position(run.plane), this.c.rules.hz)
          : undefined,
      preview: this.page === 'port',
      sky: this.sky,
      time: this.time,
      lens: this.lens,
      opts: this.opts,
      snap: this.snap,
      spin: this.spin,
      tilt: this.tilt,
      manual: this.drag,
      glow: Math.max(0, this.light - this.time) / 0.69,
    };
  }
}
