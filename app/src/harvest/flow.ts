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

// 网络正常但 JS 线程忙时，超时定时器可能比已排队的 WS 消息先得到执行机会。
// 如果这次检查本身也明显迟到，留一个事件循环处理积压。没有收到新包时下一次仍会重连。
export function harvestWatchdog(start: number) {
  let previous = start;
  let deferred: number | undefined;
  return (now: number, lastMessage: number) => {
    const stalled = now - previous > 3000;
    previous = now;
    if (now - lastMessage <= 6500) {
      deferred = undefined;
      return false;
    }
    if (stalled && deferred !== lastMessage) {
      deferred = lastMessage;
      return false;
    }
    deferred = undefined;
    return true;
  };
}
