// Superpose the steady displacement of a translating hull (wake.js)
// and the waves it radiates as it pitches and rolls in a moving sea.
in vec2 uv;
out vec2 frag;
uniform sampler2D wakeField;
uniform bool steady;

// Interpolate the disturbance at the time it left each side of the hull.
float radiated(int side,vec2 q,float speed){
  vec4 keel=vec4(0.,.15,3.45,1.03);
  vec2 r=q-keel.xy;
  float width=keel.w*sqrt(max(0.,1.-sq(sq(min(1.,abs(r.y)/keel.z)))));
  r.x*=side==0?-1.:1.;
  float gap=length(vec2(max(0.,abs(r.y)-keel.z),abs(r.x)))-width;
  if(gap>=4.6 || r.x<0.)return 0.;
  // Effective group of metre-scale gravity waves. Older rings originate
  // further aft. Let steady translation dominate above the wave speed.
  float c=1.26;
  float age=max(0.,gap)/c;
  float z=q.y+speed*age;
  float end=max(0.,abs(z-keel.y)-keel.z);
  float d=length(vec2(max(0.,abs(r.x)-width),end));
  float delay=(.5+12.*min(5.,d/c))/float(textureSize(bowState,0).x);
  vec4 v=textureLod(bowState,vec2(delay,(2.5+float(side))*.25),0.);
  float velocity=v.x;
  float aft=stationAt(side,0).y;
  for(int k=1;k<4;k++){
    float fore=stationAt(side,k).y;
    velocity=mix(velocity,v[k],smoothstep(aft,fore,z));
    aft=fore;
  }
  float decay=exp(-.56*d)*inversesqrt(1.+3.*d);
  return -.064*velocity*decay*(1.-smoothstep(2.4,4.6,max(gap,d)));
}
void main(){
  vec2 q=vec2((uv.x-.5)*wakeSize.x,uv.y*wakeSize.y+wakeSize.z-wakeSize.y)-.5*wakeSize.xy/vec2(textureSize(wakeField,0));
  float speed=yacht.w;
  float h=0.,air=0.;
  if(steady){
    vec4 f=textureLod(wakeField,uv,0.);
    float bow=3.1;
    float age=max(0.,bow-q.y)/max(.4,speed);
    vec2 hit=impactAt(q.x,age);
    float early=impactAt(q.x,age+.25).x+impactAt(q.x,max(0.,age-.25)).x;
    float lift=.5*hit.x+.25*early;
    h=f.x*(.82+min(.9,4.5*hit.y));
    air=f.a*breaking*(.42+2.*lift);
  }
  if(abs(q.x)<8. && abs(q.y)<10.){
    for(int side=0;side<2;side++)
      h+=radiated(side,q,speed)*(1.-.82*smoothstep(.1,1.8,speed));
  }
  frag=vec2(h*wakeHeight,air);
}
