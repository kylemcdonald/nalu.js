// Follow light backward through the water under nalu's own waves. This is compiled after
// common.glsl, heave.glsl and chart.glsl, so the sea is the one the library draws. Lengths are in
// metres from the point of the mean sea under the eye.
uniform float wide;      // half the width of the map that holds the sea
uniform int points;      // texels along each side of it
uniform sampler2D seaMap,underMap,placeMap,facingMap,phaseMap; // underMap: the air under the crests
uniform int seed;
uniform float calm;      // 1: a level sea, for comparison
uniform vec4 lost;       // four kinds of water: what each loses per metre
uniform float murk;      // what it scatters per metre, but for the angles too small to matter
uniform vec3 lobe,lobeU,lobeV;
uniform vec2 lobeWide;   // where sunlight comes from, inside the water
const float STEEP=1.3;   // no wave rises faster than this
#ifdef SEA
out vec4 frag;
void main(){
  vec2 at=(gl_FragCoord.xy/float(points)*2.-1.)*wide,from=at;
  float cell=2.*wide/float(points),lod=log2(cell*float(N));
  vec3 to=vec3(0.);
  for(int i=0;i<7;i++){
    to=heave(from,length(from),cell,lod);
    from=mix(from,at-to.xz,i<4?1.:.6);
  }
  if(boatEnabled)to.y+=wakeSurface(at+boat,cell).x;
  frag=vec4(to*(1.-smoothstep(.9,1.,max(abs(at.x),abs(at.y))/wide)),1.);
}
#else
vec4 seaAt(vec2 at){return calm>0.?vec4(0.,0.,0.,0.):textureLod(seaMap,.5+.5*at/wide,0.);}
#endif
#ifdef SLOPES
// Slopes, and the variance of all slopes too fine for this map.
uniform sampler2D tallMap;
layout(location=0) out vec4 frag;
layout(location=1) out float air;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),top=ivec2(points-1),a=max(p-1,ivec2(0)),b=min(p+1,top);
  float cell=2.*wide/float(points);
  vec2 s=vec2(texelFetch(tallMap,ivec2(b.x,p.y),0).y-texelFetch(tallMap,ivec2(a.x,p.y),0).y,
    texelFetch(tallMap,ivec2(p.x,b.y),0).y-texelFetch(tallMap,ivec2(p.x,a.y),0).y)/(2.*cell);
  frag=vec4(texelFetch(tallMap,p,0).y,s,dot(s,s));
  int d=int(.5*AIR_WIDE/cell+.5);
#define AT(x,y) texelFetch(tallMap,clamp(p+ivec2(x,y),ivec2(0),top),0).xz
  air=airIn(AT(-d,0),AT(d,0),AT(0,-d),AT(0,d),2.*float(d)*cell);
}
#endif
uvec3 state;
vec3 random(){
  state=state*1664525u+1013904223u;
  state.x+=state.y*state.z;state.y+=state.z*state.x;state.z+=state.x*state.y;
  state^=state>>16u;
  state.x+=state.y*state.z;state.y+=state.z*state.x;state.z+=state.x*state.y;
  return (vec3(state>>8u)+.5)/16777216.;
}
#ifdef ROUGH
// Variance of all slopes of this sea, and of those that the map holds.
uniform float baseRoughness2;
out vec4 frag;
void main(){
  float last=log2(float(N));
  vec2 all=textureLod(slopeMap0,vec2(.5),last).zw+textureLod(slopeMap1,vec2(.5),last).zw+textureLod(slopeLong,vec2(.5),last).zw;
  if(capillaryStrength>0.)all+=textureLod(slopeMicro,vec2(.5),last).zw;
  if(hasTrain)all+=textureLod(trainMap,vec2(.5),last).zw;
  frag=vec4(all.x+all.y+baseRoughness2,textureLod(seaMap,vec2(.5),log2(float(points))).w,0.,1.);
}
#endif
#ifdef WALK
uniform float rough; // variance of the slopes too fine for the map
float bubbles(vec3 p,float deep){return AIR*crestAir*textureLod(underMap,.5+.5*p.xz/wide,0.).r*exp(-max(deep,0.)/AIR_DEEP);}
// Walk to the surface, or as far as `most`. side 1: in the water, -1: in the air.
bool travel(inout vec3 p,vec3 d,float most,float side,out float veil){ // veil: how many bubbles were on the way
  float t=0.,near=STEEP*length(d.xz)+side*d.y,last=.004,here=0.,step_=0.;
  veil=0.;
  for(int i=0;i<200;i++){
    float gap=side*(seaAt(p.xz).x-p.y);
    if(crestAir>0.&&side>0.){
      float air=bubbles(p,gap);
      veil+=.5*step_*(i>0?here+air:0.);
      here=air;
    }
    if(gap<=0.){
      float back=(last-gap)>0.?gap/(last-gap):0.; // gap is negative
      p+=d*.003*clamp(back,-1.,0.);
      return true;
    }
    if(near<=0.||max(abs(p.x),abs(p.z))>wide*1.6&&side<0.)break;
    float dt=max(gap/near,.003);
    if(crestAir>0.&&side>0.&&gap<5.*AIR_DEEP)dt=min(dt,.2);
    last=gap;
    if(t+dt>=most)break;
    t+=dt;p+=d*dt;step_=dt;
  }
  float rest=max(0.,min(most,1e4)-t);
  p+=d*rest;
  if(here>0.)veil+=.5*rest*(here+bubbles(p,seaAt(p.xz).x-p.y));
  return false;
}
float mirrors(float c,float eta,out float ct){ // share that stays on its side; eta: index beyond / index here
  float k=1.-(1.-c*c)/(eta*eta);
  if(k<=0.){ct=0.;return 1.;}
  ct=sqrt(k);
  float a=(c-eta*ct)/(c+eta*ct),b=(ct-eta*c)/(ct+eta*c);
  return .5*(a*a+b*b);
}
vec2 gauss(vec2 u){return sqrt(-2.*log(u.x))*vec2(cos(2.*PI*u.y),sin(2.*PI*u.y));}
vec3 tilted(vec2 slope){return normalize(vec3(-slope.x,1.,-slope.y));}
float hides(float c){ // Smith's lambda
  float a=c/sqrt(max(rough*(1.-c*c),1e-9));
  return a>1.6?0.:(1.-1.259*a+.396*a*a)/(3.535*a+2.181*a*a);
}
// Light of the sun that leaves the water toward d, where d points to the surface at p.
float through(vec3 p,vec3 d,vec3 s){
  const float eta=1./WATER;
  vec3 n=tilted(seaAt(p.xz).yz),h=normalize(d-eta*s); // the facet that bends one into the other
  float ci=dot(n,d),co=dot(n,s);
  if(ci<=0.||co<=0.)return 0.;
  float hi=dot(h,d),ho=dot(h,s),ct;
  if(hi<=0.||ho<=0.)return 0.;
  float F=mirrors(hi,eta,ct);
  float c2=sq(dot(n,h)),D=exp(-(1.-c2)/(c2*rough))/(PI*rough*c2*c2);
  float bend=sq(eta/length(eta*s-d));
  return (1.-F)*D/ci*bend*hi*ho/(1.+hides(ci)+hides(co));
}
float lobeShare(vec3 d,vec3 l,vec3 u,vec3 v,vec2 wide){
  float c=dot(d,l);
  if(c<=.05)return 0.;
  vec2 a=vec2(dot(d,u),dot(d,v))/(c*wide);
  float q=.5*dot(a,a);
  return (.75*exp(-q)+.25/9.*exp(-q/9.))/(2.*PI*wide.x*wide.y*c*c*c);
}
// Where the sun stands for a point close under a steep wave. xyz: direction, w: how wide.
vec4 sunFrom(vec3 p,float deep,vec3 s){
  const float eta=1./WATER;
  vec2 up=lobe.xz/max(lobe.y,.2),at=p.xz+up*deep;
  at=p.xz+up*max(seaAt(at).x-p.y,0.);
  vec3 n=tilted(seaAt(at).yz);
  float c=dot(n,s);
  if(c<=.02)return vec4(lobe,.1);
  float bend=sqrt(1.-eta*eta*(1.-c*c))-eta*c;
  return vec4(normalize(eta*s+bend*n),max(.02,1.5*bend*sqrt(.5*rough)));
}
float phase(float c){return texture(phaseMap,vec2(sqrt(max(0.,.5-.5*c)),.5)).g;}
float bubbleTurn(float u){const float g=.85;return (1.+g*g-sq((1.-g*g)/(1.-g+2.*g*u)))/(2.*g);} // drawn from bubble()
vec3 around(vec3 d,float c,float turn_){
  float s=sqrt(max(0.,1.-c*c)),a=2.*PI*turn_;
  vec3 t=normalize(cross(d,abs(d.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),b=cross(d,t);
  return normalize(c*d+s*(cos(a)*t+sin(a)*b));
}
vec3 turned(vec3 d,vec2 u){return around(d,texture(phaseMap,vec2(u.x,.5)).r,u.y);}
layout(location=0) out vec4 sunlight; // for one unit of sun on a surface that faces it
layout(location=1) out vec4 skylight; // for a sky of one unit everywhere
layout(location=2) out vec4 share;    // x: what the light is divided by
const vec3 RATE=vec3(.03,.3,2.);      // how densely the walk scatters, chosen at random and made up for
float ways(float t){return dot(RATE,exp(-RATE*t))/3.;}
float free(float t){return dot(vec3(1.),exp(-RATE*t))/3.;}
void main(){
  state=uvec3(gl_FragCoord.xy,seed);random();
  ivec2 at=ivec2(gl_FragCoord.xy);
  vec4 place=texelFetch(placeMap,at,0),facing=texelFetch(facingMap,at,0);
  sunlight=skylight=share=vec4(0.);
  if(place.w<=0.)return;
  vec3 v=normalize(place.xyz),s=waterSun();
  vec2 ahead=normalize(v.xz+vec2(0.,1e-6)),mean=facing.xy,spread=sqrt(max(facing.zw,vec2(1e-5)));
  if(calm>0.){mean=vec2(0.);spread=vec2(sqrt(.5*rough));}
  for(int path=0;path<PATHS;path++){
    vec2 g=gauss(random().xy);
    vec3 m=tilted(mean+ahead*spread.x*g.x+vec2(-ahead.y,ahead.x)*spread.y*g.y);
    float c=-dot(v,m),ct;
    if(c<=0.)continue;
    float weight=c/m.y*(1.-mirrors(c,WATER,ct));
    share.x+=weight;
    vec3 d=normalize(v/WATER+m*(c/WATER-ct)),p=vec3(place.x,seaAt(place.xz).x-.004,place.z);
    float beta=weight,len=0.;
    bool wet=true;
    for(int i=0;i<60;i++){
      vec3 u=random(),from=p;
      if(wet){
        // Among bubbles the walk is as short as they are dense, or a few paths would outshine all others.
        float dense=crestAir>0.?bubbles(p,seaAt(p.xz).x-p.y):0.,own=dense/(dense+.5);
        float rate=u.x<own?dense:RATE[int((u.x-own)/(1.-own)*3.)],most=-log(u.y)/rate;
        float veil,more;
        bool hit=travel(p,d,most,1.,veil);
        float t=length(p-from);
        len+=t;
        if(len*lost.x>14.||p.y< -250.)break;
        if(!hit){
          float air=crestAir>0.?bubbles(p,seaAt(p.xz).x-p.y):0.,all=murk+air;
          beta*=all*exp(-murk*t-veil)/mix(ways(t),dense*exp(-dense*t),own);
          // Aim at the sun through the waves.
          u=random();
          vec2 q=(u.z<.75?1.:3.)*gauss(u.xy);
          vec3 w=lobe+lobeU*q.x*lobeWide.x+lobeV*q.y*lobeWide.y,e=p;
          float aimed;
          if(crestAir>0.){ // bubbles hang under slopes unlike the rest of the sea: aim half of the time through the wave above
            vec4 l=sunFrom(p,max(seaAt(p.xz).x-p.y,0.),s);
            vec3 a=normalize(cross(l.xyz,abs(l.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),b=cross(l.xyz,a);
            if(random().x<.5)w=l.xyz+l.w*(a*q.x+b*q.y);
            w=normalize(w);
            aimed=.5*lobeShare(w,lobe,lobeU,lobeV,lobeWide)+.5*lobeShare(w,l.xyz,a,b,l.ww);
          }else{w=normalize(w);aimed=lobeShare(w,lobe,lobeU,lobeV,lobeWide);}
          float k=beta*(murk*phase(dot(d,w))+air*bubble(dot(d,w)))/(all*max(aimed,1e-9));
          if(k>0.&&travel(e,w,1e3,1.,more)){
            float way=length(e-p),out_=through(e,w,s);
            vec3 o=e+vec3(0.,.006,0.);
            float none;
            if(out_>0.&&!travel(o,s,1e3,-1.,none))sunlight+=k*out_*exp(-murk*way-more-lost*(len+way));
          }
          u=random();
          d=u.z*all<air?around(d,bubbleTurn(u.x),u.y):turned(d,u.xy);
        }else{
          beta*=exp(-murk*t-veil)/mix(free(t),exp(-dense*t),own);
          vec3 n=tilted(seaAt(p.xz).yz),f=tilted(seaAt(p.xz).yz+gauss(random().xy)*sqrt(.5*rough));
          if(dot(f,d)<=0.)f=n;
          float ci=dot(f,d),F=mirrors(max(ci,0.),1./WATER,ct);
          if(ci<=0.){p.y-=.004;continue;}
          if(random().x<F){d=normalize(d-2.*ci*f);p.y-=.004;}
          else{d=normalize(d*WATER+f*(ct-WATER*ci));p.y+=.006;wet=false;}
        }
      }else{
        float none;
        if(!travel(p,d,1e3,-1.,none)){if(d.y>0.)skylight+=beta*exp(-lost*len);break;}
        vec3 f=tilted(seaAt(p.xz).yz);
        float ci=-dot(f,d),F=mirrors(max(ci,0.),WATER,ct);
        if(random().x<F){d=normalize(d+2.*ci*f);p.y+=.006;}
        else{d=normalize(d/WATER+f*(ci/WATER-ct));p.y-=.004;wet=true;}
      }
      float left=min(1.,4.*beta*exp(-lost.x*len));
      if(i>2){if(random().x>left)break;beta/=left;}
    }
  }
}
#endif
