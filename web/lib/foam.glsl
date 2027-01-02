// The foam of whitecaps. It stays on the water where a crest broke, so it is found in the past of
// each parcel of water. One texel of the wind sea is one parcel: its waves are worked out again
// for moments a fraction of a wave period apart, and each picture takes the breaking that left
// most foam until now. The moments lie at fixed times, so every picture finds the same ones.
uniform sampler2D inputMap;
uniform float chop,capStep;
uniform vec2 capRun; // metres per second, in the frame of the wind waves
vec2 push(ivec2 p){return chop*texelFetch(inputMap,(p%N+N)%N,0).zw;}
// How much smaller the waves press the area of a parcel.
float pressed(ivec2 p){
  ivec2 x=ivec2(1,0),z=x.yx;
  float r=.5*float(N)/tiles.x;
  vec2 u=(push(p+x)-push(p-x))*r,v=(push(p+z)-push(p-z))*r;
  return 1.-(1.+u.x)*(1.+v.y)+u.y*v.x;
}
// The hardest a parcel was pressed in the last `span` seconds. In so short a time crests only run
// on, so what broke on a parcel then stands a little further along their way now.
float swept(float span){
  vec2 way=span*capRun*float(N)/tiles.x;
  int count=int(clamp(ceil(.8*length(way)),1.,24.));
  float most=-1e3;
  for(int i=0;i<=count;i++)most=max(most,pressed(ivec2(floor(gl_FragCoord.xy+way*float(i)/float(count)))));
  return most;
}
#ifdef MOMENT
out float frag;
// Back to the moment before. The picture just before this moment swept the same stretch from
// the same waves, so nothing jumps when this one takes over.
void main(){frag=swept(capStep);}
#else
uniform sampler2DArray past;
uniform int newest,moments;
uniform float sinceNewest,capAge,capLimit,capLip,capSpread,capSwell,capDecay;
// Strength that is left, its age times a weight, for the far sea the share of white water, and the
// weight. Where foam lies next to clear water the age of the foam counts, or old foam gets a fresh rim.
out vec4 frag;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  // What came after the newest moment is read from the waves of now.
  vec2 most=vec2(swept(sinceNewest),0.);
  float life=capStep*float(moments-1);
  for(int i=0;i<moments;i++){
    float age=sinceNewest+capStep*float(i);
    float left=texelFetch(past,ivec3(p,(newest-i+moments)%moments),0).r-capAge*age;
    // The last moments go out gently.
    left-=2.*capSpread*sq(max(0.,age/life-.75)*4.);
    if(left>most.x)most=vec2(left,age);
  }
  float swells=sq(capSwell/capSpread),over=(most.x-capLimit)/capSpread,soft=sqrt(.03+.3*swells),aged=most.y/capDecay;
  float left=1.-exp(-1.5*soft*log(1.+exp(min(over/soft,40.))));
  float lip=1./(1.+exp(1.7*(capLip-pressed(p))/(capSpread*sqrt(.02+swells))));
  vec2 rest=drained(left,aged);
  // The holes that froth.glsl tears into a patch take the rest.
  float weight=exp2(clamp(5.*over,-9.,9.));
  frag=vec4(most.x,most.y*weight,.6*whitened(2.1*lip+rest.x,rest.y,aged),weight);
}
#endif
