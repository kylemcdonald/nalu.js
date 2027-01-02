// Put the layers together along each ray, from space inward.
in vec2 uv;
layout(location=0) out vec4 frag;
uniform sampler2D lowMapped;
uniform float pixel,glare,glareWidth,disc;
uniform float separate;
uniform vec4 show; // 1 to include: clear sky and air, ice, sheet, low clouds
const float DISC=6.79e-5; // solid angle of the sun, sr
// How the beam from the sun fares on its way to the eye, through the low clouds and through
// those above them.
#ifdef STORM
uniform vec2 rainAir; // what rain takes from light per km, and how high it starts to fall, km
uniform vec4 flash;   // toward the lightning, and how bright
#endif
float lowBeam(float width){
  return show.w>0.&&lowCover>0.?shadowAt(sun.xz/max(sun.y,.03)*max(0.,lowBase-eye),.1+width).y:1.;
}
float highBeam(float width){
  float mu=max(sun.y,.03),v=1.;
  if(show.y>0.&&eye<iceHeight){vec2 q=sun.xz/mu*(iceHeight-eye);v*=exp(-iceAmount(q,.15+width)/max(sun.y,.12));}
  if(show.z>0.&&sheetDepth>0.)v*=exp(-sheetAmount(sun.xz/mu*sheetHeight,.1+width)/mu);
#ifdef STORM
  v*=exp(-rainAir.x*max(0.,rainAir.y-eye)/mu);
#endif
  return v;
}
float beam(float width){return highBeam(width)*lowBeam(width);}
// What comes through rain from the side of the sun has been scattered with light of the whole sky.
vec3 rained(vec3 L){
#ifdef STORM
  L=mix(vec3(dot(L,vec3(.2126,.7152,.0722))),L,.25+.75*exp(-rainAir.x*max(0.,rainAir.y-eye)/max(sun.y,.03)));
#endif
  return L;
}
// The moonless sky: starlight too faint to part into stars, and the glow of the high air,
// which is brighter toward the horizon (van Rhijn), both seen through the air below.
uniform sampler2D milkyWay;
uniform mat3 toGalaxy;
uniform float milky,dark;
vec3 nightSky(vec3 d){
  vec3 air=sunlight(eye,max(d.y,.0))/max(sunlight(TOP-1.,1.),vec3(1e-9));
  vec3 g=toGalaxy*d;
  float grain=dome>.5?2.*PI/1024.:pixel,s=textureLod(milkyWay,vec2(.5-atan(g.y,g.x)/(2.*PI),.5-asin(clamp(g.z,-1.,1.))/PI),log2(max(1.,grain*4096./(2.*PI)))).r;
  float glow=1.3e-7/sqrt(1.-.972*(1.-d.y*d.y));
  // The air also scatters some of it back in, which keeps the horizon from going black.
  return vec3(.93,1.,1.1)*boost*(air*(milky*s*s*8e-7+glow)+(2.25e-7+.8e-7*milky)*(1.-air));
}
#ifdef STORM
// Rain falls in shafts under the heaviest clouds. It scatters the light that comes down through
// them, so it hides what lies behind it and is itself a little darker than the clouds.
vec3 stormy(vec3 L,vec3 d){
  float high=max(0.,rainAir.y-eye),deep=sheetDepth+sat(lowCover)*lowDense*lowThick*.45;
  vec3 from=(sunlight(rainAir.y,sun.y)*max(sun.y,.02)/PI+skyMean())*.86;
  if(flash.w>0.){
    // Lightning inside a cloud: what reaches the eye has been scattered so often that only a soft
    // glow is left, brighter where the cloud is thinner.
    vec2 at=d.xz/max(d.y,.06)*(rainAir.y+.3);
    float lod=log2(max(1.,.02*length(at)*1024./9.));
    float cloud=.6*textureLod(weather,(at-lowDrift)/9.,lod).r+.4*textureLod(weather,(at-lowDrift)/2.7+.3,lod+1.7).a;
    float turned=acos(clamp(dot(d,flash.xyz),-1.,1.));
    L+=vec3(.82,.9,1.12)*flash.w*boost*(.1+.55*exp(-sq(turned/.5))+.45*exp(-sq(turned/.2)))*(.55+.7*smoothstep(.3,.8,cloud));
  }
  if(rainAir.x<=0.||high<=0.)return L;
  float far=min(high/max(d.y,.004),60.),all=0.,dark=0.;
  vec2 ahead=normalize(d.xz+1e-5);
  for(int i=0;i<8;i++){
    // Always the same distances, so that each shaft stands upright from the sea to its cloud.
    float start=.55*(exp2(.72*float(i))-1.),next=.55*(exp2(.72*float(i+1))-1.),mid=.5*(start+next);
    float ds=(i==7?far:min(next,far))-start;
    if(ds<=0.)break;
    vec2 at=ahead*mid-lowDrift;
    float lod=log2(max(1.,.25*(next-start)*1024./26.));
    float shaft=textureLod(weather,at/26.,lod).r*.65+textureLod(weather,at/7.3+.2,lod+1.8).a*.35;
    shaft=mix(1.,.15+2.1*smoothstep(.4,.68,shaft),smoothstep(.8,5.,mid));
    float tau=rainAir.x*shaft*ds;
    dark+=exp(-all)*(1.-exp(-tau))*shaft;
    all+=tau;
  }
  float thick=1.-exp(-all);
  vec3 veil=from*diffused(deep)*mix(1.12,.58,sat(.5*dark/max(thick,.01)));
  return L*(1.-thick)+veil*thick;
}
#endif
float raised=0.; // pixels
vec3 skyAt(vec3 d){
  float r=R0+max(eye,.0002),c=dot(d,sun);
  vec3 L=show.x>0.?clearSky(d):vec3(0.);
  if(dark>0.)L+=nightSky(d);
  if(eye<iceHeight&&show.y>0.&&(iceDepth>0.||iceVeil>0.||trailShape[0].y>0.)){
    float s=leave(r,d.y,R0+iceHeight);
    vec3 p=vec3(0.,r,0.)+d*s;
    float mu=max(dot(normalize(p),d),.02),ms=dot(normalize(p),sun);
    float tau=iceAmount(p.xz,s*pixel/sqrt(max(mu,.03)))/mu;
    vec3 E=sunlight(iceHeight,ms);
    float below=exp(-min(tau*mu/max(ms,.08),12.)*.5);
    // Thin ice adds its single scattering; thick ice turns white and even.
    vec3 src=E*(icePhase(c)*below+.10*diffused(tau)*(1.-exp(-tau*.4))*max(ms,.1)/.5)+(skyMean()*.75+seaMean()*.6)*.5;
    float keep=exp(-.58*tau),part=1.-exp(-tau);
    L=L*keep+src*part*reach(d,s)+(1.-keep)*airlight(d,s);
  }
  if(show.z>0.&&sheetDepth>0.){
    float s=leave(r,d.y,R0+sheetHeight);
    vec3 p=vec3(0.,r,0.)+d*s;
    float mu=max(dot(normalize(p),d),.03),lift=.12*sheetSize;
    float tau=sheetAmount(p.xz,s*pixel/max(mu,.15));
    float side=sheetAmount(p.xz+normalize(sun.xz+1e-5)*lift,s*pixel/max(mu,.15));
    float ms=dot(normalize(p),sun);
    vec3 E=sunlight(sheetHeight,ms); // none once the sun has set up there
    ms=max(ms,0.);
    // Light seeps through by diffusion, and leaves the lower side more steeply than along it.
    float seep=diffused(mix(tau,side,.35))*(1.+2.*mu)/3.*1.25;
    vec3 src=(E*ms/PI+skyMean())*seep+seaMean()*(1.-diffused(tau))*.7;
    float keep=exp(-tau/mu);
    src+=E*hg(.8,c)*.35*exp(-min(tau/max(ms,.05),20.));
    L=L*keep+(1.-keep)*(src*reach(d,s)+airlight(d,s));
  }
  if(show.w>0.||sheetDepth>0.){
    vec4 low=textureLod(lowMapped,uv+vec2(0.,raised*pixel/(2.*aspect.y)),0.);
    L=max(L*low.a+low.rgb,vec3(0.));
  }
#ifdef STORM
  L=stormy(L,d);
#endif
  return L;
}
#ifdef LIGHT
uniform sampler2D domeMap;
// The dome averaged: as light falling on level water, or by its logarithm, as the eye
// would judge its brightness, so that the glare beside the sun counts for little. The
// second is of the low sky, which a camera sees: a cloudy sky is far brighter overhead.
vec3 overhead(bool level){
  vec3 total=vec3(0.);float all=0.;
  for(int i=0;i<64;i++){
    vec2 u=(vec2(i%16,i/16)+.5)/vec2(16.,4.);
    float e=u.y*u.y*.5*PI,w=u.y*cos(e)*(level?sin(e):exp(-4.*e));
    vec3 L=textureLod(domeMap,u,6.).rgb;
    total+=w*(level?L:log(max(L,1e-7)));all+=w;
  }
  total/=all;
  return level?PI*total:exp(total);
}
// With separate layers the water shader tests sun visibility at each
// wave. A shadow on the eye must never turn off the whole glitter path. Without them the
// share that passes the low clouds stands apart, so the water can look up its own.
void main(){
  vec3 direct=sunlight(0.,sun.y);
  if(gl_FragCoord.x>3.){
    // The clear sky level with the eye, from the sun's bearing around to the far side.
    float a=PI*sq((gl_FragCoord.x-3.5)/8.)+atan(sun.x,sun.z);
    frag=vec4(clearSky(vec3(sin(a),.002,cos(a))),1.);
  }else if(gl_FragCoord.x<1.)frag=separate>.5?vec4(direct,1.):vec4(rained(sunlight(eye,sun.y)*highBeam(0.)),lowBeam(0.));
  else if(gl_FragCoord.x>2.){
    frag=vec4(overhead(false),1.);
  }else frag=vec4(direct*max(sun.y,0.)*(separate>.5?1.:beam(8.))+overhead(true),separate>.5?1.:lowBeam(8.));
}
#else
void main(){
  vec3 d=viewRay(uv);
  float away=length(d-sun);
  float open=beam(0.);
  vec3 E=sunlight(eye,sun.y);
  vec3 L=vec3(0.);
  float line=(asin(clamp(d.y,-1.,1.))+dip())/pixel; // pixels above the horizon
  if(separate>.5&&dome<.5){
    // The flight composites both cloud layers across the entire view once,
    // after drawing land. Return clear air even for pixels on the limb.
    L=clearSky(airRay(d));
#ifdef STORM
    L=stormy(L,d);
#endif
    L+=disc*E/DISC*(1.-smoothstep(.00465-pixel,.00465+pixel,away));
    open=1.;
  }else if(dome>.5||line>-.5){
    vec3 up=d;up.y=max(d.y,-sin(dip())+1e-5);
    // From among the clouds the picture of them holds less shade over the sea than over the
    // sky. It is soft, so take the last few rows of the sky from just above them.
    if(dome<.5&&lowCover>0.&&eye>=lowBase){
      raised=max(0.,5.-max(0.,d.y)/pixel);
      up.y=max(up.y,5.*pixel);
    }
    L=skyAt(normalize(up));
    // The sun itself. The dome leaves it out: a mirror of the sky adds the sun on its own.
#ifdef STORM
    open*=1.-smoothstep(0.,.7,rainAir.x); // rain spreads the disc of the sun until none is left
#endif
    if(dome<.5)L+=disc*E*open/DISC*smoothstep(.00465+pixel,.00465-pixel,away);
  }
  // Light the lens spreads from the sun over the whole picture.
  if(dome<.5&&disc>0.)L+=glare*E*open/pow(away*away+sq(glareWidth),1.25);
  frag=vec4(min(L,vec3(6e4)),1.);
}
#endif
