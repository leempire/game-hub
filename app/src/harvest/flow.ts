// 网络发出后，只有客户端开始下一次界面刷新才确认。慢设备合并确认，避免积压过期状态。
// 帧号只用于这条连接的流量控制。计分、输入顺序及动作回执与它无关。
export function harvestFlow(ack: (seed: number, frame: number) => boolean) {
  let next: number | undefined,
    season = -1,
    seen = -1,
    sent = -4;
  function reset() {
    if (next !== undefined) cancelAnimationFrame(next);
    next = undefined;
    season = -1;
    seen = -1;
    sent = -4;
  }
  return {
    accept(seed: number, frame: number) {
      if (season !== seed || frame < seen) {
        reset();
        season = seed;
      }
      seen = frame;
      if (next !== undefined || seen < sent + 4) return;
      next = requestAnimationFrame(() => {
        next = undefined;
        if (ack(season, seen)) sent = seen;
      });
    },
    reset,
  };
}
