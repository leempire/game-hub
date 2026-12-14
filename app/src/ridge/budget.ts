// 统计真正提交的帧。浏览器等待 GPU 的多次动画回调仍可处理输入，不能算作新帧。
const ratios = [1, 0.84, 0.71, 0.6] as const;
export const firstReduction = ratios[1];

export function pictureScale(level: number, width: number, height: number) {
  const floor = 236 / Math.max(1, Math.min(width, height));
  return Math.min(1, Math.max(floor, ratios[level] ?? 1));
}

// 取景、拍照和初次降档维持原始阴影与倒影精度。压低持续低帧时的附加渲染开销。
export function auxiliaryScale(level: number) {
  return level >= 3 ? 0.6 : level === 2 ? 0.8 : 1;
}

export class FrameBudget {
  private last: number | null = null;
  private level = 0;
  private samples = 0;
  private total = 0;
  private late = 0;
  private stable = 0;

  private reset() {
    this.samples = 0;
    this.late = 0;
    this.total = 0;
  }

  pause() {
    this.last = null;
    this.stable = 0;
    this.reset();
  }

  submit(now: number) {
    const delta = this.last == null ? 0 : now - this.last;
    this.last = now;
    if (delta <= 0) return this.level;
    // 单次系统调度或资源解码不能单独触发降档。极慢设备须有连续的慢帧。
    this.total += Math.min(165, delta);
    this.samples++;
    if (delta >= 40) this.late++;
    if (this.total < 780 || this.samples < 5) return this.level;
    const mean = this.total / this.samples;
    if (mean > 39 && this.late * 2 >= this.samples) {
      this.level = Math.min(ratios.length - 1, this.level + 1);
      this.stable = 0;
    } else if (mean < 23 && this.late * 10 < this.samples && this.level) {
      // 一档恢复约需四秒余量，避免在目标帧率附近来回跳变。
      if (++this.stable >= 5) {
        this.level--;
        this.stable = 0;
      }
    } else this.stable = 0;
    this.reset();
    return this.level;
  }
}

// 镜头停稳后使用当前画质的原生像素。保存标量快照，游戏的镜头和人物对象会原地更新。
export class ViewRest {
  private since = 0;
  private yaw = NaN;
  private pitch = NaN;
  private x = NaN;
  private z = NaN;
  private y = NaN;

  standing(
    now: number,
    {
      trip,
      lens,
      speed,
      photo,
      shot,
    }: Pick<import('./view').Frame, 'trip' | 'lens' | 'speed' | 'photo' | 'shot'>,
  ) {
    if (
      photo ||
      shot ||
      speed > 0.008 ||
      trip.vy ||
      trip.x !== this.x ||
      trip.z !== this.z ||
      trip.y !== this.y ||
      lens.yaw !== this.yaw ||
      lens.pitch !== this.pitch
    ) {
      this.since = now;
      this.x = trip.x;
      this.y = trip.y;
      this.z = trip.z;
      this.yaw = lens.yaw;
      this.pitch = lens.pitch;
      return false;
    }
    return now - this.since >= 360;
  }
}
