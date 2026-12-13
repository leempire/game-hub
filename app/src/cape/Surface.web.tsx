import React, { useEffect, useRef } from 'react';
import { mount, type DisplayProps } from './display';

export default function Surface({ pilot, quality, failed }: DisplayProps) {
  const element = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = element.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: quality === 'high',
      powerPreference: 'high-performance',
    });
    if (!gl) {
      failed('浏览器未开启 WebGL 2，请开启硬件加速或使用其他浏览器。');
      return;
    }
    function resize() {
      if (!canvas) return;
      const { width, height } = canvas.getBoundingClientRect();
      const pixels = quality === 'high' ? 1860000 : 550000;
      const scale = Math.min(Math.sqrt(pixels / Math.max(1, width * height)), devicePixelRatio || 1);
      const w = Math.max(1, Math.round(width * scale)),
        h = Math.max(1, Math.round(height * scale));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    let fence: WebGLSync | null = null;
    const stop = mount(
      gl,
      { pilot, quality, failed },
      () => {
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      },
      () => {
        if (!fence) return true;
        if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
        gl.deleteSync(fence);
        fence = null;
        return true;
      },
    );
    function lost(event: Event) {
      event.preventDefault();
      stop();
      failed('浏览器暂停了图形服务，请重新载入海湾。');
    }
    canvas.addEventListener('webglcontextlost', lost);
    return () => {
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      if (fence) gl.deleteSync(fence);
      stop();
    };
  }, [pilot, quality, failed]);
  return (
    <canvas
      ref={element}
      aria-label="岬湾立体海景"
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        pointerEvents: 'none',
        position: 'absolute',
        inset: 0,
      }}
    />
  );
}
