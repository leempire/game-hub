import React, { useCallback } from 'react';
import SceneSurface from '../SceneSurface';
import { loadTexture, type SurfaceProps } from '../sceneGL';
import { Device } from '../cape/gl';
import { FrameBudget } from '../ridge/budget';
import { camera } from './camera';
import type { Director } from './director';
import { scene } from './render';

type Props = { game: Director; high: boolean; failed: (message: string) => void };

export default function Surface({ game, high, failed }: Props) {
  const attach = useCallback<SurfaceProps['attach']>(
    (gl, present, canDraw = () => true) => {
      const device = new Device(gl);
      let stopped = false,
        request = 0;
      function stop() {
        if (stopped) return;
        stopped = true;
        cancelAnimationFrame(request);
        game.setReady(false);
        device.release();
      }
      function fail(e: unknown) {
        if (stopped) return;
        stop();
        failed(e instanceof Error ? e.message : '无法绘制城市，请重新加载。');
      }
      async function init() {
        if (!gl.createVertexArray) throw Error('此设备需要支持 OpenGL ES 3.0');
        game.setReady(false, 5);
        const image = await loadTexture(require('../../assets/cape/clouds.jpg'));
        if (stopped) return;
        const draw = await scene(device, game.space, image, high, async (pct) => {
          if (stopped) throw Error('已退出');
          game.setReady(false, pct);
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          if (stopped) throw Error('已退出');
        });
        if (stopped) return;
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
            if (!w || !h || (last && now - last < 11)) return;
            const dt = last ? Math.max(0, (now - last) * 0.001) : 0;
            last = now;
            const frame = game.tick(dt);
            if (!frame) {
              budget.pause();
              return;
            }
            const state = game.get();
            const still = state.panel || state.page === 'result';
            const key = still
              ? [state.panel, state.page, state.opts.skin, w, h, frame.snap].join('/')
              : '';
            if (state.ready && ((key && key === frozen) || (frame.preview && now - painted < 50))) return;
            if (!canDraw()) return;
            // 候机画面主动限帧，不能把这段间隔算作慢帧。
            const level = state.ready && !still && !frame.preview ? budget.submit(now) : 0;
            if (still || frame.preview) budget.pause();
            frozen = key;
            painted = now;
            const lens = camera(game.space, frame, w / h);
            game.updateAim(draw(frame, lens, level));
            present();
            if (!state.ready) game.setReady(true);
          } catch (e) {
            fail(e);
          }
        };
        game.setReady(false, 98);
        request = requestAnimationFrame(loop);
      }
      void init().catch(fail);
      return stop;
    },
    [game, high, failed],
  );
  return <SceneSurface attach={attach} high={high} failed={failed} label="纸飞机飞过黄浦江两岸" />;
}
