uniform vec4 yacht,trail;
uniform sampler2D hullMirror,bowState,hullPose,yachtDepth;
uniform float foam,wakeWidth,wakeHeight,heel,immersion,breaking;
// Four pressure stations on each side of the waterline.
vec2 stationAt(int side,int station){
  if(motorBoat)
    return vec2(vec4(.61,.69,.58,.46)[station]*(side==0?-1.:1.),vec4(-2.8,-.9,.85,1.75)[station]);
  float x=vec4(.61,.98,.49,.395)[station]*(side==0?-1.:1.);
  return vec2(x,vec4(-2.43,0.,2.32,3.02)[station]);
}
// The same sun projection and irradiance drive the hull and entrained air.
vec3 solarProject(vec3 pos){
  vec3 right=vec3(cos(sunX),0.,-sin(sunX));
  vec3 up=cross(sun(),right);
  vec3 p=pos-vec3(yacht.x,motorBoat?.35:4.1,yacht.y);
  if(motorBoat)return vec3(dot(p,right),dot(p,up),-dot(p,sun()))/4.9;
  return vec3(dot(p,right)/6.,dot(p,up)/8.8,-dot(p,sun())/11.);
}
float sailLight(vec3 pos,float incidence){
  vec3 s=.5+.5*solarProject(pos);
  if(!boatEnabled||any(greaterThan(abs(s-.5),vec3(.498))))return 1.;
  float z=s.z-(.00063+.0012*(1.-abs(incidence)));
  float sum=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    float d=textureLod(yachtDepth,s.xy+vec2(i,j)/1024.,0.).r;
    sum+=smoothstep(-.0005,.0005,d-z);
  }
  // Woven sails transmit a little light.
  return mix(.07,1.,sum/9.);
}
vec3 skyIrradiance(){
  // The sky itself, averaged over wide parts of it.
  vec3 all=.4*skyLight(sunX+PI,.95,8.)+.3*skyLight(sunX+1.6,.5,8.)+.3*skyLight(sunX-1.6,.5,8.);
  return 1.25*pow(encode(all),vec3(2.2));
}
vec3 directLight(){
  return sunShown();
}
float oldTrail(float z){
  float d=max(-z,0.);
  float a=mix(0.,trail.x,smoothstep(0.,5.,d));
  a=mix(a,trail.y,smoothstep(5.,10.,d));
  a=mix(a,trail.z,smoothstep(10.,20.,d));
  return mix(a,trail.w,smoothstep(20.,40.,d));
}
vec2 relativeHull(vec2 pos){return turn(-yacht.z)*(pos-yacht.xy);}
float speedFactor(){return smoothstep(.05,1.96,yacht.w);}
// R/G = left and right air entrainment. B/A = corresponding pressure head.
// Older sections of the wake read the state at the time they were emitted.
vec2 impactAt(float offset,float age){
  vec4 pair=textureLod(bowState,vec2((.5+12.*max(0.,age))/float(textureSize(bowState,0).x),.375),0.);
  vec2 state=mix(pair.rb,pair.ga,smoothstep(-.24,.24,offset));
  return state*vec2(breaking,1.);
}
// The wake that the hulls' own shapes make (wake.js): height, slope across the course, slope
// along it, and foam. It lies in the frame of the boat, bent to where the boat has been.
uniform sampler2D wakeMap;
uniform vec3 wakeSize; // metres across and along, and how far ahead of the boat it reaches
vec4 wakeAt(vec2 q,float cell){
  q.x-=oldTrail(q.y);
  q.x/=wakeWidth;
  vec2 uv=vec2(q.x/wakeSize.x+.5,(q.y-wakeSize.z)/wakeSize.y+1.);
  if(any(greaterThan(abs(uv-.5),vec2(.498))))return vec4(0.);
  vec4 f=textureLod(wakeMap,uv+.5/vec2(textureSize(wakeMap,0)),max(0.,log2(cell/.08)));
  f.y/=wakeWidth;
  return f;
}
vec4 motorWake(vec2 pos,float cell){
  vec2 uv=pos/wakeSize.xy+.5;
  float edge=max(abs(uv.x-.5),abs(uv.y-.5));
  if(edge>=.494)return vec4(0.);
  float mip=log2(max(1.,cell*float(textureSize(wakeMap,0).x)/wakeSize.x));
  return (1.-smoothstep(.45,.494,edge))*textureLod(wakeMap,uv,mip);
}
vec3 wakeSurface(vec2 pos,float cell){
  if(motorBoat)return motorWake(pos,cell).xyz;
  vec3 wave=wakeAt(relativeHull(pos),cell).xyz;
  wave.yz=turn(yacht.z)*wave.yz;
  return wave;
}
// Across: noise, and the bend of the trail over the same distance at the narrowest wake.
const vec2 REACH=vec2(4.,1.);
vec3 foamFromHull(vec3 col,vec2 pos,vec2 q,float footprint,vec3 n,float sunlit){
  // Water stirred up long ago lies in larger, slower whirls: push the edges of the foam about.
  vec2 p=pos;
  float density,swirl,micro,fresh;
  if(motorBoat){
    // A previous pass can be ahead of us, or crossing under us. Anchor the
    // eddies to the water even while the boat changes heading.
    if(motorWake(pos,max(footprint,.41)).a<.001)return col;
    vec2 v=turn(.76)*p;
    vec2 eddy=vec2(fbm(.83*v+.113*clock),fbm(turn(-1.31)*v*1.08-.091*clock));
    vec2 carried=v+1.16*eddy;
    swirl=fbm(carried*1.96+vec2(.09,-.13)*clock);
    micro=fbm(carried*6.2+.135*clock+1.18*swirl);
    density=foam*motorWake(pos+.87*eddy+.19*vec2(swirl,micro),footprint).a;
    density*=max(.12,.83+1.61*swirl+1.09*micro);
    fresh=.8*smoothstep(.22,2.06,density);
    p=carried;
  }else{
    float bow=wakeSize.z-8.4,aft=max(0.,bow-q.y),age=aft/max(.4,yacht.w);
    p+=vec2(.07,.112)*age;
    vec2 far=abs(vec2((q.x-oldTrail(q.y))/wakeWidth,q.y-wakeSize.z+.5*wakeSize.y))-.5*wakeSize.xy;
    if(far.x>REACH.x||far.y>REACH.y)return col;
    swirl=fbm(p*.72+vec2(.08,-.07)*clock);
    micro=fbm(p*5.2+.09*clock+1.67*swirl);
    density=foam*wakeAt(q+vec2(1.6*swirl,1.1*micro)*min(.55,.05+.05*aft),max(footprint,.02+.006*aft)).w;
    density*=1.-.46*smoothstep(2.4,6.8,age);
    fresh=exp(-age*.55);
  }
  if(density<.003)return col;
  float flecks=(noise(p*35.+micro*3.5)-.5)*(1.-smoothstep(.01,.13,footprint));
  float bubbles=.66*swirl+.73*micro+.31*flecks;
  // As a bubble sheet drains, clear cells open in it and leave rims, stretched along the
  // course. The pattern keeps to the water, so the boat leaves it behind.
  vec2 lattice=(motorBoat?p:turn(-yacht.z)*p)*vec2(2.84,1.69)+1.83*vec2(swirl,micro)+.065*clock;
  float seam=abs(noise(lattice+vec2(.36*micro,.28*swirl))-.5+.32*micro+.14*swirl);
  float ribbon=1.-smoothstep(.012,.127,seam);
  ribbon=mix(ribbon,.304,smoothstep(.034,.24,footprint));

  float solid=smoothstep(.34,.95,density+(1.1-.5*fresh)*bubbles*sqrt(density));
  float lace=ribbon*smoothstep(.05,.42,density)*(.95-.35*fresh);
  float holes=(1.-fresh)*smoothstep(.035,.277,seam+.19*micro)*.8;
  float spray=max(solid*(1.-holes),lace);
  vec3 skyLight=skyIrradiance();
  float diffuse=max(0.,dot(n,sun()));
  vec3 light=skyLight*(.74+.26*n.y)+directLight()*(.711+.289*sunlit)*(.24+.76*diffuse);
  vec3 irradiance=sqrt(max(vec3(0.),light));
  vec3 white=(motorBoat?vec3(224,225,210):vec3(216,217,218))*mix(irradiance,sqrt(max(vec3(0.),skyLight+directLight()*.36)),.23)*(1.+.21*swirl+.146*micro+.128*flecks);
  // Bubbles still under water scatter light back through it.
  vec3 aerated=vec3(88,147,172)*irradiance;
  if(motorBoat){
    col=mix(col,vec3(104,165,166)*irradiance,.44*smoothstep(.025,.88,density));
    spray*=.95;
  }else col=mix(col,aerated,.22*smoothstep(.02,.7,density));
  return mix(col,white,sat(spray));
}
vec3 churn(vec3 col,vec3 surfacePoint,float footprint,vec3 n,vec3 reflected){
  vec2 pos=surfacePoint.xz;
  vec2 q=relativeHull(pos);
  float aft=3.63-q.y;
  if(motorBoat && dot(q,q)>81.)
    return foam>0.?foamFromHull(col,pos,q,footprint,n,1.):col;
  if(aft< -10.||aft>85.||abs(q.x)>26.)return col;
  vec3 eyeRay=normalize(surfacePoint-vec3(boat.x,height,boat.y));
  float distanceAhead=dot(yacht.xy-pos,eyeRay.xz)/max(.02,dot(eyeRay.xz,eyeRay.xz));
  if(distanceAhead>0.){
    vec3 bounce=mix(eyeRay,reflected*vec3(1.,-1.,1.),.81);
    vec4 uv=projectView(surfacePoint-vec3(boat.x,height,boat.y)+bounce*distanceAhead);
    vec2 tex=.5+.5*uv.xy/max(.02,uv.w);
    if(all(lessThan(abs(tex-.5),vec2(.496)))){
      vec4 mirror=textureLod(hullMirror,tex,clamp(log2(1.+distanceAhead*.54),.3,4.));
      float F=.16+.58*pow(1.-sat(-dot(eyeRay,n)),4.);
      col+=F*(mirror.rgb*vec3(166,180,198)-col*mirror.a);
    }
  }
  float waterline=bell(q.x/1.55)*bell(q.y/3.52);
  float sunlit=sailLight(surfacePoint,n.y);
  col*=1.-.52*waterline-.28*(1.-sunlit)*smoothstep(.0,.28,sunH);
  if(foam>0.)col=foamFromHull(col,pos,q,footprint,n,sunlit);
  return col;
}
