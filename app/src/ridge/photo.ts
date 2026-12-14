import type { Device, Target } from '../cape/gl';
import type { Shot } from './world';
import type { Frame, Quality } from './view';
import { writePhoto } from './photoFile';

export function still(shot: Shot, rate: number, eyes: number): Frame {
  return {
    lens: shot,
    shot,
    clock: shot.tick / rate,
    photo: true,
    heading: shot.yaw,
    speed: 0,
    trip: { x: shot.x, y: shot.y - eyes, z: shot.z, yaw: shot.yaw, tick: shot.tick, vy: 0, meters: 0 },
  };
}

export function printSize(aspect: number, edge: number) {
  if (!Number.isFinite(aspect) || aspect < 0.2 || aspect > 5) throw Error('无法读取照片画幅');
  return aspect > 1
    ? { width: edge, height: Math.round(edge / aspect) }
    : { width: Math.round(edge * aspect), height: edge };
}

type Draw = (frame: Frame, step: number, target: Target) => unknown;
type Save = (shot: Shot) => Promise<string>;
const printers = new WeakMap<object, Save>();

// 只给挂载中的场景注册。以快门记录重新画一帧，不依赖屏幕大小、当前人物或交换缓冲。
export function attachPrinter(
  game: object,
  device: Device,
  draw: Draw,
  quality: Quality,
  rate: number,
  eyes: number,
) {
  const pool = device.temporary();
  let busy = false;
  const save: Save = async (shot) => {
    if (busy) throw Error('请等待上一张保存完成');
    busy = true;
    const frame = still(shot, rate, eyes);
    try {
      let target: Target | undefined;
      for (const edge of quality === 'high' ? [1920, 1280, 800] : [1280, 800]) {
        const { width, height } = printSize(shot.aspect, edge);
        try {
          // 16 位深度无法在远景中可靠地区分河面与背后的坡地。
          target = pool.target(width, height, false, 24);
          break;
        } catch {
          pool.release();
          device.targetView();
          // 释放这一轮分配错误，别让低一档的成功读取带着上一档的显存告警。
          if (!('endFrameEXP' in device.gl)) device.gl.getError();
        }
      }
      if (!target) throw Error('图形内存不足，请切换流畅画质重试');
      draw(frame, 0, target);
      // 写入器在返回 Promise 之前读取像素或提交原生读取请求，然后立刻归还主画布。
      const file = writePhoto(device.gl, target, 'Wuling-' + Date.now() + '-' + shot.no + '.jpg');
      device.targetView();
      return await file;
    } finally {
      busy = false;
      if (printers.get(game) === save) {
        device.targetView();
        pool.release();
      }
    }
  };
  printers.set(game, save);
  return () => {
    if (printers.get(game) === save) printers.delete(game);
  };
}

export async function savePhoto(game: object, shot: Shot) {
  const save = printers.get(game);
  if (!save) throw Error('照片还在加载，请稍后重试');
  return save(shot);
}
