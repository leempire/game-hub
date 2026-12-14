// 近处草叶和碎石以固定世界坐标生长。步道中央只留细碎砾石，坡面避免悬空的草。
import { clearGround } from './banks';
import { seeded, type V3 } from '../cape/space';
import type { Visible } from './clip';
import type { Device } from '../cape/gl';
import type { Valley } from './world';
import { head, scene, light } from './shaders';
import { replaceBuffer } from './terrain';

function patch(v: Valley, x: number, z: number, high: boolean) {
  const r = seeded(Math.imul(x, 1749381) ^ Math.imul(z, 257713) ^ 787113);
  const list: number[] = [];
  const area = v.data.area;
  const dry = area === 'yamdrok';
  const desert = area === 'dunhuang';
  const rocky = dry || area === 'wuling';
  const bunch = 0.43 + 0.31 * Math.sin(x * 0.972 - z * 0.773) + 0.269 * r();
  const limit = high ? 260 : 144;
  for (let i = 0; i < limit; i++) {
    const a = x + r() * 4,
      b = z + r() * 4;
    if (clearGround(v, a, b)) continue;
    const h = v.height(a, b);
    if (h < -0.22 || (desert && h > 3.56)) continue;
    const path = v.trail(a, b);
    const edge = Math.max(Math.abs(v.height(a + 0.49, b) - h), Math.abs(v.height(a, b + 0.49) - h));
    if (edge > 0.43) continue;
    const roll = r(),
      g = r(),
      t = r();
    const bank = h < 1.16;
    if (roll < (bank ? 0.318 : 0.054) + (rocky ? 0.148 : 0.024) + path * 0.112) {
      const chip = (0.019 + g * g * g * (bank ? 0.223 : rocky ? 0.216 : 0.124)) * (1 - path * 0.735);
      if (chip > 0.018) list.push(a, h, b, -chip);
      continue;
    }
    if (path > 0.14 + t * 0.87 || h < 0.42 || edge > 0.337 || h > (area === 'songhu' ? 110 : 290))
      continue;
    const stand = bunch + 0.19 * Math.cos(a * 3.1 + b * 2.9) + 0.19 * Math.sin(b * 1.19 - a * 2.41);
    if (g > stand * (dry ? 0.591 : 1.23)) continue;
    const blade =
      (0.093 + r() * 0.268) * (0.852 + 0.467 * stand) * (1 - path * 0.6) * (rocky ? 0.826 : 1);
    list.push(a, h - 0.027, b, blade);
  }
  const data = new Float32Array(list);
  let top = -1e6,
    bottom = 1e6;
  for (let i = 1; i < data.length; i += 4) {
    bottom = Math.min(bottom, data[i]);
    top = Math.max(top, data[i]);
  }
  return { x: x + 2, y: (top + bottom) * 0.5, z: z + 2, ry: (top - bottom) * 0.5 + 0.8, data };
}

export function groundcover(device: Device, v: Valley, high: boolean) {
  const gl = device.gl;
  const input = device.buffer(new Float32Array(0), [4], true);
  gl.bindVertexArray(input.array);
  gl.vertexAttribDivisor(0, 1);
  gl.bindVertexArray(null);
  type Patch = ReturnType<typeof patch>;
  let cache = new Map<number, Patch>();
  let shown: Patch[] = [];
  let x = NaN,
    z = NaN;
  let data = new Float32Array(0);
  const range = high ? 13 : 9;
  const cells = Math.ceil((range + 4) / 4);
  function update(eye: V3) {
    const a = Math.round(eye[0] / 4) * 4,
      b = Math.round(eye[2] / 4) * 4;
    if (a === x && b === z) return;
    x = a;
    z = b;
    const next = new Map<number, Patch>();
    for (let j = -cells; j <= cells; j++)
      for (let i = -cells; i <= cells; i++) {
        const u = x + i * 4,
          w = z + j * 4;
        if ((u + 2 - x) ** 2 + (w + 2 - z) ** 2 > (range + 5.66) ** 2) continue;
        const k = 4096 * u + w;
        const values = cache.get(k) ?? patch(v, u, w, high);
        next.set(k, values);
      }
    cache = next;
  }
  function select(eye: V3, visible: Visible) {
    const next: Patch[] = [];
    let count = 0,
      changed = false;
    for (const a of cache.values()) {
      if (!a.data.length) continue;
      const dx = a.x - eye[0],
        dz = a.z - eye[2];
      if (dx * dx + dz * dz > (range + 2.84) ** 2 || Math.abs(eye[1] - a.y) > a.ry + range) continue;
      if (!visible(a.x, a.y, a.z, a.ry + 3.76, 2.64, a.ry, 2.64)) continue;
      if (a !== shown[next.length]) changed = true;
      count += a.data.length;
      next.push(a);
    }
    if (!changed && shown.length === next.length) return;
    shown = next;
    if (!count) {
      input.count = 0;
      return;
    }
    if (data.length < count) data = new Float32Array(Math.ceil(count * 1.25));
    let start = 0;
    for (const a of shown) {
      data.set(a.data, start);
      start += a.data.length;
    }
    replaceBuffer(device, input, data.subarray(0, count), 4);
  }
  return {
    range,
    draw(eye: V3, visible: Visible) {
      update(eye);
      select(eye, visible);
      if (!input.count) return;
      gl.bindVertexArray(input.array);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 54, input.count);
    },
  };
}

export const groundV =
  head +
  `
layout(location=0)in vec4 root;
uniform vec3 eye;
uniform mat4 vp;
uniform float time,range;
out vec3 p;
out vec3 info;
void main(){
  float dist=distance(root.xyz,eye);
  float fade=1.-smoothstep(range*.624,range,dist);
  if(fade<.01){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  float s=fract(dot(root.xz,vec2(31.412,19.763)));
  float h=abs(root.w)*fade;
  float k=float(gl_VertexID/3);
  int m=gl_VertexID%3;
  if(root.w<0.){
    // 不规则六边碎岩。底面嵌入地表，顶面偏离中心，避免同样的几何轮廓。
    int triangle=(gl_VertexID/3)%3;
    int point=triangle==0?m:triangle==1?(m==0?1:m+1):m+2;
    float corner=floor(k/3.)+float(point%2);
    float angle=(corner+6.*s)*1.04719755;
    float noise=sin(angle*3.+s*12.)*.12+.93;
    float radius=point<2?1.18:point<4?.657:.0;
    vec2 offset=radius*noise*vec2(cos(angle),sin(angle)*(.68+.376*s));
    float lift=point<2?-.599:point<4?.433+offset.x*(.19-.66*s):.651;
    if(point>=2)offset.x+=s*.447-.224;
    p=root.xyz+h*vec3(offset.x,lift,offset.y);
    info=vec3(-1.,s,lift);
  }else{
    float a=k*2.39996+6.283*s;
    vec2 outward=vec2(cos(a),sin(a));
    float f=fract(s+.713*k);
    float t=m==2?1.:0.;
    float side=(float(m)*2.-1.)*(1.-t);
    float bend=.156*sin(time*1.923+root.x*.87+root.z*.571)+.081*sin(time*3.1+root.z*1.31);
    vec2 offset=outward*(.18+.392*f+t*(.071+.313*f))+
       side*vec2(-outward.y,outward.x)*(.026+.045*f);
    offset.x+=t*(.121+bend)*(.398+.7*f);
    p=root.xyz+h*vec3(offset.x,t*(1.111-.46*f)-.071,offset.y);
    info=vec3(t,s,f);
  }
  gl_Position=vp*vec4(p,1.);
}
`;

export const groundF =
  head +
  scene +
  light +
  `
in vec3 p;
in vec3 info;
out vec4 frag;
uniform sampler2D crag;
void main(){
  vec3 n=normalize(cross(dFdx(p),dFdy(p)));
  vec3 color;
  float ao,back;
  if(info.x<0.){
    vec3 surface=texture(crag,p.xz*2.31+p.y*.92,-.73).rgb;
    color=surface*vec3(1.21,1.29,1.352)*(.86+.61*info.y);
    ao=.52+.443*smoothstep(-.02,.56,info.z);
    back=0.;
  }else{
    n=normalize(vec3(n.x*.432,.819,n.z*.432));
#if defined(TIBET)||defined(OASIS)
    vec3 stalk=mix(vec3(.416,.335,.14),vec3(.829,.641,.274),info.y);
#elif defined(ALTAI)
    vec3 stalk=mix(vec3(.326,.322,.112),vec3(.799,.55,.231),info.y);
#else
    vec3 stalk=mix(vec3(.138,.233,.106),vec3(.457,.519,.186),info.y);
#endif
    color=stalk*(.617+.335*info.x+.149*info.z);
    ao=.43+.55*info.x;
    back=.155;
  }
  vec4 terrain=texture(map,mapUV(p.xz));
  float shade=visibility(p,n)*terrain.a;
  frag=vec4(illuminate(color,n,p,ao*terrain.g,shade,back),1.);
}
`;
