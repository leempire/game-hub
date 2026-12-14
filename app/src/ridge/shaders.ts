// WebGL2 和 OpenGL ES 3 共享的实时材质。照明先将漫反射近似转到线性空间。
import { weather } from './weather';
export const head = `#version 300 es
precision highp float;
precision highp int;
`;
export const scene = `
uniform mat4 vp;
uniform vec3 eye, sun;
uniform float time, mirror;
uniform vec2 region;
uniform float autumn, plateau;
#ifdef TWILIGHT
// 黄昏、星夜和黎明的混合权重。空间直射光、散射光与水面共用这一组参数。
uniform vec3 tint;
vec3 dayTone(vec3 daylight,vec3 sunset,vec3 midnight,vec3 dawn){
  return daylight*(1.-dot(tint,vec3(1.)))+sunset*tint.x+midnight*tint.y+dawn*tint.z;
}
#endif
uniform sampler2D map, noiseTex, clouds;
float sat(float x){return clamp(x,0.,1.);}
vec2 mapUV(vec2 x){return x/region.x+.5;}
float noise(vec2 p){return texture(noiseTex,p).b;}
${weather}
vec3 horizon(vec3 d){
  float glow=pow(max(0.,dot(d,sun)),6.);
  vec3 clearSky=mix(vec3(.712,.817,.889),vec3(1.,.866,.696),glow*.82);
#ifdef OASIS
  clearSky=mix(vec3(.979,.794,.583),vec3(1.,.75,.388),glow);
#elif defined(PILLARS) || defined(KARST)
  clearSky=vec3(.837,.912,.896);
#elif defined(TIBET)
  clearSky=mix(vec3(.579,.771,.923),vec3(1.,.903,.793),glow);
#endif
#ifdef TWILIGHT
  return dayTone(clearSky,
    mix(vec3(.805,.485,.508),vec3(1.17,.76,.37),glow),
    mix(vec3(.105,.166,.278),vec3(.31,.434,.549),glow*.76),
    mix(vec3(.775,.647,.769),vec3(1.12,.848,.619),glow));
#else
  return clearSky;
#endif
}
#ifdef LAKE
// 光束的方向跟着太阳，水下的衰减取决于真实光程和所在深度。
vec3 lakeFog(vec3 d){
#ifdef FROST
  float level=.28+.72*exp(min(eye.y,0.)*.026);
#else
  float level=exp(min(eye.y,0.)*.037);
#endif
  float t=pow(sat(dot(d,sun)),4.);
  vec2 shaft=(d.xz-sun.xz*d.y/max(.15,sun.y))*.35;
  float bands=noise(shaft+eye.xz*.004+time*.002);
  vec2 rip=shaft*vec2(1.84,.43)+eye.xz*.003;
  float run=noise(rip+time*vec2(.006,.003));
  float shafts=smoothstep(.3,.82,bands)*(.076+.179*t)+
    smoothstep(.29,.81,run)*smoothstep(-.4,.48,d.y)*(.097+.23*t);
#ifdef TWILIGHT
  level*=1.-.50*tint.y-.22*(tint.x+tint.z);
#endif
  return level*(mix(vec3(.018,.118,.176),vec3(.14,.69,.72),smoothstep(-.76,1.,d.y))
    + vec3(.58,.95,.97)*(shafts+.261*t));
}
vec3 ceiling(vec3 d){
  vec3 mist=lakeFog(d);
  if(d.y<.023)return mist;
  vec2 p=eye.xz-d.xz*eye.y/d.y;
  vec2 ripples=texture(noiseTex,p*.094+time*vec2(.024,.009)).rg+
               texture(noiseTex,p.yx*vec2(.12,.045)-time*vec2(.015,.027)).rg-1.;
  vec3 bounced=normalize(d+vec3(ripples.x,.0,ripples.y)*.173);
  float radius=smoothstep(.61,.688,bounced.y);
  float sparkle=pow(sat(dot(bounced,sun)),82.);
  vec3 skyColor=mix(vec3(.104,.528,.506),vec3(.807,.978,1.),radius);
#ifdef TWILIGHT
  skyColor*=dayTone(vec3(1.),vec3(1.,.66,.48),vec3(.19,.29,.57),vec3(1.,.79,.73));
#endif
  float wave=smoothstep(.17,.49,d.y)*(.17*ripples.y+.123*ripples.x);
  return mix(mist,skyColor+wave+sparkle*.49,smoothstep(.026,.54,d.y)*exp(.018*eye.y/d.y));
}
vec3 poolLight(vec3 p, vec3 albedo){
  vec2 ca=(p.xz-p.y*sun.xz*.68);
  vec2 shift=texture(noiseTex,ca*.022+time*.004).rg-.5;
  vec2 net=texture(noiseTex,ca*.055+shift*.037+time*.009).rg+
    texture(noiseTex,ca.yx*.083-time*.011).gr-1.;
  float focus=abs(net.x+.44*net.y);
  float strands=exp(-focus*24.)+.46*exp(-abs(net.y-.19*net.x)*36.);
  float rays=exp(min(0.,p.y*.041));
  return albedo*mix(vec3(.44,.794,.89),vec3(.962,1.047,1.),rays)+
    vec3(.258,.291,.193)*strands*rays*(albedo+.31);
}
#endif
vec3 atmosphere(vec3 col,vec3 p){
  vec3 diff=p-eye;
  float dist=length(diff);
  vec3 d=diff/max(dist,.0001);
#ifdef LAKE
  if(p.y<0. && mirror<.5){
    col=poolLight(p,col);
    float path=eye.y<0.?dist:dist*sat(-p.y/max(.002,eye.y-p.y));
#ifdef FROST
    col=mix(lakeFog(d)*vec3(.66,.79,1.),col,exp(-path*vec3(.067,.037,.028)));
#else
    col=mix(lakeFog(d),col,exp(-path*vec3(.108,.056,.061)));
#endif
    return col;
  }
#endif
#ifdef VISTA
  return depthHaze(col,p,d,dist);
#else
  float fog=.00104*mix(1.19,.69,smoothstep(5.,264.,max(0.,p.y)*.63+max(0.,eye.y)*.37));
  if(plateau>.5)fog=mix(.00143,.00182,smoothstep(44.,232.,eye.y));
  vec3 air=vec3(.52,.691,.818);
#ifdef PILLARS
  float levelFog=smoothstep(14.,107.,111.-p.y+25.*noise(p.xz*.0037));
  fog=.00133+levelFog*.00277;
  air=vec3(.65,.79,.807);
#elif defined(KARST)
  fog=.00156;
  air=vec3(.586,.783,.798);
#elif defined(TIBET)
  fog*=.48;
#elif defined(ALTAI)
  fog*=.75;
#elif defined(OASIS)
  fog=.00081;
  air=vec3(.985,.732,.471);
#endif
#ifdef TWILIGHT
  fog*=1.+tint.x*.14+tint.y*.21+tint.z*.37;
  air=dayTone(air,vec3(.467,.392,.535),vec3(.032,.066,.142),vec3(.563,.546,.704));
#endif
  float t=1.-exp(-pow(dist*fog,1.17));
  vec3 haze=mix(horizon(d),air,smoothstep(.04,.6,d.y)*.56);
  return mix(col,haze,t);
#endif
}
vec3 sky(vec3 d){
#ifdef VISTA
  return openSky(d);
#else
#ifdef LAKE
  if(eye.y<0. && mirror<.5)return ceiling(d);
#endif
  float s=max(0.,dot(d,sun));
  float y=max(.0,d.y);
  float u=atan(d.x,-d.z)*.159154943+.518+time*.00027;
  vec2 uv=vec2(u,.987-asin(min(.999,y))*.753);
  vec3 photo=texture(clouds,uv).rgb;
  float seam=smoothstep(.445,.5,abs(fract(u)-.5));
  photo=mix(photo,texture(clouds,uv+vec2(.377,.0)).rgb,seam);
  float white=smoothstep(.19,.9,photo.r);
  vec3 blue=mix(vec3(.403,.699,.87),vec3(.063,.305,.568),smoothstep(.05,.91,y));
  vec3 c=mix(mix(blue,photo,.57),photo,white);
  c=mix(c,vec3(.064,.266,.537),smoothstep(.8,1.,y));
  vec3 disk=vec3(1.,.762,.489);
#ifdef TWILIGHT
  float altitude=smoothstep(.05,.79,y);
  vec3 evening=mix(vec3(.633,.281,.302),vec3(.074,.101,.241),altitude);
  vec3 morning=mix(vec3(.873,.631,.674),vec3(.186,.341,.616),altitude);
  vec3 duskCloud=mix(vec3(.686,.364,.379),vec3(1.13,.737,.337),pow(s,7.));
  evening=mix(evening,duskCloud,(.08+.76*white)*(1.-altitude*.82));
  morning=mix(morning,vec3(.991,.841,.797),white*(.89-.62*altitude));
  vec3 dark=mix(vec3(.058,.124,.227),vec3(.009,.02,.077),altitude);
  dark+=vec3(.063,.097,.143)*white*white;
  if(tint.y>.001 && y>.05){
    // 星点锚定观察方向，绕轴转身和水中反射时不会跟着相机平移。
    vec3 cell=d*147.;
    vec3 a=fract(floor(cell)*vec3(.1031,.11369,.13787));
    a+=dot(a,a.yzx+19.19);
    float key=fract((a.x+a.y)*a.z);
    float star=(1.-smoothstep(.045,.267,length(fract(cell)-.5)))*smoothstep(.911,.992,key);
    dark+=star*vec3(.823,.912,1.)*(1.-white*.86)*smoothstep(.05,.31,y);
    float rim=smoothstep(.999371,.99949,s);
    float fleck=noise(d.xz*7.8)+noise(d.yz*5.31);
    dark+=vec3(.762,.862,.971)*(rim*(.69+fleck*.192)+.123*pow(s,48.));
  }
  c=dayTone(c,evening,dark,morning);
  disk=dayTone(disk,vec3(1.43,.632,.192),vec3(.22,.397,.646),vec3(1.18,.819,.619));
#endif
#ifdef OASIS
  c=mix(vec3(.966,.657,.383), vec3(.252,.52,.743),smoothstep(.02,.63,y))+.092*white;
#elif defined(TIBET)
  c=mix(c*vec3(.61,.774,1.08),vec3(.96,.997,1.),white*.63);
#elif defined(KARST) || defined(PILLARS)
  c=mix(c,vec3(.81,.909,.935),.41);
#endif
  c=mix(horizon(d),c,smoothstep(.015,.39,d.y));
  float shine=pow(s,7.)*.213+pow(s,104.)*.25+pow(s,1400.)*.498+smoothstep(.99981,.99995,s)*1.4;
#ifdef TWILIGHT
  shine*=1.-.42*tint.y;
#endif
  c+=disk*shine;
  return c;
#endif
}
`;

export const light = `
uniform sampler2D shadowMap;
uniform mat4 lightVP;
uniform float pixel,shadowArea;
float occ(vec2 uv,float d){
  vec2 rg=texture(shadowMap,uv).rg;
  return step(d,rg.x+rg.y/255.);
}
float visibility(vec3 p,vec3 n){
  vec3 t=(lightVP*vec4(p+n*.049,1.)).xyz*.5+.5;
  float f=max(abs(t.x-.5),abs(t.y-.5));
  if(f>.499||t.z>.999||t.z<.001)return 1.;
  float d=t.z-.00043-(1.-max(.0,dot(n,sun)))*.00045;
  vec2 u=t.xy*shadowArea/pixel-.5, a=fract(u);
  vec2 v=(floor(u)+.5)*pixel;
  float value=mix(mix(occ(v,d),occ(v+vec2(pixel,0.),d),a.x),
                  mix(occ(v+vec2(0.,pixel),d),occ(v+pixel,d),a.x),a.y);
  return mix(value,1.,smoothstep(.388,.498,f));
}
vec3 illuminate(vec3 albedo,vec3 n,vec3 p,float ao,float shade,float back){
  float skyLight=n.y*.5+.5;
  float diffuse=max(0.,dot(n,sun));
#ifdef VISTA
  vec3 indirect=mix(vec3(.224,.143,.105),vec3(.259,.373,.603),skyLight)*ao;
  vec3 direct=vec3(1.726,1.379,.981)*shade*(diffuse+back);
#ifdef OASIS
  direct*=vec3(1.131,.97,.832);
  indirect*=vec3(.974,.781,.692);
#elif defined(KARST) || defined(PILLARS)
  direct*=vec3(1.087,1.06,.971);
  indirect*=vec3(1.11,1.217,1.089);
  // 林下仍可见散射天光，脚下接触阴影只在近景保留暗部。
  indirect+=vec3(.083,.102,.09)*(1.-shade)*smoothstep(.0,.45,ao);
#endif
#else
  vec3 indirect=mix(vec3(.152,.14,.119),vec3(.382,.478,.656),skyLight)*ao;
  vec3 direct=vec3(1.47,1.256,.941)*shade*(diffuse+back);
#ifdef TWILIGHT
  direct*=dayTone(vec3(1.),vec3(1.16,.527,.246),vec3(.217,.334,.668),vec3(1.14,.734,.567));
  indirect*=dayTone(vec3(1.),vec3(.699,.537,.667),vec3(.14,.214,.312),vec3(.773,.688,.937));
#endif
#endif
  vec3 color=albedo*albedo*(indirect+direct);
  vec3 value=sqrt(color/(.888+.238*color));
  value=max(vec3(.0),(value-.24)*1.067+.24);
  return atmosphere(value,p);
}
`;

export const skyV =
  head +
  `
layout(location=0)in vec2 corner;
uniform vec3 dir, across, up;
out vec3 ray;
void main(){
  ray=dir+across*corner.x+up*corner.y;
  gl_Position=vec4(corner,1.,1.);
}
`;
export const skyF =
  head +
  scene +
  `
in vec3 ray;
out vec4 frag;
void main(){frag=vec4(sky(normalize(ray)),1.);}
`;

export const landV =
  head +
  `
layout(location=0)in vec3 position;
layout(location=1)in vec3 normal;
uniform mat4 vp;
out vec3 p,n;
void main(){
  p=position;n=normal;
  gl_Position=vp*vec4(position,1.);
}
`;

export const rock = `
uniform sampler2D crag, cragNormal;
vec3 stone(vec3 p,vec3 n,out vec3 bump){
  vec3 w=pow(abs(n),vec3(4.));w/=max(.001,w.x+w.y+w.z);
  vec2 a=p.zy*vec2(.112,.093),b=p.xz*.112,c=p.xy*vec2(.112,.093);
  vec3 stone=texture(crag,a).rgb*w.x+texture(crag,b).rgb*w.y+texture(crag,c).rgb*w.z;
  vec2 r=texture(cragNormal,a).xy*2.-1.;
  vec2 s=texture(cragNormal,b).xy*2.-1.;
  vec2 t=texture(cragNormal,c).xy*2.-1.;
  bump=vec3(.0,r.y,r.x)*w.x+vec3(s.x,.0,s.y)*w.y+vec3(t.x,t.y,.0)*w.z;
  return stone*vec3(1.173,1.287,1.49);
}
`;

export const landF =
  head +
  scene +
  light +
  rock +
  `
in vec3 p,n;
uniform sampler2D grass, pathTex, snow;
#ifdef TRIP_PARTY
uniform vec4 footprints[6];
uniform float footCount;
#else
uniform vec4 contact;
#endif
out vec4 frag;
void main(){
#ifndef LAND_OPAQUE
  if(mirror>.5&&p.y<-.07)discard;
#ifdef LAKE
  if(eye.y<0. && mirror<.5 && p.y>0.)discard;
#endif
#endif
  vec3 normal=normalize(n);
  vec4 mask=texture(map,mapUV(p.xz));
  float edge=max(abs(p.x),abs(p.z));
  mask=mix(mask,vec4(.0,1.,1.,.0),smoothstep(region.y-8.,region.y,edge));
  float dist=distance(p,eye);
  float mottled=noise(p.xz*.0106);
  float grit=noise(p.xz*.123);
#if defined(PILLARS) || defined(KARST) || defined(TIBET) || defined(ALTAI)
  // 远山的条纹不能重复平铺到天际线。沿山脊的两个斜向取样，减轻大坡面的棋盘感。
  vec2 facet=p.xz+vec2(p.y*.678,-p.y*.447);
  float outcrop=noise(mat2(.0017,.0024,-.0024,.0017)*facet);
  vec2 displaced=facet*.006+vec2(mottled*.17,outcrop*.66);
  float cracks=noise(displaced)+.53*noise(displaced.yx*3.52);
  float remote=smoothstep(27.,134.,dist);
  grit=mix(grit,.202+.44*cracks,remote);
  mottled=mix(mottled,outcrop*.62+cracks*.26,remote*.72);
#endif
#ifdef LAKE
  // 湖床在水下不使用草地、山岩三平面或雪线。深水里仍投射角色阴影。
  if(p.y<-.15){
    if(eye.y<0.&&dist>57.){
      frag=vec4(lakeFog(normalize(p-eye)),1.);
      return;
    }
    vec2 uv=p.xz+vec2(p.y*.34);
    vec3 bed=mix(texture(pathTex,uv*.312).rgb*vec3(1.24,1.268,1.14),
      texture(crag,uv*.587).rgb*vec3(1.12,1.31,1.37),
      smoothstep(.39,.81,mask.r+.18*(grit-.5)));
    bed*=mix(vec3(.54,.87,.67),vec3(1.14,1.063,.948),mottled*.76+grit*.24);
    float shade=visibility(p,normal);
    frag=vec4(illuminate(bed,normal,p,mask.g*(.908+.13*mottled),shade*mix(.34,1.,mask.g),0.),1.);
    return;
  }
#endif
  float pattern=noise(p.xz*.0039);
  float h=p.y+(grit-.5)*3.+(mottled-.5)*7.;
  float cliff=max(smoothstep(.15,.56,1.-normal.y+(grit-.5)*.14),smoothstep(72.,138.,h+pattern*15.));
  float snowline=118.+(pattern-.5)*53.+(mottled-.5)*23.+(grit-.5)*16.;
  if(plateau>.5){
    // 陡壁裸露岩层，峰顶保留较平的草地。高空时压低重复的细碎噪声。
    float farView=smoothstep(74.,280.,dist);
    h=mix(h,p.y+(pattern-.5)*11.,farView);
    snowline=224.+(pattern-.5)*63.+(mottled-.5)*15.;
    cliff=max(smoothstep(.094,.49,1.-normal.y+(grit-.5)*.17),smoothstep(123.,192.,h+pattern*17.));
  }
#ifdef FROST
  snowline=32.+(pattern-.5)*37.+(mottled-.5)*16.+(grit-.5)*9.;
  cliff=max(cliff,smoothstep(14.,39.,h+(pattern-.3)*21.));
#endif
#if defined(KARST) || defined(PILLARS) || defined(OASIS)
  snowline=2000.;
  cliff=smoothstep(.078,.58,1.-normal.y+(mottled-.48)*.27);
#elif defined(TIBET)
  snowline=229.+(pattern-.5)*61.+(mottled-.5)*26.;
  cliff=max(smoothstep(.06,.49,1.-normal.y), smoothstep(168.,222.,h+pattern*17.));
#elif defined(ALTAI)
  snowline+=131.;
  cliff=max(smoothstep(.14,.48,1.-normal.y),smoothstep(186.,235.,h));
#endif
  float ice=smoothstep(snowline-6.,snowline+12.,h)*
    smoothstep(.27,.655,normal.y+(grit-.5)*.34+(h-150.)*.0012);
  vec3 albedo=vec3(.0),bump=vec3(.0);
  if(cliff<.999){
    vec2 field=p.xz;
    vec3 meadow=texture(grass,field*.294).rgb;
    vec3 large=texture(grass,mat2(.044,.073,-.073,.044)*field).rgb;
    meadow=mix(meadow,large,.22+.42*smoothstep(32.,140.,dist));
    vec3 green=mix(vec3(.676,1.057,.738),vec3(1.169,1.172,.743),mottled*.51+pattern*.49);
    meadow*=green*mix(.9,1.135,grit);
    if(plateau>.5){
      float dry=smoothstep(7.,73.,h+(pattern-.5)*31.);
      meadow*=mix(vec3(.85,.942,.941),vec3(1.53,1.111,.814),dry*.73+.24*pattern);
    }
#ifdef FROST
    meadow=mix(meadow*vec3(1.32,1.053,.92),vec3(.82,.899,.95),ice);
#endif
    if(autumn>.5)meadow*=mix(vec3(1.46,1.031,.773),vec3(1.12,.99,.862),mottled);
#ifdef TIBET
    float ochre=smoothstep(.27,.8,pattern*.71+mottled*.29);
    meadow=mix(meadow,vec3(.62,.56,.35)*(.54+.49*cracks+.19*pattern),remote*.83);
    meadow=mix(meadow*vec3(1.24,1.04,.824),vec3(.659,.449,.263)*(.73+.43*grit),.18+.52*ochre);
#elif defined(ALTAI)
    meadow*=vec3(1.27,1.047,.654);
#elif defined(KARST) || defined(PILLARS)
    meadow*=vec3(.69,.944,.83);
#endif
    float trail=smoothstep(.11,.81,mask.r+(grit-.53)*.41);
    vec3 dirt=texture(pathTex,field*.222).rgb;
    vec3 beach=dirt*vec3(1.055,1.048,1.011);
    float flood=1.-smoothstep(.38,1.48,p.y+(grit-.48)*.87);
    albedo=mix(meadow,dirt*vec3(.86,.825,.768),trail);
    albedo=mix(albedo,beach,flood);
    albedo=mix(albedo,albedo*vec3(.83,.766,.743),mask.a);
    vec2 g=texture(noiseTex,p.xz*.13).rg-.5;
    normal=normalize(normal+vec3(g.x,0.,g.y)*.36*(1.-smoothstep(10.,50.,dist)));
  }
  if(cliff>.001){
    // 远山用多尺度的坡面和岩层着色，避免近景法线纹理在山脊上形成棋盘格。
    vec3 gray=vec3(.37,.367,.35);
    if(plateau<.5||dist<162.)gray=stone(p,normal,bump);
    vec2 fault=vec2(p.x+p.z*.7531,p.y*.875+p.z*.11)*.018;
    vec3 strata=texture(crag,fault).rgb;
    strata=mix(strata,texture(crag,fault*.184).rgb,smoothstep(115.,580.,dist)*.88);
    gray*=mix(vec3(.77),strata*vec3(2.83,3.04,3.57)+.247,.59);
    gray*=mix(.77,1.17,grit);
    if(plateau>.5){
      float bed=p.y*.092+pattern*1.43+p.x*.0034-.0047*p.z;
      vec2 plane=vec2(p.x+p.z*.43,p.y+7.55*mottled);
      vec3 detail=texture(crag,plane*.023+vec2(pattern,grit*.027)).rgb;
      float seam=noise(vec2(bed*.094,p.x*.00107+p.z*.00124));
      vec3 sandstone=mix(vec3(.41,.234,.178),vec3(.779,.613,.438),smoothstep(.1,.87,seam));
      sandstone=mix(sandstone,vec3(.432,.401,.364),smoothstep(130.,235.,h));
      sandstone*=.682+.39*pattern+.29*mottled;
      sandstone*=clamp(detail.g*1.73+.56,.76,1.43);
      gray=mix(gray*vec3(1.41,1.02,.83),sandstone,.38+.54*smoothstep(24.,157.,dist));
    }
#ifdef KARST
    float ribs=noise(vec2((p.x+p.z*.61)*.035,p.y*.003));
    float plantCover=smoothstep(.18,.62, normal.y*.51+mottled*.46+pattern*.51-.28*ribs);
    gray=mix(gray*vec3(1.4,1.47,1.38)*(.7+.54*ribs),vec3(.159,.283,.137)*(.66+mottled*.48),plantCover);
#elif defined(PILLARS)
    float seam=noise(vec2(p.y*.011+pattern*.085+outcrop*.18,p.z*.007+p.x*.0036));
    float ribs=noise(vec2((p.x+p.z*.65)*.013+outcrop*.18,p.y*.0025+pattern*.22));
    ribs=.45*ribs+.49*noise(displaced*vec2(1.76,.78)+vec2(outcrop,0.));
    vec3 clay=mix(vec3(.376,.221,.151),vec3(.799,.649,.461),.34*mottled+.66*pattern);
    gray=mix(gray,clay,.51+.35*smoothstep(50.,216.,dist))*(.11+.74*ribs+.35*seam+.31*cracks);
    gray=mix(gray, vec3(.143,.244,.129), smoothstep(.21,.72,normal.y+(ribs-.5)*.62+(seam-.5)*.34+(cracks-.7)*.78));
#elif defined(TIBET)
    vec3 alpine=mix(vec3(.278,.261,.289),vec3(.594,.428,.259),smoothstep(.12,.79,pattern));
    gray=mix(gray*vec3(1.24,1.07,.92),alpine*(.68+.64*mottled),.76*smoothstep(68.,296.,dist));
#endif
    float snowTex=mix(texture(snow,p.xz*.14).r,.62+(pattern-.5)*.296+(mottled-.5)*.13,smoothstep(22.,215.,dist));
    vec3 white=vec3(.92,.973,1.032)*(.62+snowTex*.58);
#ifdef FROST
    white=vec3(.774,.816,.894)*(.54+snowTex*.57+(grit-.5)*.11);
#endif
    normal=normalize(normal+bump*(.81-.52*ice)*cliff*(1.-.99*smoothstep(63.,340.,dist)));
    albedo=mix(albedo,mix(gray,white,ice),cliff);
  }
#ifdef LAKE
  if(p.y<.65){
    vec2 sandUV=p.xz+vec2(p.y*.34);
    vec3 sand=texture(pathTex,sandUV*.312).rgb;
    vec3 pebble=texture(crag,sandUV*.587).rgb;
    float damper=mask.r+.18*(grit-.5);
    vec3 bed=mix(sand*vec3(1.24,1.268,1.14),pebble*vec3(1.12,1.31,1.37),
      smoothstep(.39,.81,damper));
    bed*=mix(vec3(.54,.87,.67),vec3(1.14,1.063,.948),mottled*.76+grit*.24);
    albedo=mix(albedo,bed,(1.-cliff*.76)*(1.-smoothstep(-.15,.65,p.y)));
  }
#endif
#ifdef OASIS
  // 风成细纹沿沙丘的等高线偏转，远处逐渐隐去，避免细条纹闪烁。
  float ripple=sin(21.*(p.x*.347+p.z*.941)+noise(p.xz*.046)*13.+p.y*.68);
  float smallRipple=ripple*(1.-smoothstep(3.,19.,dist));
  float dune=.61+.25*pattern+.12*mottled+.064*grit+.035*smallRipple;
  float trail=smoothstep(.15,.76,mask.r)*(1.-smoothstep(45.,163.,dist));
  float dry=smoothstep(.2,3.8,p.y+(pattern-.5)*.95);
  vec3 sand=mix(vec3(.695,.416,.202),vec3(1.026,.714,.373),dune)*(.99-trail*.115);
  sand*=mix(vec3(.75,.627,.61),vec3(1.03,1.04,1.02),smoothstep(-.39,.32,-normal.x+.21*normal.z));
  float oasis=(1.-smoothstep(3.2,4.35,p.y))*smoothstep(.34,.74,pattern+.18*mottled);
  albedo=mix(sand, albedo, max(.29*(1.-dry),oasis*.7));
  normal=normalize(n+vec3(.017*smallRipple,0.,.024*smallRipple));
#endif
  float shade=visibility(p,normalize(n));
#ifdef TRIP_PARTY
  float foot=0.;
  if (dot(p-eye,p-eye)<4900.) {
    float nearest=30.;
    for(int j=0;j<6;j++){
      if(float(j)>=footCount)break;
      vec3 d=p-footprints[j].xyz;
      nearest=min(nearest,5.75*dot(d.xz,d.xz)+abs(d.y)*2.8);
    }
    foot=exp(-nearest);
  }
#else
  float foot=exp(-dot(p.xz-contact.xz,p.xz-contact.xz)*6.5-abs(p.y-contact.y)*2.8)*contact.w;
#endif
  float ao=mask.g*(.908+.13*mottled)*(1.-.53*foot);
  shade*=mix(.34,1.,mask.g)*(1.-foot*.55);
  vec3 color=illuminate(albedo,normal,p,ao,shade,0.);
  float wet=1.-smoothstep(-.15,.25,p.y);
#ifndef LAKE
  color=mix(color,color*vec3(.55,.71,.736),wet);
#endif
  frag=vec4(color,1.);
}
`;

const depth = `
out vec4 frag;
vec4 packDepth(){
  float d=gl_FragCoord.z;
  return vec4(floor(d*255.)/255.,fract(d*255.),0.,1.);
}
`;
export const shadowF = head + depth + `void main(){frag=packDepth();}`;

export const waterV =
  head +
  `
layout(location=0)in vec2 corner;
uniform mat4 vp, reflectedVP;
out vec3 p;
out vec4 screen;
void main(){
  p=vec3(corner.x,.0,corner.y);
  screen=reflectedVP*vec4(p,1.);
  gl_Position=vp*vec4(p,1.);
}
`;
export const waterF =
  head +
  scene +
  light +
  `
in vec3 p;
in vec4 screen;
uniform sampler2D image;
uniform float mirrorArea;
uniform vec4 wake;
out vec4 frag;
void main(){
  vec3 d=normalize(eye-p);
  float dist=distance(eye,p),t=time;
  vec2 a=texture(noiseTex,p.xz*vec2(.092,.152)+t*vec2(.031,.007)).rg-.5;
  vec2 b=texture(noiseTex,p.zx*vec2(.18,.23)+t*vec2(-.014,.038)).rg-.5;
  vec2 c=texture(noiseTex,p.xz*vec2(.019,.087)+t*vec2(.006,-.011)).rg-.5;
  vec2 wave=a*.081+b*.052+c*.078;
  float r=length(p.xz-wake.xy);
  wave+=wake.w*normalize(p.xz-wake.xy+.001)*sin(r*13.-time*7.)*.057*exp(-r*.67);
#if defined(KARST) || defined(OASIS)
  wave*=.39;
#endif
  vec3 n=normalize(vec3(wave.x,1.,wave.y));
  float fresnel=.122+.851*pow(1.-sat(dot(n,d)),3.);
  vec2 uv=(screen.xy/max(.0001,screen.w))*.5+.5;
  vec2 offset=wave*(.47+.24*sat(15./dist));
  vec2 edge=.5/vec2(textureSize(image,0));
  vec2 coord=clamp(uv+offset,vec2(.001),vec2(.999))*mirrorArea;
  vec3 reflected=texture(image,clamp(coord,edge,vec2(mirrorArea)-edge)).rgb;
  float depth=max(0.,(.502-texture(map,mapUV(p.xz)).b)*15.94);
  float clarity=(1.-exp(-depth*.7));
  float glint=pow(sat(dot(reflect(-d,n),sun)),540.);
  vec3 lake=mix(vec3(.262,.563,.481),vec3(.038,.292,.32),clarity);
  lake*=.68+.38*visibility(p,vec3(0.,1.,0.))+.096*noise(p.xz*.061);
#ifdef TIBET
  lake=mix(vec3(.14,.871,.817),vec3(.014,.498,.675),1.-exp(-depth*.36));
  lake=mix(lake,vec3(.0,.29,.617),smoothstep(253.,846.,dist));
  fresnel*=.47;
#elif defined(ALTAI)
  lake=mix(vec3(.261,.742,.604),vec3(.018,.403,.468),clarity);
  fresnel*=.61;
#elif defined(OASIS)
  lake=mix(vec3(.317,.74,.61),vec3(.01,.349,.35),clarity);
  fresnel*=.34;
#elif defined(KARST)
  lake=mix(vec3(.247,.636,.496),vec3(.053,.317,.233),clarity);
  fresnel=fresnel*.71+.107;
#else
  lake=mix(lake,vec3(.072,.239,.30),smoothstep(28.,177.,dist));
#endif
#ifdef TWILIGHT
  lake*=dayTone(vec3(1.),vec3(.773,.594,.562),vec3(.176,.29,.396),vec3(.964,.764,.829));
#endif
  vec3 color=mix(atmosphere(lake,p),reflected,fresnel);
  color+=vec3(1.,.88,.68)*glint*1.58;
  float foam=1.-smoothstep(.0,.14,depth+.037*sin(2.7*time+noise(p.xz*.042)*19.));
  color=mix(color,vec3(.816,.984,.971),foam*(.06+.33*noise(p.xz*.26)));
#ifdef LAKE
  float alpha=mix(.064,1.,smoothstep(.0,.97,fresnel+.15*foam+.68*smoothstep(4.,38.,dist)+glint));
#ifdef FROST
  alpha=max(alpha,smoothstep(11.,39.,dist));
#endif
  frag=vec4(color,alpha);
#else
  frag=vec4(color,1.);
#endif
}
`;

export const plantV =
  head +
  `
layout(location=0)in vec3 root;
layout(location=1)in vec3 offset;
layout(location=2)in vec2 tex;
layout(location=3)in vec4 props;
uniform mat4 vp;
uniform vec3 visitor;
uniform float range, time, mirror, plateau;
out vec3 p;
out vec3 local;
out vec2 uv;
out vec4 info;
out float density;
void main(){
  info=props; uv=tex;local=offset;
  float type=props.x;
  float d=plateau>.5?distance(root,visitor):distance(root.xz,visitor.xz);
  float wind=sin(time*1.7+root.x*.51+root.z*.34)+.5*sin(time*2.42+root.z*1.34);
  vec3 delta=offset;
  density=1.;
  if(type<.5){
    vec2 axis=normalize(vec2(visitor.z-root.z,root.x-visitor.x)+.0001);
    delta.xz=axis*offset.x;
    density=mirror>.5?1.:smoothstep(range-10.,range-1.,d);
    delta.x+=wind*.004*offset.y;
  }else if(type<1.5){
    density=1.-smoothstep(range-6.,range+1.,d);
    delta.x+=wind*.004*offset.y;
  }else if(type<2.5){
    density=1.-smoothstep(range*.59,range*.99,d);
    delta.y*=density;
    delta.x+=wind*.088*delta.y;
    delta.z+=sin(root.x+time)*.035*delta.y;
  }else density=1.-smoothstep(range-4.,range,d);
#ifdef GROVE
  if(type>2.5){
    delta.x+=wind*.004*offset.y;
    density=1.-smoothstep(range-6.,range+1.,d);
  }
#endif
  p=root+delta;
  gl_Position=density<.005?vec4(2.,2.,2.,1.):vp*vec4(p,1.);
}
`;
const plant = `
in vec3 p,local;
in vec2 uv;
in vec4 info;
in float density;
uniform sampler2D trees,needle,needleAlpha,flora,bark;
#ifdef GROVE
uniform sampler2D fronds;
#endif
uniform float broadleaf;
vec3 sampleLeaf(){
  if(info.x<.5){
    vec4 t=texture(trees,uv);
    if(t.a*density<mix(.265,.51,broadleaf))discard;
    return t.rgb;
  }
  if(info.x<1.5){
#ifdef GROVE
    vec4 t=texture(fronds,uv,-1.12);
    vec2 footprint=fwidth(uv);
    float fade=1.-smoothstep(.11,.31,max(footprint.x,footprint.y));
    if(t.a*density*fade<.29)discard;
    return mix(t.rgb,vec3(dot(t.rgb,vec3(.43,.467,.103))),uv.y<.5?.19:.071);
#else
    if(broadleaf>.5){
      vec4 t=texture(trees,uv);
      if(t.a*density<.548)discard;
#if defined(KARST) || defined(OASIS)
      if(abs(uv.x-.5)<.024)discard;
#endif
      return t.rgb;
    }
    if(texture(needleAlpha,uv).r*density<.228)discard;
    return texture(needle,uv).rgb;
#endif
  }
  if(info.x<2.5){
#ifdef VISTA
    vec4 t=texture(flora,uv,-2.13);
    if(t.a<.491)discard;
#else
    vec4 t=texture(flora,uv);
    if(t.a<.311)discard;
#endif
    return t.rgb;
  }
  if(density<.235)discard;
  vec3 wood=texture(bark,uv).rgb;
#ifdef GROVE
  if(info.x>3.5){
    float node=fract(local.y*2.59+info.y*8.);
    float band=smoothstep(.012,.041,abs(node-.053));
    vec3 cane=mix(vec3(.235,.293,.137),vec3(.451,.456,.19),.5+.5*sin(info.y*14.2+local.y*.24));
    return cane*(.71+.97*wood.g+.061*cos(uv.x*36.))*(.71+.29*band+.214*smoothstep(.955,1.,node));
  }
  return mix(wood,vec3(.473,.44,.37),.266);
#else
  return mix(wood,mix(vec3(.77,.732,.644),wood,smoothstep(.26,.57,wood.r)),broadleaf);
#endif
}
`;
export const plantShadowF =
  head +
  plant +
  depth +
  `
void main(){sampleLeaf();frag=packDepth();}
`;
export const plantF =
  head +
  scene +
  light +
  plant +
  `
out vec4 frag;
void main(){
  if(mirror>.5&&p.y<-.1) discard;
  vec3 color=sampleLeaf()*info.y;
  float f=local.y/info.z;
#ifdef ALTAI
  if(info.x<1.5){
    float yellow=smoothstep(.396,.701,noise((p.xz-local.xz)*.0045)+.421*(info.y-.91));
    color=mix(color, vec3(.981,.576,.121)*(.181+color.g*1.34),yellow);
  }
#elif defined(TIBET)
  if(info.x>1.5&&info.x<2.5)color*=vec3(1.29,1.,.693);
#elif defined(KARST)
  if(info.x<1.5)color*=vec3(.686,.94,.814);
#endif
#ifdef FROST
  if(info.x<1.5){
    float frost=smoothstep(12.,62.,p.y)*smoothstep(.49,.82,f+.14*color.g);
    color=mix(color*vec3(.86,.92,1.),vec3(.83,.91,.99),.74*frost);
  }
  else if(info.x<2.5) color*=vec3(1.31,1.066,.88);
#endif
  vec3 n;
  float back=.0,ao=1.;
  if(info.x<.5){
    vec2 right=normalize(vec2(eye.z-p.z,p.x-eye.x)+.001);
    vec2 a=right*local.x/info.z*4.2;
    n=normalize(vec3(a.x,.55,a.y)+normalize(eye-p)*.54);
    color*=vec3(.793,.928,.982)*(.72+.39*f);
    back=.14;ao=.73+.27*f;
  }else if(info.x<1.5){
    n=normalize(vec3(local.x,.23*info.z,local.z));
    color*=vec3(.819,.955,.991)*(.81+.18*f);
    ao=.7+.23*smoothstep(.0,.126,length(local.xz)/info.z);
    back=.12;
  }else if(info.x<2.5){
    n=normalize(vec3(local.x*.84,info.z,local.z*.84));
    color*=mix(vec3(.51,.708,.737),vec3(.825,.933,.856),sat(f*1.4));
#ifdef VISTA
    float leaf=1.-step(.5,info.w);
    color=mix(color,mix(color,vec3(dot(color,vec3(.31,.54,.15))),.397),.86);
    color*=mix(vec3(.977,.862,.842),vec3(.756,.722,.637),leaf);
#ifdef TIBET
    color*=vec3(1.27,1.01,.83);
#elif defined(ALTAI)
    color*=vec3(1.427,1.011,.74);
#elif defined(KARST) || defined(PILLARS)
    color*=vec3(.77,.88,.921);
#endif
#else
    if(autumn>.5)color*=vec3(1.52,1.04,.81);
#endif
    ao=.41+.58*smoothstep(.0,.68,f);back=.119;
  }else{
    n=normalize(vec3(local.x,.008,local.z));
    color*=vec3(.833,.877,.91);
    ao=.8;back=.0;
  }
#ifdef GROVE
  if(info.x>2.5){
    float a=uv.x*6.283185;
    n=normalize(mix(vec3(cos(a),.09,sin(a)),n,.46*info.w));
    ao=.65+.26*smoothstep(.0,.13,f);back=.041;
  }else if(info.x>.5&&info.x<1.5){
    float cover=1.-smoothstep(.24,.946,f);
    color*=vec3(1.175,.916,1.026);
    back=.126+.14*sat(-dot(n,sun));ao=1.-.22*cover;
  }
#endif
  float shade=visibility(p,n);
#ifdef VISTA
  shade*=mix(.165,1.,texture(map,mapUV(p.xz)).a);
#endif
  frag=vec4(illuminate(color,n,p,ao,shade,back),1.);
}
`;

export const figureV =
  head +
  `
layout(location=0)in vec3 position;
layout(location=1)in vec3 normal;
layout(location=2)in vec3 albedo;
layout(location=3)in vec2 prop;
uniform mat4 bones[24],vp;
out vec3 p,n,base,coord;
flat out float material;
void main(){
  mat4 m=bones[int(prop.y+.1)];
  p=(m*vec4(position,1.)).xyz;
  n=mat3(m)*normal;
  coord=position;
  material=prop.x;
  base=albedo;
  gl_Position=vp*vec4(p,1.);
}
`;
export const figureF =
  head +
  scene +
  light +
  rock +
  `
in vec3 p,n,base,coord;
flat in float material;
uniform sampler2D bark,coat;
uniform float useCoat;
#ifdef TWILIGHT
uniform float marked;
#endif
out vec4 frag;
void main(){
  if(mirror>.5&&p.y<-.01)discard;
#ifdef LAKE
  if(eye.y<0. && mirror<.5 && p.y>0.)discard;
#endif
  vec3 normal=normalize(n);
  vec3 toward=normalize(eye-p);
  float f=sat(dot(normal,toward));
  float rim=pow(1.-f,3.);
  float ao=1.;
  vec3 color=base;
  int k=int(material+.5);
  float gloss=.035;
  float spec=32.;
#ifdef FROST
  // 躯干环纹以脊线为中线铺开，斑点绑定骨骼局部坐标，转头与腾跃时随皮毛一起运动。
  int pelage=k;
  if(k==16||k==17)k=6;
#endif
  if(k>=1&&k<=6){
    vec2 cloth=vec2(coord.x+coord.z*.72,coord.y+coord.z*.26);
    vec4 detail=texture(noiseTex,cloth*vec2(4.1,1.7));
    float weave=detail.a-.5;
    normal=normalize(normal+vec3(detail.r-.5,detail.g-.5,detail.b-.5)*(k==1?.165:.095));
    color*=.938+.127*detail.b+.185*weave;
    if(k==1)gloss=.103;
    if(k==2)gloss=.016;
    if(k==3)gloss=.083;
    if(k==4){gloss=.63;spec=74.;}
    if(k==5){gloss=.86;spec=122.;}
    if(k==6){
      vec3 fur=texture(noiseTex,cloth*vec2(4.,.411)).rgb;
      color*=.82+.37*fur.b;
      if(useCoat>.5){
        vec2 uv=vec2(coord.x+coord.y*.67,coord.z-coord.y*.54)*2.12;
        vec3 fibre=texture(coat,uv).rgb;
        color*=.54+.89*fibre;
        normal=normalize(normal+vec3(fibre.r-.51,fibre.b-.47,fibre.g-.49)*.27);
      }
#ifdef FROST
      if(pelage==16||pelage==17){
        bool ring=pelage==16;
        vec2 st=ring?vec2(coord.z*9.2,atan(coord.x,coord.y-.635)*1.91)
                    :vec2(coord.x+coord.z*.71,coord.y-coord.z*.54)*18.;
        st+=vec2(.14*sin(st.y*2.3),.15*sin(st.x*2.7))+.127*(fur.rg-.5);
        st.x+=.5*mod(floor(st.y),2.);
        vec2 grain=texture(noiseTex,(floor(st)+.5)/256.).rg;
        vec2 cell=fract(st)-.5+(grain-.5)*.18;
        float d=length(cell*vec2(.96,1.12));
        float mark=1.-smoothstep(.26,.39,d+.095*(grain.y-.58));
        if(ring)mark*=.24+.76*smoothstep(.065,.24,d+.159*(fur.x-.44));
        color=mix(color,vec3(.072,.068,.077),.93*mark);
      }
#endif
      gloss=.056;
    }
  }else if(k==7){
    vec2 st=abs(normal.y)>.72?p.xz:p.xy+vec2(p.z,0.);
    color*=texture(bark,st*.445).rgb*1.62+.314;
  }else if(k==8){
    vec3 rough;
    color*=stone(2.*p,normal,rough);
    normal=normalize(normal+rough*.71);
    ao=smoothstep(-.81,.33,normal.y)*.49+.51;
#ifdef LAKE
  }else if(k==18||k==19){
    if(k==18){
      float z=coord.z, y=coord.y;
      vec3 ivory=vec3(.88,.929,.921);
      float jaw=1.-smoothstep(-.004,.014,y+.21+.065*(z+2.54));
      float chin=1.-smoothstep(-2.36,-1.77,z);
      float ventral=1.-smoothstep(-.039,.013,y+.485-.183*sin(z*1.79-.78));
      float flank=length(vec2((z-.962)*1.34,(y+.471-.47*(z-.92))*6.3));
      float belly=mix(max(ventral,1.-smoothstep(.88,1.1,flank)),jaw,chin);
      float eyeMark=length(vec2((z+1.873)*2.68,(y-.156+.05*(z+1.82))*7.1));
      float saddle=length(vec2((z-.801+.64*(y-.322))*1.79,(y-.378)*3.84));
      color=mix(color,vec3(.42,.51,.575),(1.-smoothstep(.61,1.01,saddle))*smoothstep(.22,.33,z));
      color=mix(color,ivory,max(belly,1.-smoothstep(.922,1.01,eyeMark)));
    }
    gloss=.51;spec=64.;
    color+=.015*texture(noiseTex,coord.xz*vec2(.53,.141)).rgb;
  }else if(k==14){
    // 鱼鳞沿身体环向错列。用视线夹角调出虹彩，保留背部深色斑纹。
    vec2 scales=vec2(coord.z*34.,atan(normal.y,abs(normal.x)+.001)*4.6);
    scales.y+=.5*mod(floor(scales.x),2.);
    float spot=pow(max(0.,1.-length(fract(scales)-.5)),4.);
    color=mix(color,color*vec3(.89,1.11,1.13),rim);
    color+=spot*.117;
    gloss=.54;spec=47.;
  }else if(k==15){
    if(dot(normal,toward)<0.)normal=-normal;
    gloss=.134;spec=38.;
#endif
  }else if(k==13){
    // 飞羽两侧都可见。纹路沿飞羽向外展开，掠过光源时边缘略透光。
    if(dot(normal,toward)<0.)normal=-normal;
    vec2 strand=vec2((abs(coord.x)+coord.z*.44)*14.3,(coord.z-abs(coord.x)*.38)*.72);
    vec3 fibre=texture(noiseTex,strand).rgb;
    color*=.904+.205*fibre.g+.056*(fibre.r-.5);
    gloss=.073;
    ao=clamp(.94+normal.y*.129,.64,1.);
  }
  float shade=visibility(p,normal);
#ifdef VISTA
  shade*=mix(.21,1.,texture(map,mapUV(p.xz)).a);
#endif
  vec3 lit=illuminate(color,normal,p,ao,shade,0.);
  float specular=pow(sat(dot(normal,normalize(toward+sun))),spec)*shade;
  lit+=gloss*(specular*vec3(1.,.903,.801)+rim*vec3(.151,.236,.299));
#ifdef LAKE
  if(k==6){
    float film=.15*pow(sat(dot(normal,normalize(toward+sun))),22.)+.04*rim;
    lit+=vec3(.734,.902,.949)*film;
  }
#endif
  if(k==5||k==9){
    vec3 reflection=sky(reflect(-toward,normal));
    lit=mix(lit,reflection*(.68+.29*rim),.49);
  }
  if(k==10)lit+=base*.57;
  if(k==11||k==12){
    float m=noise(vec2(p.z*.37,p.y*.056+time*.381));
    float h=noise(vec2(p.z*.81,p.y*.24+time*1.36));
#ifdef VISTA
    // 溪水沿 x 轴出谷。水花集中在落水处，细波随水流带向下游。
    float splash=exp(-.391*max(.0,p.x+225.));
    vec2 st=vec2((p.x-time*2.26)*.187,p.z*.153);
    vec4 flow=texture(noiseTex,st);
    vec4 fine=texture(noiseTex,st*2.316+flow.b*.191+time*vec2(.10,.052));
    vec2 slope=flow.rg+fine.gr*.47-.735;
    vec3 ripple=normalize(vec3(slope.x*.33,1.,slope.y*.25));
    float foam=smoothstep(.53,.734,.53*flow.b+.286*fine.b+.156*m+.636*splash);
    foam=mix(foam,.774+.199*fine.b,k==12?.94:.57*splash);
    float viewAngle=1.-sat(dot(ripple,toward));
    vec3 reflected=sky(reflect(-toward,ripple));
    vec3 pool=mix(vec3(.053,.175,.167),vec3(.153,.347,.371),flow.b);
    pool+=reflected*(.077+.31*pow(viewAngle,4.))+.096*(fine.b-.43);
    lit=mix(pool,vec3(.802,.929,.991)*(.861+.223*fine.b),foam);
    lit*=.854+.164*shade;
#else
    lit=mix(vec3(.276,.656,.711),vec3(.957,.992,1.),k==12?.96:sat(m*.78+h*.56));
#endif
    lit=atmosphere(lit,p);
  }
#ifdef TWILIGHT
  // 夜间在羽缘和毛尖保留天光，深色背影离开岩壁时也能辨识。
  if(k!=0)lit+=tint.y*vec3(.096,.154,.239)*(.13+.72*rim+.19*max(normal.y,0.));
  if(marked>.5){
    float pattern=noise(coord.xz*2.76+coord.y*.62);
    float blaze=smoothstep(.49,.63,pattern);
    lit=mix(lit,vec3(.978,.715,.329),blaze*.58);
    lit+=vec3(1.,.763,.483)*(.094+.43*rim);
  }
#endif
  frag=vec4(lit,1.);
}
`;
