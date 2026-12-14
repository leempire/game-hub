// 雾岭的六处缩景。贴图坐标锚定在世界空间中，照相和倒影使用同一组岩层、雪线和林带。
import { head, scene, light, rock } from './shaders';

import { ridgeShift } from './strata';

export const bedrockV =
  head +
  ridgeShift +
  `
layout(location=0)in vec3 position;
layout(location=1)in vec3 normal;
layout(location=2)in vec2 lightLevel;
layout(location=3)in float delta;
uniform mat4 vp;
out vec2 insolation;
out vec3 p,n;
void main(){
  p=position+sculpture(position,delta);
  n=normal;
  insolation=lightLevel;
#ifdef OASIS
  if(delta>0.){
    vec2 slope=(mod(floor(delta/vec2(65536.,1.)),256.)-128.)/72.;
    float blend=smoothstep(140.,342.,distance(position,observer));
    n=mix(normal,normalize(vec3(slope.x,1.,slope.y)),blend);
    // 沟槽两端柔和保留原地形的遮阴。过渡区避开旧沟壁的锯齿投影。
    float side=abs(position.x);
    float offset=abs(side-151.*sqrt(max(0.,(position.z+61.)/115.)));
    float shoulder=smoothstep(116.,165.,side)*(1.-smoothstep(52.,99.,offset));
    float amount=shoulder*smoothstep(66.,151.,position.z)*(1.-smoothstep(464.,576.,position.z));
    insolation=mix(lightLevel,vec2(.92,1.),blend*amount);
  }
#endif
  gl_Position=vp*vec4(p,1.);
}
`;

export const bedrockF =
  head +
  scene +
  light +
  rock +
  `
in vec3 p,n;
in vec2 insolation;
uniform sampler2D grass,pathTex,bedrock;
#ifdef TRIP_PARTY
uniform vec4 footprints[6];
uniform float footCount;
#else
uniform vec4 contact;
#endif
out vec4 frag;

// 针对近处的脚底接触阴影。多人相片使用快门一刻的队伍位置。
float contactShadow(){
#ifdef TRIP_PARTY
  float nearest=30.;
  if(dot(p-eye,p-eye)<4900.){
    for(int j=0;j<6;j++){
      if(float(j)>=footCount)break;
      vec3 d=p-footprints[j].xyz;
      nearest=min(nearest,5.75*dot(d.xz,d.xz)+abs(d.y)*2.8);
    }
  }
  return exp(-nearest);
#else
  return exp(-dot(p.xz-contact.xz,p.xz-contact.xz)*6.5-abs(p.y-contact.y)*2.8)*contact.w;
#endif
}

#ifndef OASIS
// 裸露岩面。大比例尺岩纹沿坡向作三平面投影，小比例尺凹凸只在近景求值。
// 低频错动使断裂面横跨若干单元，避免在弯曲的山脊上出现一整排重复纹路。
vec3 outcrop(vec3 normal,float scale,float shift,float seam){
  vec3 w=normal*normal;
  w*=w;
  w/=max(.001,w.x+w.y+w.z);
  vec3 u=p/scale+vec3(.131*shift,.146*seam,.132*seam);
#if defined(KARST) || defined(PILLARS)
  vec2 x=vec2(u.z+.038*u.y,-u.y+.058*u.z);
  vec2 z=vec2(u.x-.033*u.y,-u.y+.044*u.x);
#else
  vec2 x=vec2(u.z-.24*u.y,-u.y-u.z*.27);
  vec2 z=vec2(u.x+.19*u.y,-u.y+u.x*.31);
#endif
  vec3 a=texture(bedrock,x,-.76).rgb;
  vec3 b=texture(bedrock,u.xz+u.y*vec2(.37,.17),-.62).rgb;
  vec3 c=texture(bedrock,z,-.76).rgb;
  vec3 face=a*w.x+b*w.y+c*w.z;
  float v=texture(bedrock,(x+z*vec2(.816,.42))*vec2(.439,.586),-.51).g;
  return clamp((face-.417)*1.39+.37+(v-.42)*.45,.047,.97);
}
#endif

void main(){
#ifndef LAND_OPAQUE
  if(mirror>.5&&p.y<-.07)discard;
#endif
  vec3 normal=normalize(n);
  float dist=distance(p,eye);
  vec4 mask=texture(map,mapUV(p.xz));
#ifndef OASIS
  vec3 faceNormal=normalize(cross(dFdx(p),dFdy(p)));
  faceNormal=dot(faceNormal,normal)<0.?-faceNormal:faceNormal;
  float extruded=smoothstep(16.,73.,dist)*smoothstep(3.,27.,p.y);
#if defined(PILLARS) || defined(KARST)
  normal=normalize(mix(normal,faceNormal,.54*extruded));
#else
  normal=normalize(mix(normal,faceNormal,.283*extruded));
#endif
#endif
  float outside=smoothstep(region.y-8.,region.y,max(abs(p.x),abs(p.z)));
  mask=mix(mask,vec4(.0,1.,1.,1.),outside);
  vec2 slope=p.xz+vec2(.381,-.51)*p.y;
  float drift=noise(slope*mat2(.00113,.00169,-.00169,.00113));
  float fold=noise(slope*.0057+drift*.12);
  float fleck=noise(slope*.027+fold*.027);
  vec4 grain=texture(noiseTex,p.xz*.083);
  float scatter=(drift-.5)*.59+(fold-.5)*.36+(fleck-.5)*.218;
  float farAway=smoothstep(21.,116.,dist);
  float low=1.-smoothstep(.187,.98,p.y+(fleck-.48)*.8+(grain.b-.5)*.64);
  float path=smoothstep(.18,.722,mask.r+(grain.b-.56)*.365+(fleck-.54)*.41);
  vec3 earth=texture(pathTex,p.xz*.282,-.61).rgb;
  vec3 base;
  float diffuse=insolation.y;
  float canopy=mask.g;
#ifdef OASIS
  // 迎风面的风纹有不同波长。用像素足迹淡出不可分辨的细纹。
  vec2 wind=vec2(.49,.872);
  float phase=dot(p.xz,wind)*27.4+p.y*7.31+fold*13.+fleck*19.+grain.b*4.3;
  float filterWidth=fwidth(phase);
  float ripples=sin(phase+.54*sin(phase))*(1.-smoothstep(.71,3.4,filterWidth));
  float stripes=sin(phase*.254+2.41*fleck)*(1.-smoothstep(1.,8.,filterWidth));
  vec3 grains=texture(bedrock,slope*.207,-.51).rgb;
  float ochre=smoothstep(.14,.89,.5+scatter+(grains.g-.72)*.34);
  // 沙脊上的斜向冲沟，阴阳面交界的沙纹尺度随距离变化。
  float fan=dot(p.xz,wind)*.857+.128*p.y+fold*9.5+fleck*4.14+drift*5.17;
  float band=sin(fan+.41*sin(fan))*(1.-smoothstep(1.2,3.,fwidth(fan)));
  float comb=.051*ripples+.028*stripes+.057*(grain.a-.5)+.009*band;
  vec3 sand=mix(vec3(.764,.529,.351),vec3(.914,.678,.434),ochre);
  sand*=.95+comb+.12*grains.g-path*.087*(1.-farAway);
  float breeze=noise(vec2(p.x*.004-p.z*.002,p.y*.005+p.z*.0021));
  sand*=mix(vec3(.814,.731,.761),vec3(1.06,1.047,1.012),smoothstep(-.19,.43,dot(normal,sun)));
  float slip=dot(normal,sun);
  float driftLine=dot(p.xz,wind)*.096+p.y*.063+2.6*drift+4.42*fold+.76*fleck;
  float ledges=smoothstep(.05,.934,sin(driftLine));
  sand*=1.-.143*ledges*smoothstep(5.,61.,p.y)*(1.-smoothstep(-.25,.8,slip));
  float shore=1.-smoothstep(1.19,5.32,p.y+scatter*5.6);
  float oasis=smoothstep(.198,.596,.366+scatter+(1.-canopy)*1.06);
  vec3 grove=mix(vec3(.683,.471,.296),vec3(.237,.293,.116),oasis);
  grove*=.54+.46*grains.g+.24*fleck;
  float green=max(oasis,1.-smoothstep(.1,2.1,p.y));
  base=mix(sand*(.919+.083*breeze),mix(grove,earth*vec3(1.36,1.13,.98),path),shore*(.41+.59*green));
  normal=normalize(normal+vec3(wind.x,0.,wind.y)*(.147*ripples+.047*stripes+.021*band)+
    vec3(grain.r-.5,.0,grain.g-.5)*.073);
#else
  vec3 bump=vec3(0.);
  float incline=1.-normal.y;
  float h=p.y+scatter*44.;
  vec3 turf=texture(grass,p.xz*.237,-.52).rgb;
  float cloud=texture(grass,slope*.0091,-.54).g;
  float roughness=(cloud-.362)*.98+scatter+.18*(grain.b-.5);
  vec3 moss;
  float cliff;
#if defined(KARST) || defined(PILLARS)
  vec3 wall=outcrop(normal,94.,drift,fold);
  // 山顶及水平层理上生长灌木，柱面保留冲刷的竖直节理。
  float crack=texture(bedrock,p.zy*.019+vec2(p.x*.024,-p.y*.011),-.4).g;
  float cover=roughness+(crack-.455)*.47;
  vec3 leaf=mix(vec3(.067,.152,.117),vec3(.246,.341,.142),smoothstep(-.257,.341,cover));
  leaf*=clamp(.39+1.07*wall.g+.397*crack,.386,1.42);
#ifdef KARST
  cliff=smoothstep(.24,.819,incline+cover*.49-(wall.g-.37)*.34);
  wall=mix(wall*vec3(1.056,1.164,1.24),leaf,smoothstep(-.47,.246,cover+.16*normal.y-.16));
  moss=mix(vec3(.19,.263,.149),leaf,smoothstep(4.,23.,h));
#else
  cliff=smoothstep(.128,.51,incline+cover*.33);
  wall*=vec3(1.02,.952,.885);
  float ledge=smoothstep(-.13,.26,normal.y+cover*.31+(crack-.4)*.32-.42);
  wall=mix(wall,leaf,.862*ledge);
  moss=mix(vec3(.17,.218,.114),leaf,smoothstep(1.,8.,h));
#endif
  moss*=.88+roughness*.43;
  vec3 face=wall;
#else
  float scale=mix(126.,233.,smoothstep(517.,1420.,length(p.xz)));
  vec3 wall=outcrop(normal,scale,drift,fold);
  float luma=dot(wall,vec3(.31,.55,.14));
  float cavity=luma-.384;
  float erosion=roughness+(luma-.47)*.46;
  float firn;
  vec3 face;
#ifdef TIBET
  cliff=max(smoothstep(.136,.526,incline+.16*erosion),smoothstep(155.,246.,h));
  vec3 iron=mix(vec3(.396,.302,.235),vec3(.723,.488,.299),smoothstep(-.243,.27,erosion));
  face=mix(wall*vec3(1.171,1.041,.954),iron*(.957+cavity*.746),.55);
  moss=mix(vec3(.334,.316,.141),vec3(.859,.631,.302),smoothstep(-.291,.207,erosion));
  moss*=.97+.89*cavity+.18*fold;
  firn=222.;
#elif defined(ALTAI)
  cliff=max(smoothstep(.151,.497,incline+.18*erosion),smoothstep(159.,233.,h));
  face=wall*vec3(.91,.967,1.03);
  moss=mix(vec3(.149,.171,.074),vec3(.71,.48,.184),smoothstep(-.27,.35,erosion));
  moss*=.87+.86*cavity;
  firn=291.;
#else
  cliff=max(smoothstep(.122,.475,incline+.175*erosion),smoothstep(62.,121.,h));
  face=wall*vec3(.929,.942,1.069);
  moss=mix(vec3(.082,.168,.089),vec3(.497,.521,.234),smoothstep(-.24,.368,erosion));
  moss*=.96+.847*cavity;
  firn=137.;
#endif
  // 落雪顺着沟壑向下，陡峭山壁和风蚀的凸面露出岩石。
  float line=(h-firn)+18.*roughness+39.*cavity;
  float slopeSnow=normal.y+.67*cavity+.17*(fleck-.48)+clamp(line*.00123,-.17,.256);
  float cover=smoothstep(-17.,21.,line+45.*cavity)*smoothstep(.423,.787,slopeSnow);
  vec3 frost=vec3(.867,.915,1.003)*(.98+.443*cavity+.14*roughness);
  face=mix(face,frost,cover);
  cliff=max(cliff,smoothstep(-.5,.08,line*.039));
#endif
  if(farAway<1.){
    vec3 closeUp=stone(p,normal,bump);
    face=mix(face,closeUp*(.764+wall*.711),.848*(1.-farAway));
  }
  // 山脚铺小尺度地被，路径从遮蔽图过渡到砂砾。
  vec3 grassColor=mix(moss,turf*vec3(.865,1.04,.807),.658*(1.-farAway));
  grassColor*=1.-.182*(1.-canopy);
  vec3 pathColor=mix(earth*vec3(.934,.872,.784),grassColor,.49*farAway);
  vec3 meadow=mix(grassColor,pathColor,path);
#ifdef KARST
  float bank=smoothstep(.269,.798,fleck+.237*(grain.b-.5));
  vec3 shingle=texture(pathTex,slope*.084,-1.32).rgb;
  float wild=smoothstep(.31,.76,p.y);
  meadow*=.683+.34*bank+.31*shingle;
  meadow=mix(shingle*vec3(1.09,.987,.777),meadow,wild);
#endif
#ifdef KARST
  meadow=mix(meadow,shingle*vec3(1.03,.966,.827),low*.83);
#else
  meadow=mix(meadow,earth*vec3(.88,.853,.792),low);
#endif
  base=mix(meadow,face,cliff);
  vec2 indent=grain.rg-.5;
  vec3 perturb=mix(vec3(indent.x,0.,indent.y)*.317,bump*.79,cliff);
  normal=normalize(normal+perturb*(1.-farAway));
#endif
  float foot=contactShadow();
  float ao=(.19+.81*insolation.x)*canopy*(1.-.56*foot);
  float shade=min(visibility(p,normalize(n)),diffuse)*(.22+.78*canopy)*(1.-foot*.48);
  float damp=1.-smoothstep(-.15,.29,p.y+(grain.b-.51)*.291);
  base*=mix(vec3(1.),vec3(.496,.637,.699),damp);
  frag=vec4(illuminate(max(base,vec3(.005)),normal,p,ao,shade,0.),1.);
}
`;
