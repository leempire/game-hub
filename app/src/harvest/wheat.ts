import type { BufferSet, Device } from '../cape/gl';
import type { LandscapeArt } from '../ridge/scene';
import { head, scene, light } from '../ridge/shaders';
import { Farmland } from './farm';
import { uploadRanges } from './uploads';

// 每块田地只需四角高程和一组实例属性。远处看连续麦浪，近处加独立的穗和茎。
const vertex =
  head +
  scene +
  `
layout(location=0)in vec4 tile;     // x,z, crop, regrow
layout(location=1)in vec4 heights;
layout(location=2)in vec2 season;   // mature, rare
uniform float cell, tick, dense, blades, range;
out vec2 uv;
out vec3 p,normal;
out vec4 harvest;
layout(location=3)in float corner;
float rand(vec2 a){vec3 q=fract(a.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){
  vec2 local=vec2(mod(corner,2.),mod(floor(corner*.5),2.));
  vec2 center=tile.xy;
  float d=distance(eye.xz,center);
  float grown=clamp(1.-(season.x-tick)/tile.w,0.,1.);
  float h=smoothstep(.13,1.,grown);
  float rare=season.y*step(.9999,grown);
  float seed=rand(center);
  vec2 coord=local;
  float top=0.;
  float lod=smoothstep(range*.54,range-.75,d);
  uv=vec2(0.);
  if(blades>.5){
    float n=floor(corner*.25);
    float layers=mix(4.,6.,dense);
    float k=mod(n,layers);
    float planeID=floor(n/layers);
    float r=rand(center+n*2.7);
    float org=(k+.5)/layers+(r-.5)*.132;
    float jitter=(r-.5)*.127;
    vec2 q=vec2(local.x*1.075-.0375+jitter,org+(local.x-.5)*(r-.5)*.435);
    coord=planeID<1.?q:q.yx;
    // 稍微错开左右两片穗的起点，避免形成肉眼可见的格栅。
    if(planeID>.5)coord.y+=.06*(r-.5);
    float which=step(.5,r);
    coord+=vec2(.055,-.067)*(seed-.5)+local.y*(r-.5)*vec2(.128,.106);
    uv=vec2((.016+.968*local.x+which)*.5,.985-local.y*.96);
    float m=mix(.094+.072*r,.99+.234*r+.123*seed+.166*rare,h);
    top=mix(-.071,m,local.y)*(1.-.085*lod);
  }else{
    top=.101+(.486+lod*.452)*h;
  }
  vec2 xz=center+(coord-.5)*cell;
  float y=mix(mix(heights.x,heights.y,coord.x),mix(heights.z,heights.w,coord.x),coord.y);
  normal=normalize(vec3(heights.x-heights.y+heights.z-heights.w,cell*2.,heights.x-heights.z+heights.y-heights.w));
  float wave=.61*sin(dot(xz,vec2(.43,.34))-time*2.17)+.31*sin(dot(xz,vec2(.92,-.77))-time*3.)+.13*sin(xz.x*2.7-time*3.82);
  p=vec3(xz.x,y+top+wave*.055*h,xz.y);
  if(blades>.5)p.xz+=vec2(.17,.1)*top*top*(wave+.38);
  harvest=vec4(tile.z,h,rare,wave);
  gl_Position=vp*vec4(p,1.);
}`;

const fragment =
  head +
  scene +
  light +
  `
in vec3 p,normal;
in vec2 uv;
in vec4 harvest;
uniform highp sampler2D grain;
uniform float blades;
out vec4 frag;
void main(){
  vec4 bunch=texture(grain,uv,-.75);
  if(blades>.5&&bunch.a<.58)discard;
  float value=harvest.x;
  float growth=harvest.y;
  vec3 tint=value<.5?vec3(.954,.729,.339):value<1.5?vec3(.914,.461,.159):value<2.5?vec3(.74,.485,.805):vec3(.975,.968,.857);
  vec4 variation=texture(noiseTex,p.xz*.096);
  float tracks=sin(10.82*p.x+.52*sin(p.z*.78))*(1.-smoothstep(9.,27.,length(eye-p)));
  float shine=harvest.z;
  tint=mix(tint,vec3(1.,.96,.375),shine*.83);
  tint=mix(vec3(.775,.526,.23),mix(vec3(.514,.574,.199),tint,smoothstep(.41,1.,growth)),smoothstep(.08,.36,growth));
  vec3 raw=vec3(.58,.398,.182)*(.46+.55*variation.g+.5*variation.a+.062*tracks);
  vec3 base;
  if(blades>.5){
    base=tint*(-.035+1.039*bunch.r+.53*(bunch.g-.49))*(1.035-uv.y*.625);
  }else{
    base=mix(raw,tint*(.55+.513*variation.b+.253*(variation.r-.5)+.028*tracks),growth);
  }
  float sheen=.878+harvest.w*.107+.144*(variation.r-.27);
  float shadow=visibility(p,normal);
  vec3 col=illuminate(base*sheen,normal,p,1.,shadow,.075);
  float glow=shine*(.68+.32*sin(time*4.+p.x*1.32));
  frag=vec4(col+glow*vec3(.16,.076,.02),1.);
}`;

const stride = 10;
function instances(device: Device, data: Float32Array) {
  const gl = device.gl;
  const shape = device.buffer(data, [4, 4, 2], true);
  gl.bindVertexArray(shape.array);
  for (let i = 0; i < 3; i++) gl.vertexAttribDivisor(i, 1);
  gl.bindVertexArray(null);
  return shape;
}

export const wheat: NonNullable<LandscapeArt['field']> = (device, land, high, units) => {
  const v = land as Farmland,
    gl = device.gl;
  const { cell, size, fields, crops, rules } = v.data;
  const range = high ? 49 : 32;
  const program = device.program(vertex, fragment);
  program.samplers(units);
  program.set('cell', cell);
  program.set('range', range);
  program.set('dense', high ? 1 : 0);
  program.set('pixel', 1 / (high ? 1280 : 640));
  const all = new Float32Array(size * stride);
  const bottom = (x: number, z: number) => v.height(x, z);
  for (const field of fields) {
    const count = field.cols * field.rows;
    for (let i = 0; i < count; i++) {
      const x = field.x + (i % field.cols) * cell,
        z = field.z + Math.floor(i / field.cols) * cell;
      const at = (field.start + i) * stride;
      all[at] = x + cell * 0.5;
      all[at + 1] = z + cell * 0.5;
      all[at + 2] = field.crop;
      all[at + 3] = crops[field.crop].seconds * rules.rate;
      all[at + 4] = bottom(x, z);
      all[at + 5] = bottom(x + cell, z);
      all[at + 6] = bottom(x, z + cell);
      all[at + 7] = bottom(x + cell, z + cell);
    }
  }
  const close = new Float32Array(stride * Math.ceil((2 * (range + 12)) / cell + 4) ** 2);
  const near = instances(device, close);
  // 部分 ES 3 驱动用 gl_VertexID 推角点时会把面片压成一点，且 getError 仍返回 0。
  // 用一个字节编码顶点的角和层号。在实例图元和索引图元中都明确提供逐顶点属性。
  const blades = high ? 72 : 48;
  const triangle = [0, 1, 2, 1, 3, 2];
  const corners = new Uint8Array((blades / 6) * 4);
  for (let i = 0; i < corners.length; i++) corners[i] = i;
  device.byteAttribute(near, 3, corners);
  const layers = new Uint16Array(blades);
  for (let i = 0; i < blades; i++) layers[i] = Math.floor(i / 6) * 4 + triangle[i % 6];
  device.indices(near, layers);
  // 大片远景合并为索引三角形。成熟帧和稀有标记放在独立缓冲，收获时不重传几何。
  const surface = new Float32Array(size * 32);
  const indices = new Uint32Array(size * 6);
  const vertices = new Uint8Array(size * 4);
  const state = new Float32Array(size * 8);
  for (let i = 0; i < size; i++) {
    const a = i * 32,
      b = i * stride,
      k = i * 4;
    for (let j = 0; j < 8; j++)
      surface[a + j] = surface[a + 8 + j] = surface[a + 16 + j] = surface[a + 24 + j] = all[b + j];
    vertices[k + 1] = 1;
    vertices[k + 2] = 2;
    vertices[k + 3] = 3;
    indices[i * 6] = k;
    indices[i * 6 + 1] = indices[i * 6 + 3] = k + 1;
    indices[i * 6 + 2] = indices[i * 6 + 5] = k + 2;
    indices[i * 6 + 4] = k + 3;
  }
  const base = device.buffer(surface, [4, 4]);
  device.indices(base, indices);
  device.byteAttribute(base, 3, vertices);
  const changes = device.buffer(state, [2], true);
  gl.bindVertexArray(base.array);
  gl.bindBuffer(gl.ARRAY_BUFFER, changes.id);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 8, 0);
  gl.bindVertexArray(null);
  const patches = fields.map((f) => {
    const x = f.x + f.cols * cell * 0.5,
      z = f.z + f.rows * cell * 0.5;
    return {
      x,
      z,
      y: v.height(x, z),
      r: Math.hypot(f.cols, f.rows) * 0.5 * cell + 13,
      from: f.start * 24,
      n: f.rows * f.cols * 6,
    };
  });
  // 每行分成至多 6 格一组，记录四角极值。留出随机偏移、风摆和交叉叶片的余量。
  const strips: { i: number; n: number; x: number; y: number; z: number; dx: number; dy: number }[] = [];
  const visibleStrips: number[] = [];
  const rebuild = (x: number, z: number, r: number) => {
    strips.length = 0;
    for (const f of fields) {
      const left = Math.max(0, Math.floor((x - r - f.x) / cell)),
        right = Math.min(f.cols, Math.ceil((x + r - f.x) / cell));
      if (right <= left) continue;
      const end = Math.min(f.rows, Math.ceil((z + r - f.z) / cell));
      for (let j = Math.max(0, Math.floor((z - r - f.z) / cell)); j < end; j++) {
        for (let col = left; col < right; col += 6) {
          const i = f.start + f.cols * j + col,
            n = Math.min(6, right - col);
          let lo = Infinity,
            hi = -Infinity;
          for (let t = i * stride; t < (i + n) * stride; t += stride) {
            for (let h = t + 4; h < t + 8; h++) {
              lo = Math.min(lo, all[h]);
              hi = Math.max(hi, all[h]);
            }
          }
          strips.push({
            i,
            n,
            x: f.x + (col + n * 0.5) * cell,
            y: (lo + hi) * 0.5 + 0.65,
            z: f.z + (j + 0.5) * cell,
            dx: (n * 0.5 + 1) * cell,
            dy: hi - lo + 1.7,
          });
        }
      }
    }
  };
  let touched = -1,
    lastX = 1e6,
    lastZ = 1e6,
    count = 0;
  const fill = (shape: BufferSet, data: Float32Array) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, shape.id);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
  };
  return (vp, eye, frame, visible, sun, lightVP, area) => {
    const x = eye[0],
      z = eye[2],
      changed = touched !== v.changes;
    const r = range + 5;
    const moved = (x - lastX) ** 2 + (z - lastZ) ** 2 > 16;
    let refresh = moved;
    if (changed) {
      const full = touched < 0 || v.redrawAll;
      if (full) refresh = true;
      const update = (i: number) => {
        const a = i * 8;
        state[a] = state[a + 2] = state[a + 4] = state[a + 6] = all[i * stride + 8] = v.readyAt[i];
        state[a + 1] = state[a + 3] = state[a + 5] = state[a + 7] = all[i * stride + 9] = v.rare[i];
        // 其他农机割掉视野之外的作物时，近景实例不必随之拷贝。
        if (
          !refresh &&
          Math.abs(all[i * stride] - lastX) <= r + cell &&
          Math.abs(all[i * stride + 1] - lastZ) <= r + cell
        )
          refresh = true;
      };
      if (full) for (let i = 0; i < size; i++) update(i);
      else v.changedTiles.forEach(update);
      gl.bindBuffer(gl.ARRAY_BUFFER, changes.id);
      if (full) gl.bufferSubData(gl.ARRAY_BUFFER, 0, state);
      else
        for (const [start, end] of uploadRanges(v.changedTiles, size)) {
          gl.bufferSubData(gl.ARRAY_BUFFER, start * 32, state.subarray(start * 8, end * 8));
        }
      v.redrawAll = false;
      v.changedTiles.clear();
      touched = v.changes;
    }
    if (moved) {
      lastX = x;
      lastZ = z;
      rebuild(x, z, r);
    }
    // 每一帧只检查组包围盒，连转向和倒车也使用当前镜头。可见组未变就沿用上次的实例。
    let groups = 0;
    for (let i = 0; i < strips.length; i++) {
      const a = strips[i];
      if (!visible(a.x, a.y, a.z, a.dx + a.dy + cell * 1.5, a.dx, a.dy, cell * 1.5)) continue;
      if (visibleStrips[groups] !== i) refresh = true;
      visibleStrips[groups++] = i;
    }
    if (refresh || groups !== visibleStrips.length) {
      visibleStrips.length = groups;
      count = 0;
      for (const idx of visibleStrips) {
        const { i, n } = strips[idx];
        close.set(all.subarray(i * stride, (i + n) * stride), count * stride);
        count += n;
      }
      if (count) fill(near, close.subarray(0, count * stride));
    }
    program.use();
    program.matrix('lightVP', lightVP);
    program.set('shadowArea', area);
    program.matrix('vp', vp);
    program.vec('eye', eye);
    program.vec('sun', sun);
    program.set('time', frame.clock);
    program.set('tick', frame.trip.tick);
    program.set('blades', 0);
    gl.bindVertexArray(base.array);
    for (const p of patches)
      if (visible(p.x, p.y, p.z, p.r)) gl.drawElements(gl.TRIANGLES, p.n, gl.UNSIGNED_INT, p.from);
    if (count) {
      program.set('blades', 1);
      gl.bindVertexArray(near.array);
      gl.drawElementsInstanced(gl.TRIANGLES, blades, gl.UNSIGNED_SHORT, 0, count);
    }
  };
};
