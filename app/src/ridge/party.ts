import {
  angle,
  clamp,
  meters,
  type Gesture,
  type Hiker,
  type Lens,
  type Shot,
  type Trip,
  type Valley,
} from './world';

export interface Companion extends Hiker {
  online: boolean;
  moved: number;
  seq: number;
  photos: number;
}
interface Member {
  id: number;
  name: string;
  seat: number;
  meters: number;
  photos: number;
  departed: boolean;
  discoveries: number;
}
export interface Summary {
  game: 'ridge';
  match: string;
  area: string;
  name: string;
  frame: number;
  found: number[];
  finished: boolean;
  reason: string | null;
  book: { shots: number; album: Shot[]; best: Record<string, Shot>; group: number };
  roster: Member[];
}
export interface Outing extends Summary {
  you: number;
  host: number;
  timer: number;
  emotes: Gesture[];
  players: Companion[];
  marker: { uid: number; x: number; z: number; until: number } | null;
  cue: { uid: number; at: number; eye: [number, number, number]; pitch: number; yaw: number } | null;
}
export type Update = Pick<
  Outing,
  'you' | 'match' | 'frame' | 'host' | 'players' | 'marker' | 'cue' | 'found'
> &
  Partial<Outing>;
export type Intent =
  | { op: 'marker' | 'cancel' | 'finish' }
  | { op: 'pose'; pose: Gesture }
  | { op: 'meet'; target: number }
  | { op: 'travel'; site: number }
  | { op: 'photo'; lens: Lens; group: boolean; timer: boolean };

export const byName = (outing: Summary, id: number) =>
  outing.roster.find((m) => m.id === id)?.name ?? '旅伴';
export const me = (outing: Outing) => outing.players.find((p) => p.id === outing.you);
export function here(outing: Outing): Trip {
  const p = me(outing);
  if (!p) throw Error('你已离开这支队伍');
  const { x, y, z, vy, yaw, meters } = p;
  return { x, y, z, vy, yaw, meters, tick: outing.frame, found: outing.found, ...outing.book };
}

function tween(from: Companion | undefined, to: Companion, f: number) {
  if (!from || !from.online || from.moved !== to.moved || f >= 1 || meters(from, to) > 5) return to;
  return {
    ...to,
    x: from.x + (to.x - from.x) * f,
    z: from.z + (to.z - from.z) * f,
    y: from.y + (to.y - from.y) * f,
    speed: from.speed + (to.speed - from.speed) * f,
    meters: from.meters + (to.meters - from.meters) * f,
    yaw: from.yaw + angle(to.yaw - from.yaw) * f,
  };
}

// 服务端保有比赛、相机和进度。移动先在本机走一步，远端在相邻两次快照间插值。
// 摇杆归零和跳跃立即发，按住前进时低频续约。重连同步之前不提交任何旧动作。
export class Party {
  group = false;
  timer = true;
  online = true;
  private sequence: number;
  private inputSeq = 0;
  private since = -1;
  private prior: Companion[] = [];
  private received = 0;
  private span = 0;
  private motion = false;
  private last = '';
  private wait = 0;
  constructor(
    public view: Outing,
    private send: (message: Record<string, unknown>) => boolean,
  ) {
    this.sequence = me(view)?.seq ?? 0;
  }
  get locked() {
    return !this.online || this.view.finished || !!this.wait || this.view.cue?.uid === this.view.you;
  }
  input(dx: number, dz: number, flags: number, elapsed: number) {
    if (this.locked) return;
    const moving = !!(dx || dz || flags & 1);
    if (!moving && !this.motion) return;
    const next = [dx, dz, flags].join(',');
    if (
      moving &&
      this.motion &&
      !(flags & 1) &&
      elapsed - this.since < (next === this.last ? 0.16 : 0.052)
    )
      return;
    const seq = ++this.sequence;
    if (!this.send({ type: 'ridge_input', match: this.view.match, seq, dx, dz, flags })) return;
    this.since = elapsed;
    this.inputSeq = seq;
    this.last = next;
    this.motion = moving;
  }
  command(action: Intent) {
    if (!this.online || this.view.finished || this.wait) return false;
    const seq = ++this.sequence;
    if (!this.send({ type: 'ridge_action', match: this.view.match, seq, ...action })) return false;
    if (['meet', 'travel', 'photo', 'finish', 'cancel'].includes(action.op)) this.wait = seq;
    return true;
  }
  reject() {
    this.wait = 0;
  }
  offline() {
    this.online = false;
    this.motion = false;
    this.wait = 0;
    this.inputSeq = 0;
  }
  sample(now: number) {
    if (!this.span || now - this.received >= this.span) return this.view.players;
    const f = clamp((now - this.received) / this.span, 0, 1);
    return this.view.players.map((q) =>
      q.id === this.view.you
        ? q
        : tween(
            this.prior.find((p) => p.id === q.id),
            q,
            f,
          ),
    );
  }
  receive(v: Valley, next: Outing, predicted: Trip, now: number, sync: boolean) {
    const p = me(next);
    if (!p || next.match !== this.view.match || (!sync && next.frame < this.view.frame)) return;
    const warp = sync || me(this.view)?.moved !== p.moved;
    if (sync) this.offline();
    this.online = true;
    this.sequence = Math.max(this.sequence, p.seq);
    if (p.seq >= this.wait) this.wait = 0;
    this.prior = this.sample(now);
    this.span = sync ? 0 : clamp((next.frame - this.view.frame) / v.rules.rate, 0.052, 0.21);
    this.received = now;
    this.view = next;
    const trip = here(next);
    const gap = meters(trip, predicted);
    // 输入还在路上时保留本机起步，松手收到确认后恢复精确落脚点。
    if (!warp && gap < 2.4 && (this.motion || p.seq < this.inputSeq)) {
      const k = p.seq < this.inputSeq && gap < 0.75 ? 1 : gap < 0.48 ? 0.88 : 0.62;
      trip.x += (predicted.x - trip.x) * k;
      trip.z += (predicted.z - trip.z) * k;
      trip.meters += (predicted.meters - trip.meters) * k;
      trip.yaw = predicted.yaw;
      if (p.seq < this.inputSeq && predicted.vy > 0) {
        trip.y = predicted.y;
        trip.vy = predicted.vy;
      } else if (!trip.vy) trip.y = v.footing(trip.x, trip.z);
    }
    return { trip, warp };
  }
}
