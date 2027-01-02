uniform ivec2 grid;
uniform float debugView;
uniform float clearance; // the eye above the water right under it
uniform float skim;      // 1 for a free camera close over the waves, which stand all around it
uniform float lowest;    // how far the deepest troughs lie below the mean sea
// One pixel per corner of the mesh. sea.glsl draws its triangles from this and water.glsl
// shades them, so a corner shared by six triangles is only worked out once.
layout(location=0) out vec4 corner; // position from the eye, and the size of a mesh cell
layout(location=1) out vec4 rest;   // where that point of the sea rests, for the wind waves and the swell
layout(location=2) out vec4 behind; // light in the water behind it, against a level sea: see lightBehind
layout(location=3) out vec4 airy;   // and the light that bubbles add to it
uniform sampler2D chart,airMap;
// Light reaches the eye from all along the bent line of sight into the water. Add it up in
// two kinds of water, as if it were scattered once: from the sun (x, y) and from the whole sky
// (z, w). The result is the logarithm against the same view of a level sea, 0 where there is no wave.
// Here the sun comes in where the chart says, so a wave lights up from the far side.
const vec2 MURKY=vec2(.06,.4); // what is lost per metre
vec4 lightBehind(vec3 v,out vec4 airy){
  airy=vec4(0.);
  float range=length(v),near=1.-smoothstep(.45*CHART,.9*CHART,range);
  if(charted<=0.||near<=0.)return vec4(0.);
  v/=range;
  vec2 at=v.xz*range;
  vec4 here=textureLod(chart,chartPlace(at),0.);
  vec3 n=normalize(vec3(-here.z,1.,-here.w)),s=waterSun(),up=vec3(0.,1.,0.);
  v.y=min(v.y,-.01);
  float facing=dot(n,v);
  if(facing>-.05)n=normalize(n-v*(facing+.05));
  vec3 w=refract(v,n,1./WATER),level=refract(v,up,1./WATER),down=-refract(-s,up,1./WATER);
  float in_=s.y*enters(s.y)/down.y;
  vec4 sum=vec4(0.),flat_=vec4(0.);
  float t=0.,veil=0.; // veil: how much air the line of sight has passed
  for(int i=0;i<9;i++){
    float dt=.14*exp2(.8*float(i)),mid=t+.5*dt;
    t+=dt;
    float deep=-level.y*mid;
    flat_+=dt*vec4(in_*forward(dot(level,down))*exp(-MURKY*(mid+deep/down.y)),exp(-MURKY*(mid+1.2*deep)));
    vec3 q=vec3(at.x,here.x,at.y)+w*mid,u=down;
    vec4 c=textureLod(chart,chartPlace(q.xz),0.);
    deep=c.x-q.y;
    // At the back of a crest, the surface mirrors the line of sight down again. Turn it softly:
    // corners of the same triangle may lie on both sides.
    float back=sat(.5-3.*deep/dt);
    vec3 l=reflect(w,normalize(vec3(-c.z,1.,-c.w)));
    deep=abs(deep);
    q.y=c.x-deep;
    float way=deep/u.y;
    for(int k=0;k<2;k++){
      c=textureLod(chart,chartPlace(q.xz+u.xz*min(way,25.)),0.);
      way=max(0.,c.x-q.y)/max(u.y,.2);
      u=-refract(-s,normalize(vec3(-c.z,1.,-c.w)),1./WATER);
    }
    float sunny=c.y/max(.2,u.y);
    vec4 comes=dt*vec4(sunny*exp(-MURKY*(mid+way)),exp(-MURKY*(mid+1.2*deep)));
    sum+=comes*vec4(vec2(mix(forward(dot(w,u)),forward(dot(l,u)),back)),1.,1.);
    if(crestAir>0.){
      float air=AIR*crestAir*textureLod(airMap,chartPlace(q.xz),0.).r*exp(-deep/AIR_DEEP);
      veil+=.5*dt*air;
      airy+=comes*air*exp(-.3*veil)*vec4(vec2(13.*mix(bubble(dot(w,u)),bubble(dot(l,u)),back)),30.,30.);
      veil+=.5*dt*air;
    }
  }
  airy=near*log(1.+airy/flat_);
  return near*log((sum+.004*flat_)/(1.004*flat_));
}
void main(){
  vec2 uv=floor(gl_FragCoord.xy)/vec2(grid);
  float x=(uv.x-.5)*540.*size.x/size.y*1.16;
  // Pointing straight down, tan(-pi/2) can wrap to the opposite infinity.
  float top=pitch< -1.5707?315.:min(315.,270.-level-focal*tan(pitch));
  float refine=.68*(1.-smoothstep(254.,315.,top));
  float f=mix(uv.y,uv.y*uv.y,refine);
  vec2 yz=elevation(vec2(0.,mix(top,-350.,f)));
  float y=max(.04,-yz.x);
  // Close over the waves, lay the rows out from the water under the eye instead of the mean sea,
  // and let them reach some metres past every side of the view: waves lean in from there,
  // further the higher and sharper the swell.
  float lean=max(3.,6.5*lowest*swellSharp);
  float over=mix(height,clearance,skim);
  vec2 flat_=vec2(x,yz.y)*over/y;
  float spread=1.;
  if(skim>0.){
    // Where the sea lies lower than the water under the eye, the edges of the view meet it further
    // out. Rows that go on to the horizon already reach far enough.
    float drop=max(0.,height+lowest-over),down=smoothstep(290.,315.,top);
    float near=smoothstep(.62,1.,uv.y),far=smoothstep(.38,0.,uv.y);
    float ahead=max(top<315.?lean:0.,drop*max(0.,yz.y)/y*down);
    float behind=max(lean,drop*max(0.,-yz.y)/y);
    float more=max(0.,ahead-lean)*far;
    float aside=lean+down*abs(x)/focal*(drop*max(0.,-sin(pitch))+more*cos(pitch));
    spread+=skim*(more+max(0.,behind-lean)*near)/max(1.,length(flat_));
    flat_.x+=skim*aside*(2.*uv.x-1.);
    flat_.y+=skim*(ahead*far-behind*near);
  }
  vec2 pos=turn(spin)*flat_;
  rest=vec4(seaCoords(pos+boat),swellCoords(pos+boat));
  // Project the actual vertex spacing onto the mean sea plane. Each
  // displacement is band limited to the size of a mesh cell in metres.
  float dx=1.16*540.*size.x/(size.y*float(grid.x));
  float dy=(top+350.)*mix(1.,2.*uv.y,refine)/float(grid.y);
  float cell=spread*over/y*max(dx,dy*length(vec2(x*cos(pitch),focal))/y);
  // Far off, the edge of a wave is finer than a pixel and would flicker as the camera moves.
  // The mesh keeps only what is broader than a few of its cells there; the shading has the rest.
  float coarser=loosen>0.?mix(.48,5.,smoothstep(.13,1.,cell)*smoothstep(24.,68.,length(pos))):.48;
  float lod=log2(max(coarser*cell,.00001)*float(N));
  vec3 offset=heave(pos,length(pos),cell,lod);
  if(boatEnabled)offset.y+=wakeSurface(pos+boat+offset.xz,cell).x;
  // Keep a closed perimeter off screen even with the lens just above
  // the crests. Only the extra rows and columns outside the view taper.
  offset*=1.-(1.-skim)*smoothstep(.90,1.,abs(uv.x*2.-1.));
  offset*=1.-(1.-skim)*smoothstep(.84,1.,uv.y);
  if(top>=315.)offset*=smoothstep(0.,.055,uv.y);
  offset.y=min(offset.y,mix(.91*height,1e4,skim));
  vec3 v=vec3(pos.x,-height,pos.y)+offset;
  if(motorBoat&&debugView==0.&&length(v.xz+boat-yacht.xy)<4.5){
    // Deflect overtopping peaks just outside the gunwale. The dry hull
    // cut in sea.glsl can then meet the side below the rubbing strip.
    vec3 local=skiffLocal(v);
    vec3 shape=skiffAt(local.z);
    float end=texelFetch(skiffShape,ivec2(0),0).x;
    float gap=max(abs(local.x)-shape.x,abs(local.z)+end);
    v.y-=max(0.,local.y-shape.z+.075)*(1.-smoothstep(.06,.47,gap));
  }
  corner=vec4(v,lod);
  behind=lightBehind(v,airy);
}
