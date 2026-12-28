in vec2 uv;
#ifdef DECK
// The very same cumulus model viewed from above. Each channel records the
// opacity of one vertical quarter, bottom to top. Store opacities so the
// mip chain averages fractional coverage, preserving holes in distant decks.
layout(location=0) out vec4 frag;
layout(location=1) out vec2 projection;
uniform float deckSpan;
vec4 projectCloud(vec2 at){
#ifndef CUSTOM_CUMULUS
  Patches patches=patchesAt(at);
  float dry=dryness(at);
#endif
  vec4 column=vec4(0.);
  for(int i=0;i<12;i++){
    float h=(float(i)+.5)/12.;
#ifdef CUSTOM_CUMULUS
    column[i/3]+=cumulusSample(at,h,deckSpan/2048.).x;
#else
    column[i/3]+=sampleDensity(patches,at,h,deckSpan/2048.,dry);
#endif
  }
  return 1.-exp(-column*(lowDense*lowThick/12.));
}
void main(){
  // One finite patch of the moving volume. Opposite edges belong to
  // different places, so keep their real columns even in the coarse mips.
  vec4 column=projectCloud((uv-.5)*deckSpan);
  // Integrate before reducing the image. The four slices are strongly
  // correlated: filtering them first closes the gaps between small clouds.
  // Keep the visible height premultiplied so empty sky has zero weight.
  frag=column;
  projection=vec2(0.);
  for(int i=3;i>=0;i--){
    projection+=(1.-projection.x)*column[i]*vec2(1.,(float(i)+.5)*.25);
  }
}
#endif
#ifdef SHADOW
out vec4 frag;
void main(){
  vec2 at=(uv-.5)*160.;
  float s=0.,mu=max(sun.y,.03),L=min(lowThick/mu,30.);
  for(int i=0;i<20;i++){
    float t=L*(float(i)+.5)/20.;
#ifdef CUSTOM_CUMULUS
    s+=cumulusSample(at+sun.xz*t,t*mu/lowThick,160./768.).x;
#else
    s+=lowBulk(at+sun.xz*t,t*mu/lowThick,1.5);
#endif
  }
  frag=vec4(min(s*L/20.*lowDense,40.),0.,0.,1.);
}
#endif
#ifdef TRANSMISSION
// The sea needs considerably finer shadows than the air. Start at the
// actual water point and follow the sun through the curved cloud shell.
// Store transmission before filtering. One opaque wisp should only
// obscure its own share of the solar disc, even in the coarse mips.
out float frag;
uniform vec2 surfaceCentre;
uniform float surfaceSpan;
void main(){
  vec2 at=(uv-.5)*surfaceSpan;
  vec2 up=(at+surfaceCentre)/R0;
  float mu=max(.03,dot(sun.xz,up)+sun.y*sqrt(max(0.,1.-dot(up,up))));
  float start=leave(R0,mu,R0+lowBase);
  float end=leave(R0,mu,R0+lowBase+lowThick);
#ifdef CUSTOM_CUMULUS
  const int count=256;
#else
  const int count=80;
#endif
  float stepKm=max(.022,(end-start)/float(count));
  // Anchor the substep to the wind frame even when the map recentres.
  float phase=fract(52.9829189*fract(dot(at+surfaceCentre,vec2(3.436,.29886))));
  float tau=0.;
  for(int i=0;i<count;i++){
    float t=start+(float(i)+phase)*stepKm;
    if(t>=end||tau>6.)break;
    vec2 here=at+sun.xz*t;
    float h=(climb(0.,mu,t)-lowBase)/lowThick;
#ifdef CUSTOM_CUMULUS
    vec2 sampleAt=cumulusSample(here,h,.45*stepKm);
    i+=int(.85*sampleAt.y/stepKm);
    float rho=sampleAt.x;
#else
    float rho=lowDensity(here,h,.45*stepKm,dryness(here));
#endif
    tau+=rho*lowDense*stepKm;
  }
  frag=exp(-tau);
}
#endif
#ifdef PENUMBRA
// Project the angular radius of the sun onto level water. At a low
// elevation the disc stretches in the direction of the light.
out float frag;
uniform float surfaceSpan;
uniform sampler2D directMap;
void main(){
  float mu=max(.03,sun.y);
  float radius=.00465*(lowBase+.35*lowThick)/(surfaceSpan*mu);
  vec2 along=normalize(sun.xz+vec2(1.e-6,0.));
  mat2 axes=mat2(vec2(along.y,-along.x),along/mu);
  float light=0.;
  for(int i=0;i<24;i++){
    float angle=float(i)*2.39996323;
    vec2 p=sqrt((float(i)+.5)/24.)*vec2(cos(angle),sin(angle));
    light+=textureLod(directMap,uv+radius*(axes*p),0.).r;
  }
  frag=light/24.;
}
#endif
#ifdef MARCH
// Light of the low clouds and the shade they cast in the air, for one view ray.
layout(location=0) out vec4 frag; // radiance to add, and what is left of the light behind
layout(location=1) out vec4 info; // distance to the cloud
uniform float jitter,pixel;       // size of a pixel, radians
uniform float separate,volumeEnd;
uniform int steps;
uniform float shafts;             // 1 lets the clouds shade the air
uniform vec2 frameSize,nudge;     // nudge: where in its pixel this frame's ray goes
// Sunlight inside a cloud, per steradian and unit of sunlight. Three parts:
// light not yet scattered, light bent a few times and still going roughly
// forward, and light that has forgotten where it came from. The last follows
// the diffusion solution for a slab: it falls in a straight line from the lit
// side (front, optical depth to it) to the dark one (back).
const float SKIN=6.; // depth over which diffuse light leaks out: 1.42/(1-g) for a slab, less for a heap
float sunInside(float front,float back,float c){
  float peak=.55*hg(.86,c)+.30*hg(.5,c)+.15*hg(-.25,c),wide=.6*hg(.42,c)+.4*hg(-.12,c);
  float all=front+back;
  float even=(back+SKIN)/(all+2.*SKIN)*all/(all+5.);
  // Diffuse light needs a few bounces to build up, which leaves skins and
  // bulges darker than creases: the powdered-sugar look of Schneider and Vos.
  even*=(1.-.34*exp(-.5*front)*sat(.7-.6*c))*mix(.42,1.,exp(-.07*front));
  return peak*exp(-front)+.80*wide*exp(-.20*front)+(.30+.14*sat(sun.y))*even;
}
// Compress distance for a nearly uniform grid nearby and wider steps in
// the distance. Both directions are needed to jump over unoccupied cells.
float falloffDistance;
float gridAt(float s){return s/(1.+abs(s)/falloffDistance);}
float distanceAt(float u){return u/max(1.e-6,1.-abs(u)/falloffDistance);}
void main(){
  vec2 at=uv+nudge/frameSize;
  vec3 d=viewRay(at);
  vec3 air=airRay(d);
  float mu=air.y;
  if(dome<.5 && eye<lowBase && mu < -sin(dip())-8.*pixel){
    frag=vec4(0.,0.,0.,1.);
    info=vec4(120.,0.,0.,1.);
    return;
  }
  float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  ign=separate>.5?mix(.5,ign,.52):fract(ign+jitter);
  float r=R0+max(eye,.0002);
  float sea=toSea(r,mu),far=sea>=0.?sea:1e5;
  vec3 light=vec3(0.);float left=1.,where=0.,weight=0.;
  bool some=lowCover>0.;
  // The part of the ray inside the shell that holds the clouds.
  float a=0.,b=0.;
  if(some){
    float lo=R0+lowBase,hi=R0+(lowBase+lowThick);
    if(r<lo){a=leave(r,mu,lo);b=leave(r,mu,hi);}
    else{
      // Factored like leave(): squared radii are too coarse for 32 bits.
      float m=r*mu,up=m*m+(hi-r)*(hi+r),down=m*m-(r-lo)*(r+lo);
      float base=mu<0.&&down>0.?(r-lo)*(r+lo)/(-m+sqrt(down)):-1.;
      if(r<hi){a=0.;b=base>=0.?base:leave(r,mu,hi);}
      else if(mu>=0.||up<=0.)some=false;
      else{a=(r-hi)*(r+hi)/(-m+sqrt(up));b=base>=0.?base:-m+sqrt(up);}
    }
    b=min(min(b,far),volumeEnd);
    if(a>=b)some=false;
  }
  if(some){
    float c=dot(d,sun),shade=sheetDirect();
    float sheet=smoothstep(0.,1.,sheetDepth);
    vec3 above=mix(skyMean(),sheetGlow(),sheet*(1.-sat(sheetBreak*1.4)));
    vec3 below=seaMean()*mix(1.,.5,sat(lowCover))*mix(1.,1.3*diffused(sheetDepth),sheet*(1.-sat(sheetBreak*1.4)));
    // Anchor the grid to distance along the ray. Stretching it to fit the
    // path through the slab makes bands that crawl along silhouettes. Empty
    // space skips must not move any of the later sample positions either.
    float rate=108./float(steps);
    // Extra samples matter most near the camera. Keep the asymptotic
    // spacing in the distance where a pixel already covers a large area.
    falloffDistance=20.*min(1.,sqrt(rate));
    float first=max(.0105,.00285*a);
    // The final sample (j=432) must reach the chosen far limit even
    // when a ray starts inside the volume and grazes the whole layer.
    float stretch=max(5.8e-6,(volumeEnd-44.)/(182.*182.*182.));
    // Separate layers also need to work on a single frame. Anchor their
    // samples to the wind frame, so moving the eye along a ray leaves
    // the same billows under the same integration cells. Far outside the
    // local region, centre the fine part of the grid back on the eye.
    bool fine=separate>.5&&dome<.5;
    float pitch=rate*mix(.014,.018,smoothstep(.0009,.0018,pixel));
    float phase=0.,cell=0.;
    int count=steps*4;
    if(fine){
      vec3 origin=vec3(cloudFrame(vec2(0.)),eye-lowBase);
      phase=dot(d.xzy,origin)*(1.-smoothstep(6.,14.,length(origin)));
      cell=floor(gridAt(a+phase)/pitch);
      count=int(ceil(gridAt(b+phase)/pitch)-cell);
    }
    float nextCloud=a,t=a;
    for(int i=0;i<count;i++){
      if(t>=b)break;
      float end;
      if(fine){
        cell+=1.;
        end=min(b,distanceAt(cell*pitch)-phase);
      }else{
        float j=(float(i)+1.)*rate;
        float tail=max(0.,j-250.);
        end=min(b,a+j*first+4.9e-7*j*j*j+stretch*tail*tail*tail);
      }
      float dt=end-t;
      if(dt<=0.)continue;
      float s=t+dt*(fine?.5:ign);
      t=end;
      if(s<nextCloud)continue;
      vec2 here=d.xz*s;
      float h=(climb(eye,mu,s)-lowBase)/lowThick;
      // Prefilter the nearest few hundred metres. A single small wisp
      // touching the lens would otherwise cover the entire picture.
      float focus=smoothstep(.02,.54,s);
      float foot=max(max(s*pixel*1.45,dt*.38),.095*(1.-focus));
#ifdef CUSTOM_CUMULUS
      vec2 cloud=cumulusSample(here,h,foot);
      float clear=cloud.y;
#else
      Patches patches=patchesAt(here);
      float clear=clearAt(patches,clamp(h,0.,1.))*lowCell;
#endif
      if(clear>dt){
        float until=s+.85*clear;
        if(fine){
          // Skip whole cells only. Jumping to an arbitrary distance
          // would shift every subsequent sample as this bound changes.
          if(until>=b)break;
          cell=max(cell,floor(gridAt(until+phase)/pitch));
          t=distanceAt(cell*pitch)-phase;
        }else nextCloud=until;
        continue;
      }
#ifdef CUSTOM_CUMULUS
      float rho=cloud.x;
#else
      float dry=dryness(here);
      if(dry>=1.)continue;
      float rho=sampleDensity(patches,here,h,foot,dry);
#endif
      float effective=rho*mix(.12,1.,focus)*(1.-smoothstep(.65*volumeEnd,volumeEnd,s));
      if(effective>.002){
        float k=effective*lowDense;
        float hh=lowBase+h*lowThick,ms=(r*dot(zenith,sun)+s*c)/(R0+hh);
        vec3 E=sunlight(hh,ms)*shade;
#ifdef CUSTOM_CUMULUS
        vec3 src=cumulusLight(d,rho,E,above,below);
#else
        float deep=inside;
        // The nearest stretch toward the sun with every detail, the rest from the voxels.
        float near=min(.09*lowCell,.35*lowThick),up=near*sun.y/lowThick,tau=0.;
        for(int j=0;j<2;j++){
          float x=j==0?.18:.62,w=j==0?.36:.64;
          tau+=w*near*lowDense*lowDensity(here+sun.xz*near*x,h+up*x,foot+near*.10,dry);
        }
        float wet=1.-sat(dryness(here+sun.xz*lowCell*.8));
        vec4 g=glowAt(patchesAt(here+sun.xz*near),h+up);
        float front=tau+g.x*wet,back=glowAt(patches,h).w*(1.-dry);
        vec3 src=E*sunInside(front,back,c);
        // Skylight seeps down and light from the sea seeps up; near its skin a cloud is open to both.
        float roof=g.y*(1.-dry),ground=g.z*(1.-dry),open=.45*(1.-deep)*(1.-deep);
        float sky=mix((ground+SKIN)/(roof+ground+2.*SKIN),.62,open)*exp(-.012*roof);
        src+=(above*sky+below*(1.-sky))*(1.-.30*sat(k*.02)*exp(-3.*deep));
#endif
        float keep=exp(-k*dt);
        vec3 add=src*(1.-keep);
        light+=left*(add*reach(air,s)+(1.-keep)*airlight(air,s));
        where+=left*(1.-keep)*s;weight+=left*(1.-keep);
        left*=keep;
        if(left<.008){left=0.;break;}
      }
    }
  }
  float cloudAt=weight>1e-4?where/weight:min(a>0.?a:far,120.);
  // Air in shade scatters less. Walk the ray and take away what the clouds hold back.
  vec3 lost=vec3(0.);
  if(shafts>0.&&(lowCover>0.||sheetDepth>0.)){
    float top=max(lowCover>0.?lowBase+.5*lowThick:0.,sheetDepth>0.?sheetHeight:0.);
    float end=eye<top?min(far,leave(r,mu,R0+top)):0.;
    end=min(end,REACH);
    vec3 before=vec3(0.);
    for(int i=0;i<18;i++){
      float x1=(float(i)+1.)/18.,t1=end*x1*x1,x=(float(i)+ign)/18.,t=end*x*x;
      vec3 now=airlight(air,t1);
      vec3 p=vec3(0.,r,0.)+d*t;
      // A separate layer carries premultiplied radiance. Air in the
      // unobstructed background belongs to the host. Subtracting its
      // shadow here would darken even transparent cloud edges.
      float front=sat((sqrt(cloudAt/max(end,1.e-6))-x1)*18.+1.);
      float seen=separate>.5&&dome<.5?front*(1.-left):(t>cloudAt?left:1.);
      lost+=seen*max(now-before,0.)*(1.-lit(p,climb(eye,mu,t),.25+t*.01));
      before=now;
    }
  }
  frag=vec4(light-lost*shafts,left);
  info=vec4(cloudAt,0.,0.,1.);
}
#endif
#ifdef RESOLVE
// Build a full-size picture from small ones. Each frame's rays pass through a
// different part of every small pixel, and older frames are carried along to
// where their clouds have moved.
uniform sampler2D fresh,freshInfo,past;
uniform float blend,lift,keepAll;
uniform vec4 pastView[2];
uniform vec2 frameSize,nudge,drift;
out vec4 frag;
void main(){
  vec2 f=uv*frameSize-nudge;
  ivec2 at=ivec2(floor(f)),top=ivec2(frameSize)-1;
  at=clamp(at,ivec2(0),top);
  vec4 mean=vec4(0.),sq2=mean,now=mean;float n=0.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
    ivec2 q=clamp(at+ivec2(x,y),ivec2(0),top);
    vec4 c=texelFetch(fresh,q,0);
    vec2 o=vec2(at+ivec2(x,y))+.5-f;
    float w=exp(-2.6*dot(o,o));
    now+=w*c;n+=w;mean+=c/9.;sq2+=c*c/9.;
  }
  now/=n;
  // How close this frame's ray came to the middle of this pixel.
  vec2 o=vec2(at)+.5-f;
  float hit=exp(-5.*dot(o,o));
  vec4 dev=sqrt(max(sq2-mean*mean,0.));
  float t=texelFetch(freshInfo,at,0).r;
  vec3 p=viewRay(uv)*t;
  p.xz-=drift;
  p.y+=lift;
  vec2 q=pastUV(p,pastView);
  if(blend>=1.||min(q.x,q.y)<0.||max(q.x,q.y)>1.){frag=now;return;}
  vec4 old=textureLod(past,q,0.);
  if(keepAll<.5)old=clamp(old,mean-2.5*dev-1e-3*abs(mean),mean+2.5*dev+1e-3*abs(mean));
  frag=mix(old,now,min(1.,blend*(.25+1.5*hit)));
}
#endif
