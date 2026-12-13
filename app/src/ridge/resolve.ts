import type { BufferSet, Device, Target } from '../cape/gl';
import { firstReduction, pictureScale } from './budget';
import { head } from './shaders';

// 仅缩放场景。分辨率档位共用一张图，切档时改 viewport，避免重建纹理和 FBO。
// WebGL2 不能直接 blit 到开启 MSAA 的默认缓冲，故用独立的线性采样通道。
export function resolution(device: Device, quad: BufferSet) {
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
  const depth = [gl.DEPTH_ATTACHMENT];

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
      target = pool.target(fullWidth, fullHeight);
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
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, depth);
    device.targetView();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    copy.use();
    copy.pair('area', width / dest.width, height / dest.height);
    copy.pair('edge', (width - 0.5) / dest.width, (height - 0.5) / dest.height);
    device.useTex(0, dest.texture);
    device.draw(quad);
  }

  return { select, begin, finish };
}
