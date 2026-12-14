// 每株远树只传根部、尺寸、色差、冠型与所在山坡的位移。每片林地一批，
// 用同一份实例数据画主视角与水面倒影，落在视野后面的山坡不提交。
import type { Device } from '../cape/gl';
import { seeded, type V3 } from '../cape/space';
import { clamp, type Valley } from './world';
import { ridgeShift, type strata } from './strata';
import type { Visible } from './clip';
import { head, scene } from './shaders';
import { isBamboo } from './branches';
import { foliageIndices } from './forest';

interface Patch {
  row: number;
  col: number;
  low: number;
  high: number;
  data: number[];
}
const size = 192;
const stride = 8;
export function woodland(v: Valley, shape: ReturnType<typeof strata>) {
  if (!v.data.vista || v.data.area === 'yamdrok') return;
  const area = v.data.area;
  const oasis = area === 'dunhuang',
    karst = area === 'guilin',
    needles = area === 'wuling';
  const broad = oasis || karst;
  const r = seeded(746257);
  const patches = new Map<number, Patch>();
  function plant(x: number, y: number, z: number, h: number, radius: number, type: number) {
    const row = Math.floor(z / size),
      col = Math.floor(x / size);
    const key = row * 64 + col;
    let a = patches.get(key);
    if (!a) {
      a = { row, col, low: y, high: y + h, data: [] };
      patches.set(key, a);
    }
    a.low = Math.min(a.low, y);
    a.high = Math.max(a.high, y + h);
    a.data.push(x, y, z, h, radius, 0.736 + r() * 0.432, type, shape?.anchor(x, z) ?? 0);
  }
  // 已有实体和近处三维主干一一配对，补植的小树只在中远处可见。
  for (const [kind, x, z, h] of v.data.objects) {
    if (kind) continue;
    const side = broad ? Number(!isBamboo(area, x)) : Number(r() > 0.52);
    plant(x, v.height(x, z), z, h, h * ((broad ? 0.251 : 0.174) + r() * 0.08), side);
  }
  const spread = area === 'kanas' ? 4.68 : karst ? 4.9 : needles ? 4.16 : oasis ? 3.32 : 4.68;
  const extent = oasis ? 192 : 552;
  for (let u = -extent; u < extent; u += spread)
    for (let w = -extent; w < extent; w += spread) {
      const x = u + r() * spread,
        z = w + r() * spread;
      const y = v.height(x, z);
      if (area === 'songhu' && Math.abs(x) < 95 + (182 - z) * 0.24 && z > 72) continue;
      if (y < 0.63 || (oasis && y > 4.76) || v.trail(x, z) > 0.32) continue;
      const patch =
        0.5 +
        0.21 * Math.sin(x * 0.087 + z * 0.029) +
        0.14 * Math.cos(0.043 * z - 0.014 * x) +
        0.11 * Math.sin(x * 0.177 - z * 0.11);
      const grade =
        Math.max(
          Math.abs(v.height(x + 2.1, z) - v.height(x - 2.1, z)),
          Math.abs(v.height(x, z + 2.1) - v.height(x, z - 2.1)),
        ) / 4.2;
      let canopy = false;
      let h;
      if (oasis) {
        const bank = Math.abs(z + 61 - 115 * (x / 151) ** 2);
        const distance = Math.abs(bank - 27 * Math.sqrt(Math.max(0, 1 - (x / 151) ** 2)));
        const cover = clamp(1 - distance / 46, 0, 1);
        if (r() > Math.max(0, patch - 0.511 + 1.35 * cover) || v.blocked(x, y + 0.12, z, 0.83)) continue;
        if (Math.abs(x) > 158 + 12 * patch || (z > 50 && Math.abs(x) < 59)) continue;
        h = (1.53 + r() * 5.4) * (0.539 + 0.763 * cover);
        canopy = r() > 0.3;
      } else if (karst) {
        // 岸边竹木成林，山坡上沿石缝生长小灌木。
        if (grade > 3.49 || r() > patch + 0.293 - grade * 0.126) continue;
        h = grade > 0.82 ? 2.63 + r() * 6.41 : 4.47 + r() * 8.47;
        canopy = grade > 0.52 || r() > 0.27;
      } else if (needles) {
        if (grade > 2.54 || r() > patch + 0.238) continue;
        h = 4.33 + r() * 6.06;
        canopy = y > 72 || r() > 0.524;
      } else {
        const altai = area === 'kanas';
        const limit = altai ? 142 + patch * 68 : 67 + patch * 46;
        const density = clamp((limit - y) / 37, 0, 1);
        if (grade > 1.39 || r() > density * (patch + 0.217)) continue;
        h = (altai ? 8.33 : 7.84) + r() * (altai ? 8.7 : 7.61);
        canopy = r() < (altai ? 0.174 : 0.065);
        if (canopy) h *= 0.77;
      }
      if (canopy) plant(x, y, z, h, h * (0.422 + r() * 0.27), needles && y > 67 ? 5 : 4);
      else
        plant(x, y, z, h, h * ((broad ? 0.253 : 0.173) + r() * 0.094), broad ? 3 : r() > 0.41 ? 2 : 3);
    }
  if (karst || oasis) {
    // 河滩的灌木随岸线疏密相间。只填有水源的低海拔区域，留出便道与竹排。
    const d = karst ? 525 : 178;
    const interval = karst ? 2.73 : 2.21;
    for (let i = -d; i < d; i += interval)
      for (let j = -d; j < d; j += interval) {
        const x = i + r() * interval,
          z = j + r() * interval;
        const y = v.height(x, z);
        if (y < 0.188 || y > (karst ? 6.7 : 2.64) || v.trail(x, z) > 0.26) continue;
        const t = 0.594 + 0.29 * Math.sin(x * 0.208 + z * 0.14) + 0.24 * Math.cos(0.167 * z - 0.266 * x);
        if (r() > t * (karst ? 0.717 : 0.44)) continue;
        const h = (0.934 + r() * 1.84) * clamp(0.461 + 0.198 * y, 0.428, 1);
        plant(x, y, z, h, h * (0.61 + 0.377 * r()), 6);
      }
  }
  return patches;
}

export type Patches = ReturnType<typeof woodland>;

export function paintFloor(patches: Patches, mask: Uint8Array, v: Valley, sun: V3) {
  if (!patches) return;
  // 林下和树梢在斜射光下错开。保留原地形的日照给树冠和角色使用。
  const s = v.side,
    step = v.step,
    mid = v.half;
  const raster = (x: number, z: number, w: number, depth: number) => {
    const a = x / step + mid,
      b = z / step + mid,
      r = Math.max(0.912, w / step);
    const lo = Math.max(0, Math.ceil(a - r)),
      hi = Math.min(s - 1, a + r);
    for (let j = Math.max(0, Math.ceil(b - r)); j <= Math.min(s - 1, b + r); j++) {
      const d = (j - b) ** 2;
      for (let i = lo; i <= hi; i++) {
        const dd = ((i - a) ** 2 + d) / (r * r);
        if (dd > 1) continue;
        const k = (j * s + i) * 4 + 1;
        mask[k] = Math.max(76, mask[k] * (1 - depth * (1 - dd)));
      }
    }
  };
  const dx = -sun[0] / sun[1],
    dz = -sun[2] / sun[1];
  for (const { data } of patches.values()) {
    for (let i = 0; i < data.length; i += stride) {
      const x = data[i],
        z = data[i + 2],
        h = data[i + 3],
        radius = data[i + 4];
      const extra = data[i + 6] >= 2;
      if (extra) raster(x, z, radius * 0.952, 0.278);
      if (h < 5.9 && extra) continue;
      const offset = h * 0.47;
      const reach = clamp(
        offset + data[i + 1] - v.height(x + offset * dx, z + offset * dz),
        0,
        h * 0.97,
      );
      if (reach > 0) {
        raster(x + dx * reach, z + dz * reach, radius * 1.17, extra ? 0.278 : 0.475);
        if (!extra) raster(x + 0.55 * dx * reach, z + 0.55 * dz * reach, radius, 0.334);
      }
    }
  }
}

export const woodlandV =
  head +
  scene +
  ridgeShift +
  `
layout(location=0)in vec4 tree;
layout(location=1)in vec4 crown;
uniform vec3 visitor;
uniform float range;
out vec2 uv;
out vec3 factor,air;
flat out vec3 info;
void main(){
  vec3 root=tree.xyz;
  float type=crown.z;
  bool filler=type>=2.;
  float dist=distance(root,visitor);
  float d=distance(root.xz,visitor.xz);
  bool shrub=type>=6.;
  float density=shrub?smoothstep(8.,21.,dist):filler?smoothstep(26.,61.,dist):smoothstep(range-10.,range-1.,d);
#ifndef GROVE
  if(mirror>.5&&!filler)density=1.;
#endif
  if(density<.008){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  vec2 corner=vec2(float(gl_VertexID%2),float(gl_VertexID/2%2));
  float h=tree.w;
  float scale=filler?.38+.62*density:1.;
  float x=(corner.x*2.-1.)*crown.x*scale;
  float y=corner.y*h*scale;
  float u=(crown.y>1.?1.-corner.x:corner.x);
  uv=vec2(mod(type,2.)*.5+.005+.49*u,.998-.996*corner.y);
  vec2 axis=normalize(vec2(visitor.z-root.z,root.x-visitor.x)+.0001);
  vec2 lateral=axis*x;
  float offset=shrub?.326*scale:(filler?.241:.127)*smoothstep(17.,103.,dist)+.037;
  lateral.x+=sin(time*1.36+root.x*.573+root.z*.331)*y*.0042;
  vec3 p=root+sculpture(root,crown.w)+vec3(lateral.x,y-h*offset,lateral.y);
  gl_Position=vp*vec4(p,1.);

  // 每棵树的天光、配色和空气透视只在顶点阶段求值，远冠不必逐像素查近景阴影。
  float yellow=0.;
#ifdef ALTAI
  yellow=smoothstep(.396,.701,noise(root.xz*.0045)+.421*(crown.y-.91));
#endif
  info=vec3(type,density,yellow);
  vec4 mask=textureLod(map,mapUV(root.xz),0.);
  vec4 haze=hazeLayer(p,normalize(p-eye),length(p-eye));
  float top=corner.y;
  float side=(corner.x*2.-1.)*dot(sun.xz,axis);
  float direct=sat(.23+.373*side+.37*sun.y+.277*top)*(.125+.875*mask.a);
  vec3 lit=vec3(.434,.589,.681)*(.65+.35*mask.g)+vec3(.79,.658,.493)*direct;
  lit*=mix(vec3(.306,.379,.492),vec3(.904,1.067,.978),top);
#ifdef KARST
  lit*=vec3(.789,.932,.782);
#endif
  if(shrub)lit*=vec3(1.216,1.041,.891);
  factor=lit*haze.a*crown.y;
  air=haze.rgb;
}
`;

export const woodlandF =
  head +
  `
uniform sampler2D underwood,trees;
in vec2 uv;
in vec3 factor,air;
flat in vec3 info;
out vec4 frag;
void main(){
  vec4 tex;
  if(info.x>=4.){
    tex=texture(underwood,uv,-.838);
    float edge=min(.5-abs(fract(uv.x*2.)-.5),min(uv.y,1.-uv.y));
    if(tex.a*info.y*smoothstep(.0,.038,edge)<.46)discard;
  }else{
    tex=texture(trees,uv,-.93);
#ifdef GROVE
    // 旧树图集的两半在枝尖重叠，按叶簇的轮廓收边，避免一刀竖线或夹带邻树。
    float u=fract(uv.x*2.);
    float rim=min(u,1.-u);
    float coverage=1.;
    if(rim<.174){
      float t=uv.y*129.;
      float profile=.026*sin(t)+.019*cos(t*2.67)+.015*sin(t*5.83);
      coverage=smoothstep(.016,.116,rim+profile+(tex.g-.367)*.132);
    }
    float cutoff=mod(info.x,2.)<.5?.502:.59;
    if(tex.a*info.y*coverage<cutoff)discard;
#else
    if(tex.a*info.y<.316)discard;
#endif
  }
  vec3 leaf=tex.rgb;
#ifdef ALTAI
  leaf=mix(leaf,vec3(1.069,.58,.108)*(.136+tex.g*1.262),info.z);
#endif
  frag=vec4(leaf*factor+air,1.);
}
`;

export function canopies(device: Device, patches: Patches) {
  if (!patches) return;
  const tiles = Array.from(patches.values(), ({ row, col, low, high, data }) => {
    const rows = new Float32Array(data.length * 4);
    for (let i = 0; i < data.length; i += stride)
      for (let j = 0; j < 4; j++)
        for (let k = 0; k < stride; k++) rows[i * 4 + j * stride + k] = data[i + k];
    const instances = device.buffer(rows, [4, 4]);
    device.indices(instances, foliageIndices(data.length / stride));
    const radius = size / 2 + 28;
    const dy = (high - low) * 0.5 + 25;
    return {
      x: (col + 0.5) * size,
      z: (row + 0.5) * size,
      y: (high + low) * 0.5,
      radius,
      dy,
      instances,
    };
  });
  return (visible: Visible) => {
    for (const { x, y, z, radius, dy, instances } of tiles) {
      if (!visible(x, y, z, Math.hypot(radius, radius, dy), radius, dy, radius)) continue;
      device.draw(instances);
    }
  };
}
