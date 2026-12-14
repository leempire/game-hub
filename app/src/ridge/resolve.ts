import type { BufferSet, Device, Target, GL } from '../cape/gl';
import { firstReduction, pictureScale } from './budget';
import { head } from './shaders';

// expo-gl 的 invalidateFramebuffer 在移动参数数组后又访问原数组，原生端跳过此可选提示。
// 深度仍由下一次 draw 前的 clear 重置。WebGL2 上可让分块 GPU 避免回写临时深度。
export function depthDiscard(gl: GL) {
  if ('endFrameEXP' in gl || typeof gl.invalidateFramebuffer !== 'function') return () => {};
  const attachments = [gl.DEPTH_ATTACHMENT];
  return () => gl.invalidateFramebuffer(gl.FRAMEBUFFER, attachments);
}

// 仅缩放场景。分辨率档位共用一张图，切档时改 viewport，避免重建纹理和 FBO。
// WebGL2 不能直接 blit 到开启 MSAA 的默认缓冲，故用独立的线性采样通道。
export function resolution(device: Device, quad: BufferSet, depthBits: 16 | 24 = 16) {
  const gl = device.gl;
  const copy = device.program(
    head +
      `
layout(location=0) in vec2 pos;
out vec2 uv;
uniform vec2 area;
void main(){
  gl_Position = vec4(pos, 0.0, 1.0);
  uv = (pos * 0.5 + 0.5) * area;
}`,
    head +
      `
uniform sampler2D lowRes;
uniform vec2 edge;
in vec2 uv;
out vec4 frag;
void main(){
  frag = texture(lowRes, min(uv, edge));
}`,
  );
  copy.samplers({ lowRes: 0 });
  let target: Target | undefined;
  let pool: Device | undefined;
  let width = 0,
    height = 0;
  let disabled = false;
  const discard = depthDiscard(gl);

  function select(level: number) {
    const w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight;
    const scale = pictureScale(level, w, h);
    if (disabled || scale >= 0.985) return;
    const capacity = Math.max(scale, firstReduction);
    const fullWidth = Math.ceil(w * capacity),
      fullHeight = Math.ceil(h * capacity);
    width = Math.round(w * scale);
    height = Math.round(h * scale);
    if (target?.width === fullWidth && target.height === fullHeight) return target;
    try {
      if (!pool) pool = device.temporary();
      else pool.release();
      target = pool.target(fullWidth, fullHeight, false, depthBits);
      return target;
    } catch {
      // 额外纹理内存紧张的机器仍可退回原来的直绘路径。
      pool?.release();
      disabled = true;
      device.targetView();
      return;
    }
  }

  function begin(dest?: Target) {
    device.targetView(dest);
    if (dest) gl.viewport(0, 0, width, height);
  }

  function finish(dest?: Target) {
    if (!dest) return;
    discard();
    device.targetView();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    copy.use();
    copy.pair('area', width / dest.width, height / dest.height);
    copy.pair('edge', (width - 0.5) / dest.width, (height - 0.5) / dest.height);
    device.useTex(0, dest.texture);
    device.draw(quad);
  }

  return { select, begin, finish, discard };
}
