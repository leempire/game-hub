// WebGL 2 / OpenGL ES 3，光源、雾色、天光和倒影在同一帧共享一套参数。
const header = `#version 300 es
precision highp float;
precision highp int;
`;
const common = `
uniform vec3 eye;
uniform vec3 sun;
uniform vec3 sky;
uniform vec3 mist;
uniform vec3 key;
uniform float time;
uniform float dusk;
uniform float night;
uniform float low;
uniform sampler2D clouds;
float sat(float x) { return clamp(x,0.,1.); }
float hash(vec2 q) {
 vec3 p = fract(vec3(q.xyx) * vec3(.1031,.103,.0973));
 p += dot(p,p.yzx+33.33);
 return fract((p.x+p.y)*p.z);
}
vec3 backdrop(vec3 d) {
 float alt = sat(d.y);
 float u = atan(d.x,-d.z) * .159154943 + .385 + time*.00077;
 float v = .995 - .846*asin(min(.9999,alt));
 vec3 layer=texture(clouds, vec2(u, v)).rgb;
 float seam=smoothstep(.39,.497,abs(fract(u)-.5));
 layer=mix(layer,texture(clouds,vec2(u+.5,v)).rgb,seam);
 float cloud=smoothstep(.18,.912,layer.r)*(1.-smoothstep(.69,.996,alt));
 float t=max(0.,dot(d,sun));
 vec3 dawn=mix(vec3(1.,.547,.284),vec3(.22,.318,.546),smoothstep(.077,.44,alt));
 dawn=mix(dawn,mix(vec3(.58,.315,.422),vec3(1.,.856,.722),layer.g),cloud*.86);
 vec3 day=mix(layer,sky,smoothstep(.69,.98,alt));
 vec3 col=mix(day,dawn,dusk);
 col=mix(col,mix(sky,mist*.93,cloud*.42+exp(-alt*4.)*.4),night);
 col=mix(mist,col,smoothstep(-.011,.105,alt));
 float strength=.076*pow(t,12.)+.182*pow(t,59.)+.38*pow(t,530.);
 vec3 disc=mix(vec3(1.,.85,.53),vec3(1.,.58,.28),dusk);
 disc=mix(disc,vec3(.62,.82,1.),night);
 col+=disc*(strength*(1.-night*.6)+smoothstep(.99960,.99971,t)*1.82);
 if(night>.5 && d.y>.025) {
  vec2 q=d.xz/(d.y+.31)*236.;
  float spark=smoothstep(.997,1.,hash(floor(q)));
  col+=spark*(1.-smoothstep(.015,.241,length(fract(q)-.5)))*.76*smoothstep(.02,.18,alt);
 }
 return col;
}
vec3 air(vec3 paint, vec3 pos) {
 vec3 ray=pos-eye;
 float dist=length(ray);
 float fog=exp(-pow(dist*mix(.000306,.000295,night),1.93))*(1.-smoothstep(2860.,4010.,dist));
 vec3 horizon=mist+.079*(1.-night)*key*pow(max(0.,dot(normalize(ray),sun)),8.);
 return mix(horizon,paint,clamp(fog,0.,1.));
}
`;

export const skyV =
  header +
  `
layout(location=0) in vec2 pos;
out vec2 uv;
void main() { uv=pos; gl_Position=vec4(pos,1.,1.); }
`;
export const skyF =
  header +
  common +
  `
in vec2 uv;
out vec4 frag;
uniform vec3 forward;
uniform vec3 right;
uniform vec3 up;
void main() {
 vec3 d=normalize(forward+right*uv.x+up*uv.y);
 frag=vec4(backdrop(d),1.);
}
`;

export const shadowV =
  header +
  `
layout(location=0) in vec3 vert;
uniform mat4 light;
void main(){gl_Position=light*vec4(vert,1.);}
`;
export const shadowF =
  header +
  `
out vec4 frag;
void main(){
 float d=gl_FragCoord.z * 255.;
 frag=vec4(floor(d)/255.,fract(d),0.,1.);
}
`;

export const solidV =
  header +
  `
layout(location=0) in vec3 vert;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 paint;
layout(location=3) in vec2 st;
layout(location=4) in float material;
uniform mat4 vp;
uniform mat4 pose;
uniform vec3 size;
uniform vec3 eye;
uniform vec3 crossing;
uniform float bridgeRise;
uniform float mirror;
uniform float time;
out vec3 pos;
out vec3 n;
out vec3 color;
out vec2 uv;
flat out int m;
void main(){
 pos=(pose * vec4(vert*size,1.)).xyz;
 n=mat3(pose)*normal;
 color=paint;
 uv=st;
 m=int(material+.5);
 if(m==24 || m==25){
   float shore=sign(st.x);
   float dir=shore*(abs(st.x)>42.?-1.:1.);
   float z=mod(st.y+time*dir*mix(10.4,15.65,step(abs(abs(st.x)-42.),6.))+1800.,3600.)-1800.;
   float slope=.00043*z+.1518*cos(z*.0033)-shore*.064*sin(z*.004);
   float x=-39.+.000215*z*z+46.*sin(z*.0033)+shore*(322.+16.*cos(z*.004))+st.x;
   mat2 rot=mat2(1.,-slope,slope,1.)*(-dir*inversesqrt(1.+slope*slope));
   pos.xz=vec2(x,z)+rot*vert.xz;
   if(shore<0. && bridgeRise>0.) {
     float toBank=max(crossing.x-pos.z,pos.z-crossing.y);
     pos.y+=bridgeRise*clamp(1.-toBank/crossing.z,0.,1.);
   }
   n.xz=rot*normal.xz;
 } else if(m==16) {
   float a=st.y+time*(.053+.008*mod(st.x,3.));
   float flap=sin(time*6.7+st.y*52.);
   vec3 flock=vec3(-32.+st.x*16.+221.*sin(a),56.+st.x*7.+11.*sin(2.*a),242.*cos(a)+st.x*126.);
   pos=flock+vec3(vert.z*cos(a)-vert.x*sin(a),vert.y+abs(vert.x)*(.07+flap*.26),-vert.x*cos(a)-vert.z*sin(a));
 }
 gl_Position=vp*vec4(pos.x,pos.y*mirror,pos.z,1.);
}
`;

export const solidF =
  header +
  common +
  `
in vec3 pos;
in vec3 n;
in vec3 color;
in vec2 uv;
flat in int m;
uniform float mirror;
uniform float opacity;
uniform sampler2D shadowMap;
uniform mat4 light;
uniform float shadowStep;
out vec4 frag;
float readDepth(vec2 u,float z) {
 vec2 s=texture(shadowMap,u).rg;
 return step(z,s.r+s.g/255.);
}
float shadow(vec3 world) {
 vec3 t=(light*vec4(world,1.)).xyz*.5+.5;
 if(max(abs(t.x-.5),abs(t.y-.5))>.498 || t.z>1. || t.z<0.) return 1.;
 float z=t.z-.00071;
 vec2 d=vec2(shadowStep,0.);
 return .25*(readDepth(t.xy+d,z)+readDepth(t.xy-d,z)+readDepth(t.xy+d.yx,z)+readDepth(t.xy-d.yx,z));
}
float lineWidth(float u,float w,float aa) {
 return 1.-smoothstep(w-aa,w+aa,abs(fract(u+.5)-.5));
}
void main() {
 vec3 normal=normalize(n);
 vec3 toEye=normalize(vec3(eye.x,eye.y*mirror,eye.z)-pos);
 float cosine=max(0.,dot(normal,sun));
 if(mirror<0.) {
   float glow=max(night,dusk*.42);
   vec3 reflected=color*(.39+cosine*.29+.11*normal.y);
   reflected+=glow*(m==10?vec3(.84,.14,.31):m==3?vec3(.72,.43,.09):vec3(.04,.14,.26));
   if(m==9||m==5)reflected=color;
   frag=vec4(air(reflected,pos),1.);
   return;
 }
 float skylight=.486 + normal.y*.23;
 float shade=1.;
 if(shadowStep>0. && cosine>.001 && mirror>0. && night<.99 && m!=6 && m!=5) shade=shadow(pos);
 float lit=cosine*shade;
 vec3 ambient=mix(vec3(.86,.96,1.), vec3(.91,.82,.95), dusk);
 ambient=mix(ambient, vec3(.38,.52,.79), night);
 vec3 lightColor=skylight*ambient+key*lit*(.55+.13*dusk);
 vec3 col=color*lightColor;
 float glow=max(night,dusk*.46);
 float dist=length(pos-eye);
 float dx=length(fwidth(uv));
 vec3 ref=reflect(-toEye,normal);
 float edge=pow(1.-sat(abs(dot(normal,toEye))),3.);
 if(m==1 || m==2 || m==3 || m==11 || m==13 || m==17) {
  bool glass=(m==1 || m==13 || m==11);
  bool tower=m==13;
  bool stone=m==3;
  bool pole=m==17;
  vec2 cell=glass?vec2(3.63,4.14):stone?vec2(5.31,5.65):vec2(3.86,3.72);
  if(tower) cell=vec2(3.86,5.03);
  vec2 q=uv/cell, id=floor(q), st=fract(q);
  float aa=clamp(dx*.107,.006,.43);
  float horizontal=lineWidth(q.y,glass?.052:.155,aa);
  float vertical=lineWidth(q.x,glass?.033:(stone?.269:.207),aa);
  float inset=1.-max(horizontal,vertical);
  vec2 grid=floor((pos.xz-.5*normal.xz)/vec2(122.,121.)+.5);
  float building=hash(grid+vec2(.4,.33));
  float group=hash(vec2(floor(id.x/3.),id.y)+grid);
  float panel=hash(id+grid*125.);
  float on=smoothstep(.553,.585,.58*group+.42*panel);
  float bands=lineWidth(q.y*.111,.027,aa*.136);
  float louver=lineWidth(q.x*.25,.022,aa*.251);
  float far=smoothstep(1.17,5.41,dx);
  inset=mix(inset,glass?.765:.345,far);
  if(pole) {
    float strip=lineWidth(uv.x*.106,.111,aa);
    col=mix(col,vec3(.38,.32,.43),horizontal*.34);
    col+=glow*mix(vec3(.8,.41,.49),vec3(.51,.48,1.),sat(pos.y*.005))*strip;
  } else {
    float alt=sat(ref.y*.76+.36);
    vec3 reflected=mix(mist,sky,smoothstep(.18,.71,alt));
    float sunline=pow(sat(dot(ref,sun)),26.)*1.3;
    float noise=(panel-.5)*.092*(1.-far);
    vec3 window=mix(color,reflected,.235+.38*edge+.12*alt);
    float lanes=sin(dot(normal.xz,vec2(2.,-2.51))*.89)*.133+sin(uv.x*.052)*.045;
    window*=.49+.31*skylight+.28*lit+lanes;
    window+=vec3(.97,.56,.31)*dusk*.07*alt;
    window+=vec3(.64,.809,.94)*.137*smoothstep(34.,315.,pos.y);
    window*=.77+.23*smoothstep(0.,136.,pos.y);
    window+=key*sunline*(1.-night)*(.34+.45*edge)*shade;
    window+=(noise+.048*sin(uv.x*.149+normal.z*2.))*(1.-night);
    vec3 gold=mix(vec3(1.,.478,.161),vec3(1.,.885,.612),panel);
    vec3 lamp=mix(gold,vec3(.56,.83,1.),step(.89,group*.27+building*.82)*float(glass));
    vec3 dark=vec3(.013,.032,.084)+reflected*.19;
    if(!glass) window=mix(vec3(.118,.144,.20),window,.23);
    window=mix(window,dark,night*.97);
    window+=lamp*mix(on*(.44+.64*panel),.125+building*.14,far)*glow*mix(1.27,.98,float(glass))*(1.-.49*dusk);
    if(stone && st.y>.62) inset*=1.-smoothstep(.21,.30,length(vec2(st.x-.5,st.y-.62)));
    vec3 frame=glass?mix(col,reflected,.32)+.055:col;
    if(stone) frame+=vec3(1.,.528,.162)*glow*(.356+.16*vertical);
    col=mix(frame,window,inset);
    if(glass) {
      col=mix(col,mix(frame,color*.6,.4),.35*max(bands,louver)*(1.-far));
      vec3 trim=mix(vec3(.132,.582,.877),vec3(.973,.462,.121),smoothstep(.36,.66,building));
      if(tower)trim=vec3(.026,.673,.852);
      float ribbon = max(0.,1.-abs(fract(uv.x*.031)-.5)*27.);
      col+=glow*trim*(.036+.28*bands+louver*.092+smoothstep(.8,.93,building)*ribbon*.61)*(1.-far*.35);
      if(tower) col+=glow*vec3(.073,.294,.39)*(.47+.48*sin(uv.y*.017-time*.67));
    }
    if(m==11) col+=vec3(.796,.525,.278)*horizontal*glow;
  }
 } else if(m==4 || m==10) {
   vec3 metal=mix(mist,sky,sat(ref.y));
   col=mix(col,metal,m==10?.175:.27);
   float spec=pow(sat(dot(ref,sun)),49.);
   col+=key*spec*.73;
   if(m==10) {
     vec2 f=uv/vec2(2.6,2.);
     float bar=max(lineWidth(f.x,.036,.037),lineWidth(f.y,.032,.021));
     float shine=.62+.36*sin(uv.y*.25+time*.58);
     col=mix(col,vec3(.76,.155,.36),.29);
     col=mix(col,vec3(.98,.38,.33),.31*pow(sat(dot(ref,sun)),3.));
     col=mix(col,metal,bar*.6);
     col+=vec3(.755,.057,.293)*glow*(shine+bar*.22);
   }
 } else if(m==5 || m==9 || m==19) {
   col=color*mix(1.10,.84+glow*.31,float(m==9));
   if(m==5) col+=.056;
 } else if(m==25) {
    col=color*(.77+.78*glow);
 } else if(m==16){
    col=color*(.61+.19*abs(normal.y)+.11*lit);
 } else if(m==6){
   float inside=step(.79,normal.y);
   col=color*(.593+.312*normal.y+.085*abs(dot(normal,sun))+normal.x*.49);
   col+=vec3(.036,.013,.004)*dusk*inside;
   col*=mix(1.,.91,night);
   col+=mix(vec3(.07,.05,.025),vec3(.052,.104,.171),night)*pow(edge,.63);
 } else if(m==7){
   float stripe=max(lineWidth(uv.x/13.5,.009,.008),step(.55,fract(uv.y/8.))*lineWidth(uv.x/4.5,.027,.019));
   col=mix(col,vec3(.9,.82,.68)*lightColor,stripe*.73);
 } else if(m==8){
   col*=.85+.22*normal.y+.11*hash(floor(pos.xz));
 } else if(m==12) {
   vec2 e=uv*2.-1.;
   float r=length(e);
   float hands=step(min(abs(e.x+e.y*.34)+step(.04,e.y),abs(e.y-e.x*.45)+step(e.x,-.02)),.048);
   float tick=step(.734,r)*step(.83,cos(atan(e.x,e.y)*12.));
   col=r>.93?vec3(.49,.287,.154):mix(vec3(1.,.91,.66),vec3(.097,.074,.065),max(hands,tick));
 } else if(m==14) {
   col*=.957+.039*hash(floor(uv*.69));
 } else if(m==15) {
   vec2 cell=(pos.xz+vec2(61.,60.5))/vec2(122.,121.);
   vec2 city=fract(cell);
   float lot=hash(floor(cell));
   vec2 local=abs(city-.5);
   float sidewalk=smoothstep(.312,.329,max(local.x,local.y));
   float garden=smoothstep(.74,.76,lot);
   vec3 lawn=mix(vec3(.332,.556,.361),vec3(.494,.642,.377),lot);
   vec3 paving=mix(vec3(.51,.553,.551),vec3(.822,.773,.677),lot);
   float lines=step(.96,max(fract(pos.x*.334),fract(pos.z*.334)));
   col=mix(paving*(1.-.073*lines),lawn,garden)*lightColor;
   if(abs(pos.x-730.)<390.&&abs(pos.z)<610.)col=mix(col,lawn*lightColor,.31);
   col=mix(col,vec3(.519,.561,.566)*lightColor,sidewalk*.68);
   float edgeDist=min(min(city.x,1.-city.x),min(city.y,1.-city.y));
   float road=1.-smoothstep(.043,.051,edgeDist);
   col*=.94+.08*hash(floor(pos.xz*.27));
   col=mix(col,vec3(.258,.268,.290)*lightColor,road);
   col+=step(edgeDist,.004)*vec3(.918,.701,.411)*.43;
   col+=glow*.49*vec3(1.,.501,.112)*step(abs(edgeDist-.049),.008);
   vec2 e=min(city,1.-city);
   float crosswalk=step(.061,max(e.x,e.y))*step(max(e.x,e.y),.088)*step(min(e.x,e.y),.041);
   col=mix(col,lightColor*.855,crosswalk*step(.51,fract(min(e.x,e.y)*88.)));
 } else if(m==20) {
   vec3 reflected=mix(mist,sky,sat(ref.y+.22));
   col=mix(vec3(.089,.385,.412),reflected,.254+.49*edge);
   col*=.73+.29*sin(pos.z*1.71+pos.x*.31+time*1.6+sin(pos.x));
   col*=1.-night*.54;
 } else if(m==21||m==23){
   float liner=max(lineWidth(pos.x*.48,.023,.025),lineWidth(pos.z*.48,.023,.025));
   col*=.96-.16*liner+.054*hash(floor(pos.xz*.48));
 } else if(m==22) {
   col*=.82+.23*hash(floor(pos.xz*.5))+.085*sin(pos.x*.211+pos.z*.31);
 }
 col*=mix(.79+.21*smoothstep(0.,19.,pos.y),1.,float(m==5 || m==6));
 if(m!=6) col=air(col,pos);
 if(m==5 && opacity<.99) col=mix(col,color,.63);
 frag=vec4(col,opacity);
}
`;

export const riverV =
  header +
  `
layout(location=0) in vec3 vert;
uniform mat4 vp;
out vec3 pos;
void main(){
 pos=vert;
 gl_Position=vp*vec4(vert,1.);
}
`;
export const riverF =
  header +
  common +
  `
uniform sampler2D reflection;
uniform sampler2D normals;
uniform vec2 canvas;
uniform float hasMirror;
uniform vec3 hullA;
uniform vec3 hullB;
in vec3 pos;
out vec4 frag;
float wake(vec3 boat){
 vec2 d=pos.xz-boat.xz;
 float l=boat.y*d.y;
 if(l<2.||l>160.) return 0.;
 float s=abs(abs(d.x)-5.-l*.21);
 return (.26*exp(-.19*s)+.31*exp(-abs(d.x)*.087))*exp(-l*.019);
}
void main(){
 vec3 view=normalize(eye-pos);
 vec2 wind=vec2(.032,-.013)*time;
 vec2 ua=pos.xz/vec2(84.,63.)+wind;
 vec2 ub=pos.zx/vec2(131.,79.)+wind.yx*.72;
 vec3 a=texture(normals,ua).rgb-.5;
 vec3 b=texture(normals,ub).gbr-.5;
 vec2 chop=texture(normals,vec2(ua.x*.224,ua.y*.48)+ub.yx*.063).gb-.5;
 vec2 ripple=a.xy*.68+b.xy*.54+chop*.49;
 vec2 attenuation=1.-smoothstep(vec2(.8),vec2(2.24),fwidth(pos.zx)*vec2(.94,.31));
 ripple+=vec2(sin(pos.z*.94+time*1.5+a.x*8.),cos(pos.x*.31-time*1.14+b.y*9.))*attenuation*.047;
 vec3 normal=normalize(vec3(ripple.x*.35,1.,ripple.y*.34));
 vec3 reflected=reflect(-view,normal);
 float fresnel=pow(1.-sat(dot(normal,view)),3.);
 float distanceToEye=length(pos-eye);
 vec2 uv=gl_FragCoord.xy/canvas;
 float wobble=.036+.032*(1.-fresnel);
 vec2 mirrored=clamp(uv+ripple*vec2(.58,1.3)*wobble,vec2(.003),vec2(.997));
 vec3 skyline=mix(mist,sky,sat(reflected.y));
 if(hasMirror>.5) skyline=mix(skyline,texture(reflection,mirrored).rgb,.94);
 vec3 tint=mix(vec3(.079,.38,.453),vec3(.109,.211,.347),dusk);
 tint=mix(tint,vec3(.013,.049,.135),night);
 vec3 col=mix(tint,skyline,.255+.54*fresnel);
 col+=skyline*(a.b+.4*b.b)*.21;
 float x=sat(dot(reflected,sun));
 col+=mix(vec3(1.,.962,.878),vec3(1.,.613,.302),dusk)*
   (pow(x,252.)*.27+pow(x,870.)*.66+pow(x,1893.)*1.61)*(1.-night*.67);
 col+=vec3(.94,.961,.975)*(wake(hullA)+wake(hullB))*max(.09,.85+a.b+b.b);
 frag=vec4(air(col,pos),1.);
}
`;
