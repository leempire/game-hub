// 仅用于雾岭。主视角、合影、倒影和相册共用同一套天气。
// 雾在世界坐标中沿视线采样。水下镜像机的眼高还原到水面以上。
export const weather = `
#ifdef VISTA
vec3 mistTone(vec3 d) {
  float glow=pow(sat(dot(sun,d)),5.);
#ifdef OASIS
  return mix(vec3(.977,.768,.626),vec3(1.08,.788,.469),glow);
#elif defined(PILLARS)
  return mix(vec3(.852,.891,.932),vec3(1.192,.935,.691),glow);
#elif defined(KARST)
  return mix(vec3(.727,.824,.896),vec3(1.104,.882,.684),glow);
#elif defined(TIBET)
  return mix(vec3(.636,.773,.942),vec3(1.05,.9,.789),glow);
#else
  return mix(vec3(.798,.848,.918),vec3(1.174,.909,.718),glow);
#endif
}

vec4 hazeLayer(vec3 p,vec3 d,float distanceToEye){
  float eyeLevel=abs(eye.y);
  float level=max(0.,.32*eyeLevel+.68*p.y);
  float backlight=pow(sat(dot(d,sun)),5.);
  float density=.000847;
  vec3 scatter=vec3(.326,.488,.69);
  float mist=0.;
  vec3 vapor=vec3(1.);
#if defined(PILLARS) || defined(KARST)
  // 在峰林间积聚的云层，近处雾丝有小幅水平位移，山体在雾中仍保留轮廓。
  vec2 wind=time*vec2(.00052,.000112);
  float a=noise(p.xz*.0031+wind);
  float b=noise(mix(p.xz,eye.xz,.26)*.0081+wind*2.36+a*.16);
  float c=noise((p.xz+p.y*.42)*.019+wind*5.33);
  float billow=68.*(a-.5)+41.*(b-.5)+21.*(c-.5);
#ifdef PILLARS
  density=.00181;
  scatter=vec3(.428,.573,.708);
  float deck=1.-smoothstep(55.,153.,p.y-billow);
  float veils=exp(-abs(p.y-billow*.84-113.)*.043);
  float overhead=smoothstep(8.,102.,eyeLevel);
  mist=(deck*(.124+.776*overhead)+(.124+.366*overhead)*veils)*smoothstep(16.,224.,distanceToEye);
#else
  density=.00201;
  scatter=vec3(.247,.439,.554);
  mist=exp(-abs(p.y-billow*.6-38.)*.032)*smoothstep(73.,469.,distanceToEye)*(.14+.316*a);
#endif
  vapor=mix(vec3(.713,.81,.883),vec3(1.009,.96,.885),sat(.541*a+.396*b+.3*backlight));
#elif defined(ALTAI)
  density=.00115;
  scatter=vec3(.284,.433,.597);
  float bank=noise(p.xz*.004+time*.00032);
  mist=.42*exp(-abs(58.-p.y+bank*65.)*.016)*smoothstep(276.,981.,distanceToEye);
  vapor=vec3(.902,.934,.971);
#elif defined(TIBET)
  density=.000923;
  scatter=vec3(.254,.424,.682);
#elif defined(OASIS)
  density=.000881;
  scatter=vec3(.919,.542,.388);
#else
  density=.001136;
#endif
  float path=distanceToEye*density*(1.13-.356*smoothstep(41.,364.,level))*(1.+.234*backlight);
  float fade=sat(1.-exp(-path*path*.41-path*.632));
  vec3 air=mix(scatter,mistTone(d),sat(.18+backlight*.66+smoothstep(.33,1.81,path)*.78));
  mist=sat(mist);
  return vec4(mix(air*fade,vapor,mist),(1.-mist)*(1.-fade));
}

vec3 depthHaze(vec3 color,vec3 p,vec3 d,float distanceToEye){
  vec4 layer=hazeLayer(p,d,distanceToEye);
  return color*layer.a+layer.rgb;
}

vec3 openSky(vec3 d) {
  float high=sat(d.y);
  float sunDot=sat(dot(d,sun));
  float altitude=smoothstep(.0,.671,high);
  float u=atan(d.x,-d.z)*.159154943;
#if defined(KARST)
  u+=.803;
#elif defined(PILLARS)
  u+=.222;
#elif defined(TIBET)
  u+=.807;
#elif defined(ALTAI)
  u+=.176;
#else
  u+=.22;
#endif
  u+=time*.000063;
  vec2 uv=vec2(u,.966-asin(min(.999,high))*.563);
  float seam=smoothstep(.453,.5,abs(fract(u)-.5));
  // 方位角跨过正南时导数跳过一整圈，显式折回到同一纹理周期。
#ifdef PIXEL_SKY
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=round(dx.x);
  dy.x-=round(dy.x);
  vec3 photo=mix(textureGrad(clouds,uv,dx,dy).rgb,textureGrad(clouds,uv+vec2(.353,0.),dx,dy).rgb,seam);
#else
  vec3 photo=mix(texture(clouds,uv).rgb,texture(clouds,uv+vec2(.353,0.)).rgb,seam);
#endif
  float white=smoothstep(.225,.945,photo.r);
  float pink=pow(sunDot,3.);
  vec3 haze=mistTone(d);
  vec3 blue=mix(vec3(.506,.727,.924),vec3(.068,.266,.524),altitude);
  vec3 vapor=mix(vec3(.709,.794,.909),vec3(1.041,.992,.952),white);
#if defined(KARST) || defined(PILLARS)
  blue=mix(vec3(.814,.902,.971),vec3(.206,.465,.694),altitude);
  vapor=mix(vec3(.726,.802,.931),vec3(1.061,.964,.866),sat(white+pink));
#elif defined(OASIS)
  blue=mix(vec3(.944,.71,.526),vec3(.184,.386,.611),altitude);
  vapor=mix(vec3(.762,.563,.479),vec3(1.15,.858,.638),white);
  white*=.58;
#elif defined(TIBET)
  blue=mix(vec3(.356,.646,.963),vec3(.038,.18,.48),altitude);
#endif
  vec3 color=mix(blue,vapor,sat((white-.07)*1.21)*(1.-smoothstep(.86,.996,high)));
  color=mix(haze,color,smoothstep(.005,.278,high));
  float glow=pink*.106+pow(sunDot,18.)*.267+pow(sunDot,104.)*.281+pow(sunDot,1430.)*.425;
  return color+vec3(1.056,.78,.51)*(glow+smoothstep(.99981,.99995,sunDot)*1.63);
}
#endif
`;
