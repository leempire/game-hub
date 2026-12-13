import { seeded } from '../cape/space';
import type { LandscapeArt } from '../ridge/scene';
import { head, scene } from '../ridge/shaders';

const reedV =
  head +
  `
layout(location=0)in vec2 blade;
layout(location=1)in vec4 anchor;
layout(location=2)in vec4 stem;
uniform mat4 vp;
uniform vec3 eye;
uniform float time, range;
out vec3 p;
out vec3 col;
void main(){
 float t=blade.y;
 vec2 dir=stem.xy;
 float dist=length(eye-anchor.xyz);
 float h=anchor.w*t*(1.-smoothstep(range*.71,range,dist));
 float swing=sin(time*1.12+anchor.x*.65-anchor.z*.37+t*1.54);
 float bend=cos(time*.58+anchor.z*.314);
 vec2 side=vec2(dir.y,-dir.x);
 vec2 offset=(.82+.32*swing)*dir*h*t*.4;
 offset.x+=h*t*(.181*swing+.22*bend);
 offset.y+=h*t*(.123*bend);
 offset+=side*(.94-t*.91)*blade.x*stem.z;
 p=anchor.xyz+vec3(offset.x,h*(1.-.32*t*t),offset.y);
 vec3 grass=mix(vec3(.103,.235,.103),vec3(.543,.609,.187),stem.w);
 col=grass*(.487+.872*t)*(.76+.256*blade.x);
 gl_Position=vp*vec4(p,1.);
}`;
const reedF =
  head +
  '#define LAKE\n' +
  scene +
  `
in vec3 p;
in vec3 col;
out vec4 frag;
void main(){
 frag=vec4(atmosphere(col,p),1.);
}`;
const moteV =
  head +
  `
layout(location=0)in vec4 seed;
uniform mat4 vp;
uniform vec3 eye;
uniform float time;
out float dim;
void main(){
 vec3 noise=vec3(sin(seed.y*32.+time*.33)*.64,time*(.089+seed.w*.045),time*.073);
 vec3 off=mod(seed.xyz*18.+noise-eye+9.,18.)-9.;
 vec3 p=eye+off;
 float d=length(off);
 dim=(1.-smoothstep(4.,8.9,d))*smoothstep(.51,1.04,d)*(.127+.33*seed.w)*step(p.y,-.04);
 gl_Position=vp*vec4(p,1.);
 gl_PointSize=clamp((5.+seed.w*13.)/max(.12,d),1.,6.);
}`;
const moteF =
  head +
  `
in float dim;
out vec4 frag;
void main(){
 float dist=length(gl_PointCoord-.5);
 frag=vec4(.77,.95,.89,(1.-smoothstep(.03,.5,dist))*dim);
}`;

/** 水草以八米小块复用。相机跨格时上传近处草丛，水流摇摆和悬浮颗粒只用着色器。 */
export const kelp: NonNullable<LandscapeArt['field']> = (device, v, high, units) => {
  const gl = device.gl;
  const swaying = device.program(reedV, reedF),
    motes = device.program(moteV, moteF);
  swaying.samplers(units);
  const range = high ? 30 : 21,
    extent = high ? 4 : 3;
  const rng = seeded(9410);
  const specks = device.buffer(Float32Array.from({ length: 4 * (high ? 425 : 224) }, rng), [4]);
  const blade = device.buffer(
    new Float32Array([-1, 0, 1, 0, -1, 0.26, 1, 0.26, -1, 0.55, 1, 0.55, -1, 0.81, 1, 0.81, 0, 1]),
    [2],
  );
  const max = (2 * extent + 1) ** 2 * (high ? 13 : 10) * 9;
  const data = new Float32Array(max * 8);
  const props = device.buffer(data, [4, 4], true);
  gl.bindVertexArray(blade.array);
  gl.bindBuffer(gl.ARRAY_BUFFER, props.id);
  for (const i of [1, 2]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, (i - 1) * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.bindVertexArray(null);
  const pool = new Map<number, Float32Array>();
  const grove = (a: number, b: number) => {
    const id = (a + 128) * 271 + b;
    const cached = pool.get(id);
    if (cached) return cached;
    const r = seeded(id * 9281),
      list: number[] = [];
    for (let j = 0; j < (high ? 13 : 10); j++) {
      const u = 8 * (a + r()),
        z = 8 * (b + r());
      const bed = v.height(u, z);
      if (bed > -0.8) continue;
      const t =
        0.35 + 0.27 * Math.sin(0.49 * u) + 0.31 * Math.cos(0.35 * z) + 0.23 * Math.sin(0.11 * (u + z));
      if (r() > t + 0.2) continue;
      const tall = (r() ** 1.5 * 2.34 + 0.39) * (0.3 + Math.max(0, t));
      for (let k = 0; k < 9; k++) {
        const theta = r() * 6.283,
          cs = Math.cos(theta),
          sn = Math.sin(theta);
        const x = u + 0.3 * r() * cs,
          y = z + 0.3 * r() * sn,
          base = v.height(x, y);
        if (base > -0.39) continue;
        const length = Math.min(tall * (0.5 + 0.8 * r()), -base);
        list.push(x, base - 0.064, y, length, cs, sn, 0.026 + r() * 0.062, r());
      }
    }
    const block = new Float32Array(list);
    pool.set(id, block);
    return block;
  };
  let ix = Infinity,
    iz = Infinity,
    yaw = Infinity,
    pitch = Infinity,
    n = 0;
  return (vp, eye, frame, visible, sun) => {
    const a = Math.floor(eye[0] / 8),
      b = Math.floor(eye[2] / 8);
    // 加入约一格和十度视野的余量，转头不必在每一帧更新实例缓冲区。
    if (
      a !== ix ||
      b !== iz ||
      Math.abs(yaw - frame.lens.yaw) > 0.135 ||
      Math.abs(pitch - frame.lens.pitch) > 0.135
    ) {
      yaw = frame.lens.yaw;
      pitch = frame.lens.pitch;
      ix = a;
      iz = b;
      n = 0;
      if (pool.size > 355) pool.clear();
      for (let x = a - extent; x <= a + extent; x++)
        for (let z = b - extent; z <= b + extent; z++) {
          const u = x * 8 + 4,
            w = z * 8 + 4;
          if ((u - a * 8 - 4) ** 2 + (w - b * 8 - 4) ** 2 > (range + 11.5) ** 2) continue;
          if (!visible(u, v.height(u, w) + 1, w, 22)) continue;
          const chunk = grove(x, z);
          // 仅上传可能在视野内的草丛，块内各茎的高度差与摇摆也算在包围半径内。
          for (let i = 0; i < chunk.length; i += 8) {
            const dx = chunk[i] - eye[0],
              dz = chunk[i + 2] - eye[2];
            if (dx * dx + dz * dz > (range + 11.4) ** 2) continue;
            if (!visible(chunk[i], chunk[i + 1] + chunk[i + 3] * 0.5, chunk[i + 2], 15.5 + chunk[i + 3]))
              continue;
            for (let j = 0; j < 8; j++) data[n++] = chunk[i + j];
          }
        }
      if (n) {
        gl.bindBuffer(gl.ARRAY_BUFFER, props.id);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n));
      }
    }
    if (n) {
      swaying.use();
      swaying.matrix('vp', vp);
      swaying.vec('eye', eye);
      swaying.vec('sun', sun);
      swaying.set('range', range);
      swaying.set('time', frame.clock);
      gl.bindVertexArray(blade.array);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, blade.count, n / 8);
    }
    if (frame.submerged) {
      motes.use();
      motes.matrix('vp', vp);
      motes.vec('eye', eye);
      motes.set('time', frame.clock);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      device.draw(specks, gl.POINTS);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
  };
};
