// Put the layers together along each ray, from space inward, and a simple sea below.
in vec2 uv;
layout(location=0) out vec4 frag;
uniform sampler2D lowMapped,domeMap;
uniform float bare; // 1 to leave the sea to someone else
uniform float pixel,layers,glare,glareWidth,disc;
uniform vec3 seaColor;
uniform float seaRough,seaWaves;
uniform vec4 show; // 1 to include: clear sky and air, ice, sheet, low clouds
const float DISC=6.79e-5; // solid angle of the sun, sr
// How the beam from the sun fares on its way through the clouds to the eye.
float beam(float width){
  float mu=max(sun.y,.03),v=1.;
  if(show.y>0.){vec2 q=sun.xz/mu*iceHeight;v*=exp(-iceAmount(q,.15+width)/max(sun.y,.12));}
  if(show.z>0.&&sheetDepth>0.)v*=exp(-sheetAmount(sun.xz/mu*sheetHeight,.1+width)/mu);
  if(show.w>0.&&lowCover>0.)v*=exp(-shadowDepth(sun.xz/mu*max(0.,lowBase-eye),.1+width));
  return v;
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
vec3 skyAt(vec3 d){
  float r=R0+max(eye,.0002),c=dot(d,sun);
  vec3 L=show.x>0.?clearSky(d):vec3(0.);
  if(dark>0.)L+=nightSky(d);
  if(show.y>0.&&(iceDepth>0.||iceVeil>0.||trailShape[0].y>0.)){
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
    float ms=max(dot(normalize(p),sun),.0);
    vec3 E=sunlight(sheetHeight,ms);
    // Light seeps through by diffusion, and leaves the lower side more steeply than along it.
    float seep=diffused(mix(tau,side,.35))*(1.+2.*mu)/3.*1.25;
    vec3 src=(E*ms/PI+skyMean())*seep+seaMean()*(1.-diffused(tau))*.7;
    float keep=exp(-tau/mu);
    src+=E*hg(.8,c)*.35*exp(-min(tau/max(ms,.05),20.));
    L=L*keep+(1.-keep)*(src*reach(d,s)+airlight(d,s));
  }
  if(show.w>0.||sheetDepth>0.){
    vec4 low=textureLod(lowMapped,uv,0.);
    L=max(L*low.a+low.rgb,vec3(0.));
  }
  return L;
}
vec3 mirrored(vec3 d,float rough){
  d.y=abs(d.y);
  return textureLod(domeMap,domeUV(d),log2(1.+rough*1024./(2.*PI))).rgb;
}
#ifdef LIGHT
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
// The sun as it reaches the eye, then all light falling on the sea under the average cloud, then the sky's brightness.
// Same response as adapt() in sky-night.js, evaluated in stops.
// Store log gain so even the darkest night fits in the light map.
uniform vec4 adaptation,lowSky;
const vec3 photopic=vec3(.2126,.7152,.0722);
float logAir(){
  return log2(max(0.,dot(texelFetch(ambientMap,ivec2(0),0).rgb,photopic)/boost)+1.9e-7);
}
float gainStops(vec3 low){
  if(adaptation.y==0.)return 0.;
  float down=adaptation.x-logAir(),residual=1.-adaptation.z;
  vec2 dim=vec2(residual*down);
  if(down>0.&&adaptation.z>0.){
    dim+=max(vec2(0.),lowSky.xy-residual*adaptation.y)*sq(down/adaptation.y);
    if(adaptation.z>.25)dim=min(dim,lowSky.xy);
  }
  float aim=lowSky.z-log2(max(1e-9,dot(low,photopic)/boost));
  return mix(down-mix(dim.x,dim.y,adaptation.w),aim,lowSky.w);
}
void main(){
  if(gl_FragCoord.x<1.)frag=vec4(sunlight(eye,sun.y)*beam(0.),1.);
  else if(gl_FragCoord.x>2.){
    vec3 low=overhead(false);
    frag=vec4(low,gainStops(low));
  }else{
    float rods=1.-smoothstep(-6.3,-3.9,logAir()*.30102999566);
    frag=vec4(sunlight(0.,sun.y)*max(sun.y,0.)*beam(8.)+overhead(true),rods);
  }
}
#else
void main(){
  vec3 d=viewRay(uv);
  float r=R0+max(eye,.0002),sea=dome>.5?-1.:toSea(r,d.y);
  float c=dot(d,sun),away=length(d-sun);
  float open=beam(0.);
  vec3 E=sunlight(eye,sun.y);
  vec3 L;
  float line=(asin(clamp(d.y,-1.,1.))+dip())/pixel; // pixels above the horizon
  if(dome>.5||line>-.5){
    vec3 up=d;up.y=max(d.y,-sin(dip())+1e-5);
    L=skyAt(normalize(up));
    // The sun itself. The dome leaves it out: a mirror of the sky adds the sun on its own.
    if(dome<.5)L+=disc*E*open/DISC*smoothstep(.00465+pixel,.00465-pixel,away);
  }
  if(bare<.5&&dome<.5&&line<.5){
    vec3 behind=L;
    float s=sea>=0.?sea:sqrt(2.*R0*max(eye,.0002)),h=max(eye,.0002)*1000.;
    vec3 p=d*s*1000.;
    // A placeholder sea: a few travelling waves, the rest as roughness.
    vec2 slope=vec2(0.);float gone=0.,foot=s*1000.*pixel/max(abs(d.y),.002);
    for(int i=0;i<18;i++){
      float k=.35*pow(1.42,float(i)),a=2.399*float(i)*.31-1.1+.9*sin(float(i)*7.1);
      vec2 n=vec2(sin(a),cos(a));
      float amp=seaWaves*.030,seen=exp(-sq(k*foot*.35)),w=sqrt(9.81*k);
      slope+=n*amp*seen*cos(dot(p.xz,n)*k-w*clock+float(i*i)*1.7+1.3*sin(dot(p.xz,n.yx)*k*.31+float(i)));
      gone+=.5*amp*amp*(1.-seen*seen);
    }
    float var=seaRough*seaRough+gone;
    vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
    if(dot(n,-d)<.01)n=normalize(n-d*(.01-dot(n,-d))*1.01);
    float mu=max(dot(n,-d),.01),lean=sqrt(var);
    // Rough water mirrors less at a grazing angle, and mirrors higher sky (Bruneton 2010).
    float F=.02+.98*pow(1.-mu,5.*exp(-2.69*lean))/(1.+22.7*pow(lean,1.5));
    vec3 m=reflect(d,n);m.y=max(abs(m.y),1.3*lean*(1.-mu));
    vec3 body=seaColor*(sunlight(0.,sun.y)*max(sun.y,0.)*open/PI+textureLod(domeMap,vec2(.5,.7),9.).rgb);
    L=F*mirrored(normalize(m),1.6*lean)+(1.-F)*body;
    // Sun glitter from the slopes that point it at the eye (Cox and Munk).
    vec3 hv=normalize(sun-d);
    vec2 z=hv.xz/max(hv.y,.05)+n.xz/n.y*-1.;
    float P=exp(-dot(z,z)/(2.*var+1e-5))/(2.*PI*var+1e-5);
    float Fs=.02+.98*pow(1.-max(dot(hv,-d),0.),5.);
    L+=min(E*open*P*Fs/(4.*max(mu,.08)*pow(max(hv.y,.2),4.)),vec3(3e4));
    vec3 e=d;
    L=L*reach(e,s)+airlight(e,s)*mix(1.,lit(vec3(0.,r,0.)+d*s*.5,.1,2.),.8);
    if(eye>lowBase&&show.w>0.){vec4 low=textureLod(lowMapped,uv,0.);L=L*low.a+low.rgb;} // clouds below the eye
    L=mix(L,behind,sat(line+.5)); // the horizon crosses this pixel
  }
  // Light the lens spreads from the sun over the whole picture.
  if(dome<.5&&disc>0.)L+=glare*E*open/pow(away*away+sq(glareWidth),1.25);
  frag=vec4(min(L,vec3(6e4)),1.);
}
#endif
