import type { LandscapeArt } from '../ridge/scene';
import { head } from '../ridge/shaders';
import { seeded } from '../cape/space';
import type { WildFrame } from './art';

// 相机在世界空间的周期体积里移动。每粒只占用一个固定的四边形，方向沿风或水流。
const vertex =
  head +
  `
layout(location=0) in vec4 mote;
layout(location=1) in vec2 corner;
uniform mat4 vp;
uniform vec3 eye,across;
uniform vec2 course;
uniform float kind,time,submerged,dim;
out vec4 rgba;
out vec2 uv;
void main(){
  bool water=submerged>.5;
  bool rain=kind>.5&&kind<1.5&&!water;
  bool snow=kind>1.5;
  float wave=mote.w*64.+time*(snow?1.62:3.1);
  float spread=water?14.:28.;
  float height=rain?22.:18.;
  vec3 size=vec3(spread,height,spread);
  float speed=rain?3.7:snow?.9:4.8;
  if(water)speed*=.56;
  vec2 drift=course*(speed*time)+vec2(cos(wave),sin(wave))*(rain?.045:.32);
  float fall=water?-.55:rain?14.:snow?1.53:.79;
  vec3 shift=vec3(drift.x,-fall*time,drift.y);
  vec3 delta=mod((mote.xyz+.5)*size+shift-eye,size)-size*.5;
  float range=length(delta);
  float alpha=(1.-smoothstep(.31,.5,range/spread))*smoothstep(.72,2.2,range);
  vec3 at=eye+delta;
  if(water)alpha*=smoothstep(.0,.45,-at.y);
  float radius=(.011+.023*mote.w)*(water?.7:snow?1.:1.28);
  vec3 up=vec3(.0,1.,.0);
  vec3 offset;
  if(rain){
    offset=across*corner.x*.009+vec3(-course.x*.26,1.,-course.y*.26)*corner.y*(.099+.126*mote.w);
  }else{
    vec2 shape=corner*radius;
    if(!snow&&!water)shape.x*=1.8;
    vec2 rotation=vec2(cos(wave),sin(wave));
    offset=across*dot(shape,rotation)+up*dot(shape,vec2(-rotation.y,rotation.x));
  }
  vec3 hue=water?vec3(.67,.96,1.):rain?vec3(.73,.86,.99):snow?vec3(.98,.992,1.):mix(vec3(.815,.53,.178),vec3(.963,.812,.439),mote.w);
  uv=corner;
  rgba=vec4(hue*dim,alpha*(rain?.48:.86));
  gl_Position=vp*vec4(at+offset,1.);
}`;
const fragment =
  head +
  `
in vec4 rgba;
in vec2 uv;
out vec4 frag;
void main(){frag=vec4(rgba.rgb,rgba.a*(1.-smoothstep(.34,1.,dot(uv,uv))));}
`;

export const atmosphere: NonNullable<LandscapeArt['atmosphere']> = (device, high) => {
  let draw: ReturnType<typeof createWeather> | undefined;
  return (vp, eye, across, raw) => {
    const frame = raw as WildFrame;
    const f = frame.wolf.weather?.run;
    if (!f || frame.title) return;
    draw ??= createWeather(device, high);
    draw(vp, eye, across, raw);
  };
};
const createWeather: NonNullable<LandscapeArt['atmosphere']> = (device, high) => {
  const gl = device.gl;
  const amount = high ? 1360 : 674;
  const random = seeded(91622);
  const data = new Float32Array(amount * 36);
  let n = 0;
  for (let i = 0; i < amount; i++) {
    const x = random(),
      y = random(),
      z = random(),
      r = random();
    for (const k of [0, 1, 2, 2, 1, 3]) {
      data[n++] = x;
      data[n++] = y;
      data[n++] = z;
      data[n++] = r;
      data[n++] = k % 2 ? 1 : -1;
      data[n++] = k >= 2 ? 1 : -1;
    }
  }
  const batch = device.buffer(data, [4, 2]),
    program = device.program(vertex, fragment);
  return (vp, eye, across, raw) => {
    const frame = raw as WildFrame;
    const f = frame.wolf.weather?.run;
    if (!f || frame.title) return;
    program.use();
    program.matrix('vp', vp);
    program.vec('eye', eye);
    program.vec('across', across);
    program.pair('course', Math.sin(f.course), -Math.cos(f.course));
    program.set('kind', f.id);
    program.set('time', frame.clock);
    program.set('submerged', frame.submerged ? 1 : 0);
    program.set('dim', 1 - (frame.light?.tint[1] ?? 0) * 0.42);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindVertexArray(batch.array);
    gl.drawArrays(gl.TRIANGLES, 0, f.id ? batch.count : Math.floor(amount * 0.42) * 6);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  };
};
