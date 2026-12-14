import type { Device } from '../cape/gl';
import { seeded } from '../cape/space';
import { head, scene } from './shaders';

// 回声瀑布。薄水幕沿抛物线加速下落，扰动随水流传播，末端叠加向外漂移的水雾。
// 与河床、岩石分开绘制，水幕能透出后面崖壁的纹理，不会在阴影图里形成一整堵墙。
export function cascade(device: Device) {
  const data: number[] = [];
  const order: number[] = [];
  const random = seeded(4767);
  const grid = (cols: number, rows: number, vertex: (u: number, t: number) => void) => {
    const base = data.length / 7;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        vertex(i / cols, j / rows);
        if (i && j) {
          const a = base + j * (cols + 1) + i,
            b = a - cols - 1;
          order.push(b - 1, b, a - 1, a - 1, b, a);
        }
      }
  };
  for (const [center, width, reach, density] of [
    [-39.14, 7.04, 12.41, 0.58],
    [-35.39, 3.28, 13.11, 0.79],
    [-43.37, 3.82, 13.51, 0.88],
    [-40.24, 1.23, 13.38, 0.62],
    [-37.64, 1.32, 13.69, 0.83],
    [-42.56, 2.07, 14.18, 0.97],
    [-34.77, 1.04, 14.49, 0.51],
    [-38.91, 1.86, 14.68, 0.41],
  ]) {
    const seed = random();
    grid(12, 24, (u, t) => {
      const z = center + (u - 0.5) * width * (0.87 + 0.74 * t * t);
      const x =
        -240.64 + t * reach + 0.317 * t * Math.sin(z * 3.175 + seed * 8.3) + 0.13 * Math.cos(z * 1.821);
      data.push(x, 31.82 - t * t * 30.56, z, u, t, seed, density);
    });
  }
  for (let i = 0; i < 42; i++) {
    const x = -228 + random() * 4.94,
      z = -44 + 10.6 * random();
    const seed = random(),
      r = 0.637 + random() * 1.71;
    grid(1, 1, (u, t) => data.push(x, 1.67, z, u, t, seed, -r));
  }
  const mesh = device.buffer(new Float32Array(data), [3, 4]);
  device.indices(mesh, new Uint16Array(order));
  return mesh;
}

export const streamV =
  head +
  scene +
  `
layout(location=0)in vec3 position;
layout(location=1)in vec4 params;
out vec4 shape;
out vec3 p;
void main(){
  p=position;
  shape=params;
  if(params.w>0.){
    float fall=params.y-.402*time;
    p.xz+=params.y*vec2(sin(fall*21.+p.z*3.1),cos(fall*46.+p.z*1.6))*.119;
  }else{
    float age=fract(time*(.224+params.z*.22)+params.z*7.23);
    vec2 axis=normalize(vec2(eye.z-p.z,p.x-eye.x)+.0001);
    float r=-params.w*(.61+age);
    p.xz+=axis*((params.x*2.-1.)*r)+vec2(1.73,sin(params.z*5.)*.94)*age;
    p.y+=r*(params.y*2.-1.)+age*2.26;
    shape.w=-sin(age*3.141593);
  }
  gl_Position=vp*vec4(p,1.);
}
`;

export const streamF =
  head +
  scene +
  `
in vec4 shape;
in vec3 p;
out vec4 frag;
void main(){
  vec3 tint;
  float alpha;
  if(shape.w>0.){
    float u=shape.x;
    float t=shape.y;
    float seed=shape.z;
    float flow=t*4.24-time*1.71+seed;
    float fog=smoothstep(.17,.96,t);
    float roll=noise(vec2(p.z*.247+seed,flow*.581));
    float streak=p.z+.231*(roll-.5)+seed;
    vec4 droplets=texture(noiseTex,vec2(streak*.81,flow*.981));
    float fine=droplets.b;
    float width=smoothstep(.0,.235,min(u,1.-u)+.29*(fine-.55)+.187*(roll-.51));
    float thread=noise(vec2(streak*1.121+fine*.184,flow*.307));
    float stream=noise(vec2(p.z*.331+roll*.153+seed,flow*.146));
    float layer=.246*roll+.315*fine+.271*stream+.168*thread;
    float spume=noise(vec2(streak*.434,flow*1.67+fine*.41));
    float bubbles=smoothstep(.272,.795,layer+.056*fog+.221*(droplets.x-.5)+.31*(spume-.47));
    float curtain=.251+.749*bubbles;
    tint=mix(vec3(.279,.523,.596),vec3(1.126,1.195,1.18),curtain);
    tint+=.245*(spume-.45)+.19*(thread-.5);
    alpha=smoothstep(.0,.085,min(u,1.-u))*width*shape.w*smoothstep(.192,.62,layer+.055*fog+.054*roll)*(.944-.135*fog);
  }else{
    vec2 uv=shape.xy*2.-1.;
    float n=noise((p.zy+vec2(-time*.21,-time*.58))*.34+shape.z);
    alpha=-shape.w*.225*(1.-smoothstep(.0,1.,dot(uv,uv)+.42*(n-.5)))*(.37+n);
    tint=vec3(.787,.907,.966);
  }
  frag=vec4(atmosphere(tint,p),alpha);
}
`;
