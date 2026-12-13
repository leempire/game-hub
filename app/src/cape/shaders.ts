// OpenGL ES 3.0 和 WebGL 2 共用。片元以 sRGB 材质采样，在照明阶段转到线性空间。
const header = `#version 300 es
precision highp float;
precision highp int;
`;
const world = `
uniform mat4 vp;
uniform vec3 eye;
uniform vec3 sun;
uniform vec3 haze;
uniform float fog;
uniform float time;
uniform float dusk;
uniform float mist;
uniform sampler2D clouds;
uniform sampler2D ripples;

float sat(float x){return clamp(x,0.,1.);}
vec3 sky(vec3 dir){
 float altitude=max(.0,dir.y);
 float sunCos=max(0.,dot(dir,sun));
 float u=atan(dir.x,-dir.z)*.15915494+.485+time*.00039;
 vec2 uv=vec2(u, .992-asin(min(.999,altitude))*.857);
 vec3 base=texture(clouds,uv).rgb;
 float high=smoothstep(.66,.99,altitude);
 float seam=smoothstep(.405,.50,abs(fract(u)-.5));
 base=mix(base,texture(clouds,vec2(u+.47,uv.y)).rgb,seam);
 base=mix(base,vec3(.102,.281,.592),high);
 float cloud=smoothstep(.16,.945,base.r);
 vec3 warm=mix(vec3(.965,.551,.262),vec3(.195,.281,.525),smoothstep(.04,.78,altitude));
 warm=mix(warm,mix(vec3(.68,.404,.322),vec3(1.,.823,.613),base.g),cloud*.82);
 vec3 col=mix(base,warm,dusk);
 col=mix(col,vec3(.607,.695,.749)+.18*cloud,mist*.87);
 col=mix(haze,col,smoothstep(-.008,.12,dir.y));
 float m=pow(sunCos,12.)*.127+pow(sunCos,165.)*.255+pow(sunCos,1400.)*.182;
 vec3 glow=mix(vec3(1.,.93,.76),vec3(1.,.648,.227),dusk);
 col+=glow*(m+smoothstep(.99977,.9999,sunCos)*1.6)*(1.-mist*.71);
 return col;
}
vec3 atmos(vec3 col,float dist){
 float h=exp(-pow(dist*fog,1.39));
 return mix(haze,col,h);
}
`;
const wave = `
uniform float force;
uniform float time;
float heightAt(vec2 p){
 return force*(.42+.58*clamp((103.-p.y)/54.,0.,1.))*
   (.14*sin(dot(p,vec2(.37,.49))+time*1.62)+.12*sin(dot(p,vec2(.28,-.19))+time*1.98)
    +.058*sin(dot(p,vec2(1.2,.742))-time*2.68));
}
`;

export const skyV =
  header +
  `
out vec2 uv;
void main(){
 vec2 st=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 uv=st*2.-1.;
 gl_Position=vec4(uv,.999999,1.);
}
`;
export const skyF =
  header +
  world +
  `
in vec2 uv;
uniform vec3 dir;
uniform vec3 rightRay;
uniform vec3 upRay;
out vec4 frag;
void main(){
 vec3 ray=normalize(dir+rightRay*uv.x+upRay*uv.y);
 frag=vec4(sky(ray),1.);
}
`;

export const shadowV =
  header +
  `
uniform mat4 projection;
uniform mat4 model;
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 normal;
layout(location=3) in float surface;
out vec3 uv;
void main(){
 uv=vec3(normal.xy,int(surface+.5)==7?1.:0.);
 gl_Position=projection*model*vec4(vertex,1.);
}
`;
export const shadowF =
  header +
  `
uniform sampler2D pine;
in vec3 uv;
out vec4 frag;
void main(){
 if(uv.z>.5&&texture(pine,uv.xy).a<.43)discard;
 float z=gl_FragCoord.z*255.;
 frag=vec4(floor(z)/255.,fract(z),0.,1.);
}
`;
const lighting = `
uniform sampler2D shadow;
uniform sampler2D boatShadow;
uniform mat4 sunView;
uniform mat4 boatView;
uniform float shadowStep;
float testDepth(sampler2D map,vec2 uv,float z){
 vec2 rg=texture(map,uv).rg;
 return step(z,rg.r+rg.g/255.);
}
float shade(vec3 pos){
 if(shadowStep==0.)return 1.;
 vec3 p=(sunView*vec4(pos,1.)).xyz*.5+.5;
 if(max(abs(p.x-.5),abs(p.y-.5))>.498)return 1.;
 vec2 k=vec2(shadowStep*.433);
 float z=p.z-.00046;
 return .25*(testDepth(shadow,p.xy+k,z)+testDepth(shadow,p.xy-k,z)
   +testDepth(shadow,p.xy+vec2(k.x,-k.y),z)+testDepth(shadow,p.xy+vec2(-k.x,k.y),z));
}
float localShade(vec3 pos){
 if(shadowStep==0.)return 1.;
 vec3 p=(boatView*vec4(pos,1.)).xyz*.5+.5;
 if(max(abs(p.x-.5),abs(p.y-.5))>.498)return 1.;
 return testDepth(boatShadow,p.xy,p.z-.00126);
}
`;
export const solidV =
  header +
  `
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 tint;
layout(location=3) in float surface;
uniform mat4 model;
uniform mat4 vp;
uniform float mirror;
out vec3 pos;
out vec3 local;
out vec3 n;
out vec3 albedo;
flat out int mat;
void main(){
 pos=(model*vec4(vertex,1.)).xyz;
 local=vertex;
 n=int(surface+.5)==7?normal:mat3(model)*normal;
 albedo=tint;
 mat=int(surface+.5);
 gl_Position=vp*vec4(pos.x,pos.y*mirror,pos.z,1.);
}
`;
export const solidF =
  header +
  world +
  lighting +
  `
in vec3 pos;
in vec3 local;
in vec3 n;
in vec3 albedo;
flat in int mat;
uniform sampler2D rock;
uniform sampler2D shoreline;
uniform float coast;
uniform vec4 boat;
uniform vec4 goal;
uniform vec2 readings;
uniform sampler2D pine;
uniform float mirror;
uniform float detail;
out vec4 frag;
vec2 planar(vec3 xyz,vec3 normal){
 return normal.y>.68?xyz.xz:(normal.x>normal.z?xyz.zy:xyz.xy);
}
float seam(float x,float gap){
 float aa=min(fwidth(x),.42);
 return mix(smoothstep(gap-aa,gap+aa+1e-4,abs(fract(x)-.5)),1.,smoothstep(.27,.449,aa));
}
void main(){
 if(mirror<0. && pos.y<-.04)discard;
 vec3 v=eye-pos;
 if(mirror<0.)v.y=-eye.y-pos.y;
 float dist=length(v); v/=max(.01,dist);
 if(mat==7){
   vec4 needle=texture(pine,n.xy);
   if(needle.a<.42)discard;
   vec3 face=normalize(cross(dFdx(pos),dFdy(pos)));
   float diffuse=abs(dot(sun,face))*.38+.542+(1.-n.y)*.287;
   float occlusion=detail>.5?.71+.29*shade(pos+sun*.36):1.;
   vec3 foliage=needle.rgb*vec3(.738,1.03,1.076)*albedo*diffuse*occlusion;
   foliage+=vec3(.035,.069,.064);
   foliage*=mix(vec3(1.),vec3(1.15,.821,.65),dusk);
   frag=vec4(atmos(foliage,dist),1.);
   return;
 }
 vec3 normal=normalize(n);
 if(dot(v,normal)<0.)normal=-normal;
 vec3 side=abs(normal);
 vec2 uv=planar(local,side);
 vec3 base=albedo;
 float gloss=.016;
 float shine=24.;
 if(detail>.5 && dist<400.){
  if(mat==1||mat==11||mat==2||mat==10){
   vec2 surface=uv*(mat==11?.061:mat==10?.238:.244);
   vec3 grain=texture(rock,surface).rgb;
   if(mat==11){
      vec3 weights=pow(side,vec3(3.));
      weights/=max(dot(weights,vec3(1.)),.001);
      grain=texture(rock,pos.zy*.099).rgb*weights.x+texture(rock,pos.xz*.09).rgb*weights.y
        +texture(rock,pos.xy*.099).rgb*weights.z;
      float shadeVariation=texture(ripples,pos.xz*.021+pos.y*.018).b;
      grain*=.862+.259*shadeVariation;
      normal=normalize(normal+(texture(ripples,uv*.29).rgb-.5)*.23);
   }
   grain*=mix(.91,1.18,texture(rock,surface*.39).r);
   float strength=mat==10?.206:.944;
   base*=mix(vec3(1.),grain*1.32,strength);
   if(mat==1&&side.y<.4){
    float blocks=seam(uv.y*1.57,.015)*seam(uv.x*.707+floor(uv.y*1.57+.5)*.5,.009);
    base*=.705+.295*blocks;
   }
   if(mat==11||mat==1)base*=.76+.24*smoothstep(.09,.98,pos.y);
  }else if(mat==3){
   vec2 plank=uv*vec2(5.7,1.37);
   float cut=seam(plank.x,.03)*seam(uv.y*.459+floor(plank.x+.5)*.618,.014);
   base*=mix(.35,1.,cut)*(.852+texture(ripples,plank*vec2(.416,.022)).b*.286);
   gloss=.022;
  }else if(mat==4){
   vec2 tile=uv*vec2(4.8,2.87);
   float c=cos(6.283*tile.x);
   base*=mix(.69,1.,seam(tile.y,.063))*(.975+c*.13)*(.855+.299*texture(ripples,uv*.075).b);
  }else if(mat==7||mat==12||mat==13){
   base*=.797+.36*texture(ripples,uv*(mat==7?.131:.778)).b;
   if(mat==13)base*=mix(.51,1.,seam(uv.y*16.,.1));
  }
 }
 if(mat==5){gloss=.44;shine=94.;}
 if(mat==6){gloss=.61;shine=135.;}
 if(mat==9||mat==12||mat==7)gloss=.002;
 if(mat==0){gloss=.109;shine=75.;}
 vec3 sunColor=mix(vec3(1.19,1.101,.967),vec3(1.21,.553,.196),dusk);
 vec3 shadeColor=mix(vec3(.37,.493,.653),vec3(.282,.207,.263),dusk);
 float hemi=sat(normal.y*.45+.55);
 vec3 ambient=shadeColor*(.48+.49*hemi);
 float ndl=sat(dot(normal,sun));
 float visibility=1.;
 if(detail>.5)visibility=min(shade(pos+normal*.093),localShade(pos+normal*.015));
 float warmth=1.-mist*.62;
 vec3 lit=ambient+sunColor*(ndl*visibility*warmth);
 lit+=vec3(.074,.11,.128)*max(0.,-normal.y);
 float spec=pow(sat(dot(normal,normalize(v+sun))),shine)*gloss*visibility;
 vec3 col=sqrt(max(vec3(0.),base*base*lit+sunColor*spec));
 if(mat==5||mat==6){
    vec3 ray=reflect(-v,normal);
    float f=pow(1.-sat(dot(v,normal)),3.);
    vec3 tint=mix(vec3(.049,.174,.228),sky(ray),smoothstep(-.37,.28,ray.y));
    col=mix(col,tint,mat==5?.21+.34*f:.27+.53*f);
 }
 if(mat==8)col=mix(base,vec3(1.),.16);
 if(mat==14||mat==15){
   vec2 panel=vec2(local.x,(local.y-1.509)*.867819-(local.z+.063)*.49688);
   if(mat==15){
     bool engine=panel.x>.3;
     vec2 dial=panel-vec2(engine?.47:.13,0.);
     float reading=engine?readings.y:readings.x;
     float theta=(reading-.5)*4.68;
     vec2 tip=vec2(sin(theta),cos(theta));
     float d=length(dial-tip*clamp(dot(tip,dial),-.016,.09));
     col=mix(vec3(.048,.093,.129),vec3(1.,.411,.131),1.-smoothstep(.0031,.006,d));
   }else{
     vec2 pixel=panel-vec2(-.399,0.);
     vec2 p=vec2(pixel.x,-pixel.y);
     vec2 worldPoint=boat.xy+mat2(boat.w,boat.z,-boat.z,boat.w)*p*616.;
     vec2 depth=texture(shoreline,worldPoint/(2.*coast)+.5).rg;
     col=mix(vec3(.082,.469,.582),vec3(.021,.183,.312),depth.r);
     col=mix(col,vec3(.62,.81,.487),1.-smoothstep(.0,.096,min(depth.r,depth.g)));
     col+=.071*((1.-seam(p.x*20.,.024))+(1.-seam(p.y*20.,.024)));
     vec2 track=goal.xy-boat.xy;
     vec2 delta=mat2(boat.w,-boat.z,boat.z,boat.w)*track/616.;
     float k=clamp(dot(p,delta)/max(.0001,dot(delta,delta)),0.,1.);
     if(goal.z>.5&&length(p-k*delta)<.0029)col=vec3(1.,.692,.14);
     if(p.y<.01&&p.y>-.019&&abs(p.x)<(p.y+.019)*.46)col=vec3(1.);
   }
 }
 col*=.72+.28*smoothstep(-.14,.45,pos.y);
 frag=vec4(atmos(col,dist),1.);
}
`;

export const waterV =
  header +
  wave +
  `
layout(location=0) in vec2 offset;
uniform mat4 vp;
uniform vec2 center;
out vec3 pos;
void main(){
 vec2 p=center+offset;
 pos=vec3(p.x,heightAt(p),p.y);
 gl_Position=vp*vec4(pos,1.);
}
`;

export const waterF =
  header +
  world +
  lighting +
  `
in vec3 pos;
uniform sampler2D shoreline;
uniform sampler2D reflections;
uniform float coast;
uniform float force;
uniform float reflectStrength;
uniform vec4 boat;
uniform float travel;
uniform vec4 mark;
out vec4 frag;
void main(){
 vec3 v=eye-pos;
 float dist=length(v); v/=dist;
 vec2 p=pos.xz;
 float sea=force*(.42+.58*sat((103.-p.y)/54.));
 vec2 slope=sea*(.14*vec2(.37,.49)*cos(dot(p,vec2(.37,.49))+time*1.62)
  +.12*vec2(.28,-.19)*cos(dot(p,vec2(.28,-.19))+time*1.98)
  +.058*vec2(1.2,.742)*cos(dot(p,vec2(1.2,.742))-time*2.68));
 vec3 a=texture(ripples,p*vec2(.064,.086)+time*vec2(.007,.014)).rgb;
 mat2 rot=mat2(.756,.655,-.655,.756);
 vec3 b=texture(ripples,rot*p*vec2(.153,.096)+time*vec2(.015,-.012)).rgb;
 vec3 c=texture(ripples,rot*rot*p*.269+time*vec2(.009,-.021)+.011*a.rg).rgb;
 float micro=1.-smoothstep(45.,330.,dist);
 slope+=((a.rg-.5)*.266+(b.rg-.5)*.202+(c.rg-.5)*.142)*(.62+sea*.53)*(.71+.29*micro);
 slope+=.124*(texture(ripples,rot*p*.023+time*.008).rg-.5)*smoothstep(8.,77.,dist);
 vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
 vec3 ray=reflect(-v,n);
 vec2 chart=p/(2.*coast)+.5;
 vec2 depth=texture(shoreline,chart).rg;
 float shallows=smoothstep(.0,.878,depth.x+.032*(a.b-.5));
 float shadeHere=min(shade(pos),localShade(pos));
 vec3 deep=mix(vec3(.018,.322,.444),vec3(.08,.269,.307),mist);
 vec3 shoal=mix(vec3(.164,.733,.658),vec3(.126,.512,.493),mist);
 vec3 water=mix(shoal,deep,shallows)*mix(1.,.772,dusk);
 water*=.791+.143*a.b+.092*b.b+.104*texture(ripples,p*.014).b;
 water*=.724+.276*smoothstep(.0,.521,depth.y);
 water*=.69+.31*shadeHere;
 vec2 toBoat=p-boat.xy;
 float dx=dot(toBoat,boat.wz),dz=dot(toBoat,vec2(-boat.z,boat.w));
 float hull=length(vec2(dx/1.82,dz/4.72));
 water*=.312+.688*smoothstep(.66,1.33,hull);
 float fresnel=pow(1.-sat(dot(n,v)),4.5)*(1.-.4*smoothstep(49.,241.,dist));
 vec3 mirrored=sky(vec3(ray.x,abs(ray.y)*.87,ray.z));
 if(reflectStrength>.5){
    vec4 clip=vp*vec4(p.x,0.,p.y,1.);
    vec2 uv=.5+.5*clip.xy/clip.w;
    uv+=(n.xz*vec2(.189,.304)+vec2(0.,pos.y*.044))*min(1.,31./dist);
    vec4 refl=texture(reflections,clamp(uv,.001,.999));
    mirrored=mirrored*(1.-refl.a)+refl.rgb;
 }
 vec3 col=mix(water,mirrored,.118+.811*fresnel);
 float hot=sat(dot(ray,sun));
 float spark=pow(hot,315.)*.384+pow(hot,1550.)*1.71;
 col+=mix(vec3(1.,.943,.819),vec3(1.,.633,.274),dusk)*spark*shadeHere*(1.-.74*mist);
 float littoral=1.-smoothstep(.031,.153,depth.r+.046*sin(time*1.9+depth.r*41.+b.b*2.));
 float pattern=smoothstep(.391,.824,(b.b+a.b+c.b)*.333);
 float wash=(1.-smoothstep(.05,.488,abs(hull-.969)))*smoothstep(-3.76,-.319,dz);
 float bow=(1.-smoothstep(.05,.335,abs(hull-1.)))*(1.-smoothstep(-2.,1.8,dz));
 float foam=sat(littoral*(.146+.92*pattern)+(.09+1.35*pattern)*(bow+.76*wash)*travel);
 col=mix(col,vec3(.878,.98,.968),foam*.92);
 if(mark.z>.1){
   float distanceToMark=length(p-mark.xy);
   float ring=1.-smoothstep(.098,.319,abs(distanceToMark-mark.z));
   float stripes=step(.31,fract(atan(p.y-mark.y,p.x-mark.x)*3.82));
   float pulse=.5+.5*sin(time*3.);
   vec3 tape=mix(vec3(.96,.712,.163),vec3(.159,1.,.786),mark.w);
   col=mix(col,tape,ring*stripes*(.53+.24*pulse)+.069*step(distanceToMark,mark.z));
 }
 frag=vec4(atmos(col,dist),1.);
}
`;

export const wakeV =
  header +
  wave +
  `
layout(location=0) in vec2 center;
layout(location=1) in vec2 across;
layout(location=2) in vec3 data;
uniform mat4 vp;
out vec3 uv;
void main(){
 uv=data;
 vec2 p=center+across*data.x;
 gl_Position=vp*vec4(p.x,heightAt(p)+.083,p.y,1.);
 gl_Position.z-=min(.0029,.00053*gl_Position.w);
}
`;
export const wakeF =
  header +
  `
in vec3 uv;
uniform sampler2D ripples;
uniform float time;
out vec4 frag;
void main(){
 float y=uv.y;
 vec3 n=texture(ripples,vec2(uv.x*1.17,y*.112+time*.268)).rgb;
 float x=abs(uv.x)+.093*(n.b-.5);
 float ridge=1.-smoothstep(.043,.206,abs(x-.726));
 float jets=(1.-smoothstep(.021,.509,x))*smoothstep(1.,4.,y);
 float foam=(ridge*.88+jets*.91)*(1.-smoothstep(4.,48.,y));
 float grain=n.b*.55+texture(ripples,vec2(uv.x*.421,y*.046+time*.141)).a*.41;
 frag=vec4(.86,.976,.986,clamp(uv.z*foam*(.205+smoothstep(.227,.747,grain)),0.,1.));
}
`;

// 水滴用弹道轨迹离开船舷，船体在水滴滞空期间继续前进。水面上的长尾由独立轨迹网格绘制。
export const sprayV =
  header +
  wave +
  `
uniform mat4 vp;
uniform vec4 boat;
uniform vec2 travel;
out vec2 droplet;
float randomSeed(float x){return fract(sin(x*93.534)*3251.632);}
void main(){
 float id=float(gl_VertexID);
 float side=mod(id,2.)*2.-1.;
 float amount=smoothstep(3.,14.,travel.x);
 float a=randomSeed(id+1.),b=randomSeed(id+722.),c=randomSeed(id+1481.);
 float rise=(1.25+2.84*a)*amount;
 float life=max(.066,rise*.207);
 float phase=fract(time/life+randomSeed(id+2387.));
 float age=phase*life;
 float x=side*(1.41+age*(1.03+2.37*b));
 float z=-2.54+1.963*c+age*travel.x*(.49+.43*b);
 vec2 p=boat.xy+boat.wz*x+vec2(-boat.z,boat.w)*z;
 float y=heightAt(p)+.07+age*(rise-4.905*age);
 gl_Position=vp*vec4(p.x,y,p.y,1.);
 gl_PointSize=clamp(travel.y*(.029+.09*b+.086*phase)/max(.2,gl_Position.w),1.,23.);
 droplet=vec2(amount*(1.-smoothstep(.35,.98,phase))*(.23+.31*c),c);
}
`;
export const sprayF =
  header +
  `
in vec2 droplet;
out vec4 frag;
void main(){
 float radius=length(gl_PointCoord-.5);
 frag=vec4(mix(vec3(.73,.915,.966),vec3(1.),droplet.y),droplet.x*(1.-smoothstep(.09,.50,radius)));
}
`;
