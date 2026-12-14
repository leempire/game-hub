import {
  angle,
  clamp,
  meters,
  record,
  replay,
  sight,
  step,
  type Command,
  type Lens,
  type Order,
  type Save,
  type Shot,
  type Trip,
  type Valley,
} from './world';
import { tripod, type Frame, type Quality } from './view';
import { byName, type Intent, type Outing, type Party } from './party';

export interface Options {
  adaptive: boolean;
  sound: boolean;
  quality: Quality;
  guides: boolean;
  sensitivity: number;
}
export const defaults: Options = {
  adaptive: true,
  sound: true,
  quality: 'high',
  guides: true,
  sensitivity: 1,
};
export type Panel =
  | 'crew'
  | 'companions'
  | 'finish'
  | 'areas'
  | 'pause'
  | 'map'
  | 'journal'
  | 'guide'
  | 'settings'
  | 'leave'
  | 'sync'
  | 'review'
  | null;
export interface Audio {
  resume(): void;
  silence(): void;
  mix(trip: Trip, speed: number, swim: boolean, trail: number): void;
  play(name: 'shutter' | 'discovery' | 'jump' | 'land' | 'water'): void;
}
export interface Snapshot {
  team?: Outing;
  group?: boolean;
  timer?: boolean;
  cramped?: boolean;
  trip: Trip;
  ready: boolean;
  percent: number;
  active: boolean;
  busy: boolean;
  saving: boolean;
  error: string;
  panel: Panel;
  options: Options;
  target: number | null;
  nearest: number;
  lens: Lens;
  photo: boolean;
  shot?: Shot;
  notice: string;
  flash: boolean;
  running: boolean;
  stick: [number, number];
  focus: ReturnType<typeof sight>;
  speed: number;
  revision: number;
}
const keys = new Set([
  'a',
  'd',
  'w',
  's',
  'q',
  'e',
  'arrowleft',
  'arrowright',
  'arrowup',
  'arrowdown',
  'shift',
  ' ',
  'c',
  'r',
  'm',
  'j',
  'p',
  'escape',
  'enter',
  '-',
  '=',
  '+',
  '1',
  '2',
  '4',
  '8',
]);

function near(v: Valley, p: Trip) {
  return v.data.places.reduce(
    (best, a, i, list) => (meters(p, a) < meters(p, list[best]) ? i : best),
    0,
  );
}

// 模拟帧独立于 React 和 GPU 提交。网络只排一条写请求，慢回包之后重放仍在本机的输入。
export class Expedition {
  private listeners = new Set<() => void>();
  private state!: Snapshot;
  private ready = false;
  private percent = 0;
  private active = false;
  private hidden = false;
  private gone = false;
  private running = false;
  private pressed = new Set<string>();
  private jump = false;
  private stick: [number, number] = [0, 0];
  private drag?: [number, number];
  private panel: Panel = null;
  private prior: Panel = null;
  private restore: Panel = null;
  private target: number | null = null;
  private photo = false;
  private deerCamera = false;
  private shot?: Shot;
  private lens: Lens;
  private heading: number;
  private trip: Trip;
  private speed = 0;
  private notice = '';
  private noticeUntil = 0;
  private flashUntil = 0;
  private queue: Order[] = [];
  private count = 0;
  private fraction = 0;
  private elapsed = 0;
  private report = 0;
  private inflight?: Command;
  private failed?: Command;
  private action?: Pick<Command, 'lens' | 'travel'>;
  private error = '';
  private flushNext = false;
  private dirty = false;
  constructor(
    readonly v: Valley,
    private saved: Save,
    private options: Options,
    private send: (cmd: Command) => Promise<Save>,
    private audio: Audio,
    private remember: (o: Options) => void,
    readonly party?: Party,
  ) {
    this.active = !!party;
    this.trip = { ...saved.trip };
    this.heading = saved.trip.yaw;
    this.lens = { yaw: this.heading, pitch: this.startPitch(), zoom: 1, aspect: 16 / 9 };
    this.publish();
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  get = () => this.state;
  get grouped() {
    return !!this.party;
  }
  get adaptive() {
    return this.options.adaptive;
  }
  private publish() {
    if (this.gone) return;
    const group = this.photo && this.party?.group;
    const focus = this.photo && !group ? sight(this.v, this.trip, this.lens) : undefined;
    this.state = {
      team: this.party?.view,
      group,
      timer: this.party?.timer,
      cramped:
        group &&
        !tripod(
          this.v,
          this.trip,
          this.lens,
          this.party?.view.players.filter((p) => p.online),
        ),
      ready: this.ready,
      percent: this.percent,
      active: this.active,
      trip: { ...this.trip },
      busy: this.locked(),
      saving: !!(this.inflight || this.action || this.failed || this.flushNext),
      panel: this.panel,
      options: this.options,
      target: this.target,
      nearest: near(this.v, this.trip),
      photo: this.photo,
      lens: { ...this.lens },
      shot: this.shot,
      notice: this.noticeUntil > this.elapsed ? this.notice : '',
      flash: this.flashUntil > this.elapsed,
      running: this.running || this.pressed.has('shift'),
      stick: this.stick,
      error: this.error,
      focus,
      speed: this.speed,
      revision: this.saved.revision,
    };
    this.report = this.elapsed;
    for (const fn of this.listeners) fn();
  }
  private locked() {
    return !!(
      this.party?.locked ||
      this.action ||
      this.inflight?.lens ||
      this.inflight?.travel != null ||
      this.failed ||
      this.count >= 300
    );
  }
  private message(text: string, duration = 3.3) {
    this.notice = text;
    this.noticeUntil = this.elapsed + duration;
  }
  private muteInput() {
    this.party?.input(0, 0, 0, this.elapsed);
    this.pressed.clear();
    this.stick = [0, 0];
    this.drag = undefined;
    this.jump = false;
    this.speed = 0;
  }
  private mix() {
    if (this.active && this.ready && !this.panel && !this.hidden && this.options.sound)
      this.audio.resume();
    else this.audio.silence();
  }
  private play(event: Parameters<Audio['play']>[0]) {
    if (!this.hidden && this.options.sound && !this.panel) this.audio.play(event);
  }
  loading(n: number) {
    this.percent = n;
    this.publish();
  }
  setReady(ok: boolean) {
    if (this.gone) return;
    this.ready = ok;
    this.percent = ok ? 100 : 0;
    if (!ok) this.muteInput();
    this.mix();
    this.publish();
  }
  start() {
    if (!this.ready || this.panel) return;
    this.active = true;
    this.mix();
    this.publish();
  }
  open(panel: Exclude<Panel, null>) {
    if (this.gone || this.failed) return;
    this.prior = this.panel === 'pause' ? 'pause' : null;
    this.panel = panel;
    this.muteInput();
    this.mix();
    this.flush();
    this.publish();
  }
  review(shot: Shot) {
    this.shot = shot;
    this.panel = 'review';
    this.publish();
  }
  close() {
    if (this.panel === 'sync') return;
    if (this.panel === 'review') {
      this.shot = undefined;
      this.panel = 'journal';
    } else {
      this.panel = this.prior;
      this.prior = null;
    }
    this.mix();
    this.publish();
  }
  suspend(hidden: boolean) {
    this.hidden = hidden;
    if (hidden && this.active && !this.panel) this.open('pause');
    else this.mix();
  }
  option<K extends keyof Options>(key: K, value: Options[K]) {
    this.options = { ...this.options, [key]: value };
    this.remember(this.options);
    this.mix();
    this.publish();
  }
  choose(site: number | null) {
    this.target = site;
    this.panel = null;
    this.prior = null;
    this.mix();
    this.publish();
  }
  travel(site: number) {
    if (this.locked() || !this.trip.found.includes(site)) return;
    if (this.party) return this.act({ op: 'travel', site });
    this.action = { travel: site };
    this.flush();
    this.publish();
  }
  receive(next: Outing, sync = false) {
    if (this.gone || !this.party) return;
    const prev = this.party.view;
    const result = this.party.receive(this.v, next, this.trip, this.elapsed, sync);
    if (!result) return;
    this.trip = result.trip;
    if (result.warp) {
      this.muteInput();
      this.heading = this.trip.yaw;
      if (!sync) {
        this.lens = { ...this.lens, yaw: this.heading, pitch: this.startPitch(), zoom: 1 };
        this.panel = this.prior = null;
        this.target = null;
        this.photo = false;
        this.party.group = false;
        this.mix();
        this.message('已抵达 · ' + this.v.data.places[near(this.v, this.trip)].name);
      }
    }
    if (!sync) {
      if (next.found.length > prev.found.length) {
        const i = next.found[next.found.length - 1];
        if (this.target === i) this.target = null;
        this.message('队伍发现了' + this.v.data.places[i].name);
        this.play('discovery');
      }
      if (next.book.shots > prev.book.shots) {
        const shot = next.book.album[0];
        const mine = shot.author === next.you;
        const who = mine ? '你' : byName(next, shot.author!);
        const count = shot.seen?.length ?? 0;
        this.message(
          who +
            '拍下了' +
            (count >= 2
              ? count + ' 人合影'
              : shot.group
                ? '纪念照'
                : shot.kind == null
                  ? '风景'
                  : this.v.data.species[shot.kind].name + ' · ' + shot.score + ' 分'),
        );
        if (mine || shot.seen?.includes(next.you)) {
          this.flashUntil = this.elapsed + 0.15;
          this.play('shutter');
        }
      } else if (prev.cue && !next.cue) this.message('合影倒计时已取消');
    }
    if (
      sync ||
      result.warp ||
      next.book !== prev.book ||
      next.host !== prev.host ||
      next.cue?.uid !== prev.cue?.uid ||
      this.elapsed - this.report >= 0.08 ||
      this.panel === 'crew' ||
      this.panel === 'map' ||
      this.state.busy !== this.locked()
    )
      this.publish();
  }
  connectionLost() {
    this.party?.offline();
    this.muteInput();
    this.publish();
  }
  warn(detail: string) {
    this.party?.reject();
    this.message(detail);
    this.publish();
  }
  act(intent: Intent) {
    const team = this.party;
    if (!team) return;
    this.muteInput();
    if (!team.command(intent)) return;
    if (intent.op === 'marker' || intent.op === 'pose') {
      if (this.panel) this.close();
      if (intent.op === 'marker') this.message('已向旅伴标记集合点');
    }
    this.publish();
  }
  changeMode() {
    if (!this.photo || this.locked() || !this.party) return;
    const group = (this.party.group = !this.party.group);
    this.lens.zoom = 1;
    this.lens.pitch = group ? clamp(this.startPitch(), -0.35, 0.12) : this.startPitch();
    this.noticeUntil = 0;
    this.publish();
  }
  changeTimer() {
    if (!this.party || this.locked()) return;
    this.party.timer = !this.party.timer;
    this.publish();
  }
  private startPitch() {
    const { places, framing, pitch } = this.v.data;
    const i = near(this.v, this.trip);
    if (!places[i] || meters(places[i], this.trip) >= (i === 0 ? 22 : 8)) return 0.014;
    return framing?.[i] ?? (i === 0 ? pitch : undefined) ?? 0.014;
  }
  recenter() {
    if (this.party?.locked) return;
    this.lens.yaw = this.heading;
    this.lens.pitch = this.photo && this.deerCamera ? -0.18 : this.startPitch();
    this.publish();
  }
  run() {
    this.running = !this.running;
    this.publish();
  }
  hop() {
    if (!this.panel && !this.locked() && !this.photo) this.jump = true;
  }
  camera() {
    if (this.panel || this.locked()) return;
    this.muteInput();
    if (this.party) this.party.group = false;
    this.photo = !this.photo;
    // 松湖起点保留对准马鹿的首次快门。其他观景点沿用当前俯仰，先取广角。
    if (this.photo)
      this.deerCamera =
        (!this.v.data.area || this.v.data.area === 'songhu') &&
        meters(this.trip, this.v.data.places[0]) < 22;
    if (this.deerCamera)
      this.lens.pitch = clamp(this.lens.pitch + (this.photo ? -0.186 : 0.186), -1.28, 1.28);
    this.lens.zoom = this.photo && this.deerCamera ? this.v.rules.lens[1] : 1;
    this.noticeUntil = 0;
    this.publish();
  }
  zoom(n: number) {
    if (!this.photo || this.locked() || this.party?.group || !this.v.rules.lens.includes(n)) return;
    this.lens.zoom = n;
    this.publish();
  }
  shutter() {
    if (!this.photo || this.locked() || this.panel) return;
    if (this.party) {
      const { group, timer } = this.party;
      this.act({ op: 'photo', lens: { ...this.lens }, group, timer: group && timer });
      return;
    }
    this.muteInput();
    this.play('shutter');
    this.flashUntil = this.elapsed + 0.143;
    this.action = { lens: { ...this.lens } };
    this.flush();
    this.publish();
  }
  move(x: number, y: number) {
    if (this.panel || this.locked()) return;
    const d = Math.max(1, Math.hypot(x, y));
    this.stick = Math.hypot(x, y) > 0.11 ? [x / d, y / d] : [0, 0];
    this.publish();
  }
  look(pos: readonly [number, number] | null | undefined, w: number, h: number) {
    if (!pos) {
      this.drag = undefined;
      return;
    }
    if (this.panel || this.locked()) return;
    if (this.drag) {
      const k =
        (3.19 * this.options.sensitivity) / (Math.max(220, Math.min(w, h) * 1.33) * this.lens.zoom);
      this.lens.yaw = angle(this.lens.yaw + (pos[0] - this.drag[0]) * k);
      this.lens.pitch = clamp(this.lens.pitch - (pos[1] - this.drag[1]) * k, -1.39, 1.39);
    }
    if (this.party?.group) this.lens.pitch = clamp(this.lens.pitch, -0.78, 0.28);
    this.drag = [...pos];
  }
  keyDown(key: string, repeat = false) {
    if (!this.active || this.panel || !keys.has(key)) return false;
    if (repeat || this.pressed.has(key)) return true;
    this.pressed.add(key);
    switch (key) {
      case 'p':
        this.open('pause');
        break;
      case 'escape':
        if (this.photo) this.camera();
        else this.open('pause');
        break;
      case 'm':
        this.open('map');
        break;
      case 'j':
        this.open('journal');
        break;
      case 'r':
        this.recenter();
        break;
      case 'c':
        this.camera();
        break;
      case ' ':
        if (this.photo) this.shutter();
        else this.hop();
        break;
      case 'enter':
        if (this.photo) this.shutter();
        break;
      case '-':
      case '+':
      case '=': {
        const list = this.v.rules.lens,
          i = list.indexOf(this.lens.zoom);
        this.zoom(list[clamp(i + (key === '-' ? -1 : 1), 0, list.length - 1)]);
        break;
      }
      case '1':
      case '2':
      case '4':
      case '8':
        this.zoom(Number(key));
        break;
    }
    return true;
  }
  keyUp(key: string) {
    this.pressed.delete(key);
  }
  private advance() {
    const held = (key: string) => (this.pressed.has(key) ? 1 : 0);
    const r = this.v.rules;
    const lens = this.lens;
    lens.yaw = angle(lens.yaw + ((held('e') - held('q')) * 2.31) / r.rate / lens.zoom);
    if (this.photo) {
      lens.pitch = clamp(
        lens.pitch + ((held('arrowup') - held('arrowdown')) * 1.31) / r.rate / lens.zoom,
        -1.39,
        1.39,
      );
      lens.yaw = angle(
        lens.yaw + ((held('arrowright') - held('arrowleft')) * 1.64) / r.rate / lens.zoom,
      );
    }
    if (this.party?.group) lens.pitch = clamp(lens.pitch, -0.78, 0.28);
    const dx =
      this.stick[0] + held('d') - held('a') + (this.photo ? 0 : held('arrowright') - held('arrowleft'));
    const dy =
      this.stick[1] + held('s') - held('w') + (this.photo ? 0 : held('arrowdown') - held('arrowup'));
    const k = (this.photo ? 38 : 100) / Math.max(1, Math.hypot(dx, dy));
    const s = Math.sin(lens.yaw),
      c = Math.cos(lens.yaw);
    const x = Math.round((dx * c - dy * s) * k),
      z = Math.round((dx * s + dy * c) * k);
    const flags = Number(this.jump) + ((this.running || held('shift')) && !this.photo ? 2 : 0);
    this.jump = false;
    const p = this.trip,
      vy = p.vy,
      m = p.meters,
      water = p.y <= -r.depth + 0.001;
    step(this.v, p, x, z, flags);
    if (this.party) this.party.input(x, z, flags, this.elapsed);
    else {
      record(this.queue, x, z, flags);
      this.count++;
      this.dirty ||= !!(x || z || flags & 1 || vy);
    }
    const pace = (p.meters - m) * r.rate;
    this.heading = angle(this.heading + angle(p.yaw - this.heading) * 0.262);
    this.speed += (pace - this.speed) * 0.283;
    if (!water && p.y <= -r.depth + 0.001) this.play('water');
    else if (vy < -3 && p.vy === 0) this.play('land');
    else if (vy === 0 && p.vy > 0) this.play('jump');
    if (this.count >= 270 || (this.count >= 112 && this.dirty)) this.flush();
  }

  tick(dt: number, aspect: number): Frame | null {
    if (this.hidden || this.gone) return null;
    this.elapsed += Math.min(0.3, dt);
    this.lens.aspect = clamp(aspect, 0.2, 5);
    if (this.ready && this.active && !this.panel && !this.locked()) {
      this.fraction += Math.min(0.21, dt) * this.v.rules.rate;
      while (this.fraction >= 1 && !this.locked()) {
        this.advance();
        this.fraction--;
      }
      if (this.options.sound)
        this.audio.mix(
          this.trip,
          this.speed,
          this.trip.y <= -this.v.rules.depth + 0.01,
          this.v.trail(this.trip.x, this.trip.z),
        );
    }
    if (this.elapsed - this.report >= 0.085 && ((this.active && !this.panel) || this.state.flash))
      this.publish();
    const shot = this.shot;
    const lens = this.active
      ? this.lens
      : {
          ...this.lens,
          yaw: this.trip.yaw + 0.061 * Math.sin(this.elapsed * 0.084),
          pitch: this.startPitch() + 0.028,
        };
    const party = this.party;
    const crew =
      party && !shot
        ? party
            .sample(this.elapsed)
            .filter((person) => person.online || person.id === party.view.you)
            .map((person) =>
              person.id === party.view.you
                ? {
                    ...person,
                    x: this.trip.x,
                    y: this.trip.y,
                    z: this.trip.z,
                    yaw: this.trip.yaw,
                    meters: this.trip.meters,
                    vy: this.trip.vy,
                    speed: this.speed,
                  }
                : person,
            )
        : undefined;
    return {
      crew,
      self: party?.view.you,
      group: !!(party?.group && this.photo),
      fixedCamera: party && party.view.cue?.uid === party.view.you ? party.view.cue : undefined,
      trip: this.trip,
      lens,
      photo: this.photo,
      shot,
      heading: this.heading,
      speed: this.speed,
      title: !this.active,
      clock: shot
        ? shot.tick / this.v.rules.rate
        : this.active
          ? this.trip.tick / this.v.rules.rate
          : this.elapsed,
    };
  }

  private flush() {
    if (this.party || this.failed || this.gone) return;
    if (this.inflight) {
      this.flushNext = true;
      return;
    }
    this.flushNext = false;
    if (!this.queue.length && !this.action) return;
    const payload = { revision: this.saved.revision, orders: this.queue, ...this.action };
    this.queue = [];
    this.count = 0;
    this.dirty = false;
    this.action = undefined;
    this.submit(payload);
  }
  private submit(command: Command) {
    this.inflight = command;
    this.publish();
    void this.send(command)
      .then((next) => {
        if (this.gone) return;
        const before = this.saved.trip;
        this.saved = next;
        this.trip = replay(this.v, next.trip, this.queue);
        this.inflight = undefined;
        if (command.travel != null) {
          this.heading = this.trip.yaw;
          this.photo = false;
          this.lens = { ...this.lens, yaw: this.heading, pitch: this.startPitch(), zoom: 1 };
          this.target = null;
          this.prior = null;
          this.panel = null;
          this.mix();
          this.message('回到' + this.v.data.places[command.travel].name);
        } else if (command.lens) {
          const shot = this.trip.album[0];
          if (shot.kind != null) {
            const best = before.best[shot.kind];
            const name = this.v.data.species[shot.kind].name;
            this.message(
              (!best ? '首次记录  ' : shot.score > best.score ? '刷新最佳  ' : '已收录  ') +
                name +
                ' · ' +
                shot.score +
                ' 分',
            );
            if (!best) this.play('discovery');
          } else this.message('已收录风景照 · ' + this.v.data.places[shot.site].name);
        } else if (this.trip.found.length > before.found.length) {
          const i = this.trip.found[this.trip.found.length - 1];
          this.message('发现 ' + this.v.data.places[i].name + ' · 已解锁返回');
          this.play('discovery');
          if (this.target === i) this.target = null;
        }
        if (this.flushNext || this.action || this.count >= 270) this.flush();
        this.publish();
      })
      .catch((e: unknown) => {
        if (this.gone) return;
        this.failed = command;
        this.inflight = undefined;
        this.restore = this.panel;
        this.panel = 'sync';
        this.muteInput();
        this.mix();
        this.error = e instanceof Error && e.name !== 'AbortError' ? e.message : '保存超时，请检查网络';
        this.publish();
      });
  }
  retry() {
    if (!this.failed) return;
    const same = this.failed;
    this.failed = undefined;
    this.error = '';
    this.panel = this.restore;
    this.submit(same);
    this.mix();
  }
  dispose() {
    this.gone = true;
    this.listeners.clear();
    this.muteInput();
    this.audio.silence();
  }
}
