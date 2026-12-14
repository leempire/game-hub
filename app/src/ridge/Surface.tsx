import React, { useCallback } from 'react';
import SceneSurface from '../SceneSurface';
import { FrameBudget } from './budget';
import { attachPrinter } from './photo';
import { loadTexture, type SurfaceProps } from '../sceneGL';
import { Device } from '../cape/gl';
import { createScene, ids, type Textures, type LandscapeArt } from './scene';
import type { Quality, Frame } from './view';
export interface SceneGame {
  readonly v: import('./world').Valley;
  readonly art?: LandscapeArt;
  readonly adaptive: boolean;
  readonly grouped?: boolean;
  loading(value: number): void;
  setReady(ready: boolean): void;
  tick(dt: number, aspect: number): Frame | null;
  get(): {
    active: boolean;
    panel: string | null;
    ready: boolean;
    shot?: { no: number };
    revision: number;
  };
  painted?(now: number): void;
}

interface Props {
  game: SceneGame;
  quality: Quality;
  failed: (message: string) => void;
}

function mount({ game, quality, failed }: Props): SurfaceProps['attach'] {
  return (gl, present, canDraw = () => true) => {
    const device = new Device(gl);
    let stopped = false,
      request = 0;
    let detach: (() => void) | undefined;
    function dispose() {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(request);
      detach?.();
      game.setReady(false);
      device.release();
    }
    function fail(e: unknown) {
      if (stopped) return;
      dispose();
      failed(e instanceof Error ? e.message : '绘制山谷失败');
    }
    async function init() {
      if (!gl.createVertexArray) throw Error('此设备需要支持 OpenGL ES 3.0');
      game.loading(4);
      let loaded = 0;
      const area = game.v.data.area;
      const foliage =
        area === 'guilin' || area === 'dunhuang'
          ? { trees: require('../../assets/ridge_trips/grove.webp') }
          : {};
      const entries = Object.entries({ ...ids, ...foliage, ...game.art?.textures });
      const images = Object.fromEntries(
        await Promise.all(
          entries.map(async ([name, id]) => {
            const data = await loadTexture(id);
            if (!stopped) game.loading(4 + Math.round((22 * ++loaded) / entries.length));
            return [name, data];
          }),
        ),
      ) as Textures;
      if (stopped) return;
      const draw = await createScene(
        device,
        game.v,
        images,
        quality,
        async (n) => {
          if (stopped) throw Error('已离开');
          game.loading(n);
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          if (stopped) throw Error('已离开');
        },
        game.art,
        game.grouped,
      );
      if (stopped) return;
      if (!game.art)
        detach = attachPrinter(game, device, draw, quality, game.v.rules.rate, game.v.rules.eyes);
      const budget = new FrameBudget();
      let last = 0,
        painted = 0,
        frozen = '';
      const loop = (now: number) => {
        if (stopped) return;
        request = requestAnimationFrame(loop);
        try {
          const w = gl.drawingBufferWidth,
            h = gl.drawingBufferHeight;
          if (!w || !h) return;
          const dt = last ? Math.max(0, (now - last) * 0.001) : 0;
          const { active, panel, ready, shot, revision } = game.get();
          if (ready && dt < 0.012) return;
          last = now;
          const frame = game.tick(dt, w / h);
          if (!frame || !active || panel || !ready || !game.adaptive) budget.pause();
          if (!frame) return;
          // 浏览器慢 GPU 不排帧。等待时仍采样输入，暂停或看相册时只重绘发生变化的画面。
          const key = panel ? [panel, w, h, shot?.no ?? 0, revision].join('/') : '';
          if (ready && ((key && key === frozen) || (!active && !panel && now - painted < 51))) return;
          if (!canDraw()) return;
          frozen = key;
          painted = now;
          const step = active && ready && !panel && game.adaptive ? budget.submit(now) : 0;
          draw(frame, step);
          present();
          game.painted?.(now);
          if (!ready) game.setReady(true);
        } catch (e) {
          fail(e);
        }
      };
      game.loading(98);
      request = requestAnimationFrame(loop);
    }
    void init().catch(fail);
    return dispose;
  };
}

export default function Surface({ game, quality, failed }: Props) {
  const attach = useCallback<SurfaceProps['attach']>(
    (gl, present, canDraw) => mount({ game, quality, failed })(gl, present, canDraw),
    [game, quality, failed],
  );
  return (
    <SceneSurface
      label={game.art?.label ?? '雾岭行记三维山谷'}
      high={quality === 'high'}
      attach={attach}
      failed={failed}
    />
  );
}
