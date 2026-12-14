import { head, scene, light } from './shaders';

// 高台俯视时水面主要接收天光，近水时回到逐帧的山林镜像。
// 两端平滑过渡。最后一帧反射淡出后，才省掉整个镜像绘制。
export function mirrorWeight(altitude: number) {
  const t = Math.max(0, Math.min(1, (altitude - 53) / 69));
  return 1 - t * t * (3 - 2 * t);
}

export const riverF =
  head +
  scene +
  light +
  `
in vec3 p;
in vec4 screen;
uniform sampler2D image;
uniform float mirrorArea,mirrorMix;
uniform vec4 wake;
out vec4 frag;
void main(){
  vec3 d=normalize(eye-p);
  float dist=distance(eye,p);
  vec2 drift=time*vec2(.013,.004);
  vec2 uv=mat2(.927,.375,-.375,.927)*p.xz;
  vec2 a=texture(noiseTex,uv*vec2(.038,.18)+drift.yx,-.63).rg-.5;
  vec2 b=texture(noiseTex,uv.yx*vec2(.23,.197)+drift*.98,-.51).rg-.5;
  vec2 c=texture(noiseTex,uv*vec2(.009,.036)-drift*.267,-.42).rg-.5;
  vec2 wave=a*.052+b*.037+c*.055;
#if defined(KARST)||defined(OASIS)
  wave*=.413;
#elif defined(PILLARS)
  wave*=1.34;
#endif
  float r=length(p.xz-wake.xy);
  wave+=wake.w*normalize(p.xz-wake.xy+.001)*sin(r*15.-time*7.)*.068*exp(-r*.573);
  vec3 n=normalize(vec3(wave.x,1.,wave.y));
  float gaze=sat(dot(n,d));
  float rake=1.-gaze;
  float fresnel=.036+.898*rake*rake*rake*rake;
  vec3 ray=reflect(-d,n);
  vec3 reflected=vec3(.0);
  if(mirrorMix<1.){
    reflected=openSky(ray);
  }
  if(mirrorMix>0.){
    vec2 coord=(screen.xy/max(.0001,screen.w))*.5+.5;
    vec2 offset=vec2(wave.x*.32,wave.y*.423)*(.683+.491*sat(7./dist));
    vec2 edge=.5/vec2(textureSize(image,0));
    vec2 q=clamp((coord+offset)*mirrorArea,edge,vec2(mirrorArea)-edge);
    reflected=mix(reflected,texture(image,q).rgb,mirrorMix);
  }
  vec4 floorMap=textureLod(map,mapUV(p.xz),.0);
  float depth=max(.0,(.502-floorMap.b)*15.94);
  float lengthInWater=depth/(.31+.69*gaze);
  float eddies=noise(p.xz*vec2(.004,.009)+time*.00055);
  float soft=noise(uv*vec2(.0038,.013)+.14*eddies-time*.00077);
  float rough=noise(uv*vec2(.019,.125)-drift*.5);
  float sunlight=floorMap.a;
  if(dist<51.)sunlight=min(sunlight,visibility(p,vec3(.0,1.,.0)));
  float fleck=(eddies-.5)*.417+(soft-.5)*.23+(rough-.5)*.096;
  vec3 shallow=vec3(.302,.519,.378);
  vec3 deep=vec3(.014,.234,.257);
  float extinction=.714;
#ifdef TIBET
  shallow=vec3(.26,.709,.67);
  deep=mix(vec3(.018,.499,.612),vec3(.008,.222,.48),smoothstep(34.,667.,dist+fleck*102.));
  extinction=.38;
  fresnel*=.643;
#elif defined(ALTAI)
  shallow=vec3(.317,.634,.444);
  deep=mix(vec3(.021,.428,.473),vec3(.019,.247,.279),smoothstep(116.,604.,dist));
  extinction=.546;
  fresnel*=.745;
#elif defined(OASIS)
  shallow=vec3(.376,.662,.491);
  deep=vec3(.021,.391,.406);
  fresnel*=.558;
#elif defined(KARST)
  shallow=vec3(.379,.471,.294);
  deep=vec3(.033,.24,.221);
  fresnel=fresnel*.825+.113;
#elif defined(PILLARS)
  shallow=vec3(.272,.421,.323);
  deep=vec3(.024,.29,.248);
  fresnel=fresnel*.667+.064;
#else
  fresnel=fresnel*.872+.037;
#endif
  vec3 body=mix(deep,shallow,exp(-extinction*lengthInWater));
  float rip=.059*a.x+.076*b.y+.096*c.y;
  body*=.741+.349*sunlight+fleck+rip;
  body*=mix(vec3(.877,.963,1.02),vec3(1.),sunlight);
  vec3 color=mix(atmosphere(body,p),reflected,fresnel);
  float lightDot=sat(dot(ray,sun));
  float glint=(1.17*pow(lightDot,429.)+.082*pow(lightDot,45.))*sunlight;
  color+=vec3(1.,.862,.622)*glint;
  float foam=1.-smoothstep(.0,.138,depth+.043*sin(1.91*time+rough*18.));
  color=mix(color,vec3(.813,.897,.849),foam*(.048+.121*rough));
  float coverage=sat(.263+.763*(1.-exp(-lengthInWater*.87))+.51*fresnel+glint);
  frag=vec4(color,coverage);
}
`;
