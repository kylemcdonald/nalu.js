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
uniform float capGrain,sinceNewest,capAge,capLimit,capLip,capSpread,capSwell,capDecay;
// Once a crest breaks, it goes on below the limit that made it break, so its trail holds together.
// How hard it pressed a little earlier is found where it then stood.
float spilling(int i,float since,float own,vec2 at){
  float most=own;
  for(int j=1;j<4&&i+j<=moments;j++){
    float ago=since+capStep*float(j-1);
    most=max(most,textureLod(past,vec3(at-ago*capRun/tiles.x,(newest-i-j+1+2*moments)%moments),0.).r-.1*capSpread*ago/capStep);
  }
  return min(most,own+max(0.,capLimit-capLip));
}
// Dense foam goes within about a second, thin foam lasts longer. So every crest that turns white
// leaves some foam, a weak one a little and a strong one more.
float fresh(float age){return (capLimit-capLip)*exp(-age/(.25*capDecay));}
// What the holes of froth.glsl take from a patch of this age, on about half of its water.
float torn(float age){return 1.3*opened(age/capDecay)*capAge*capDecay;}
float share(float over,float soft){return 1.-exp(-1.5*soft*log(1.+exp(min(over/soft,40.))));}
float shown(float left,float holes,float soft){
  float over=(left-capLimit)/capSpread;
  return .5*(share(over,soft)+share(over-holes/capSpread,soft));
}
// Strength that is left, its age times a weight, for the far sea the share of white water, and the
// weight. Where foam lies next to clear water the age of the foam counts, or old foam gets a fresh rim.
out vec4 frag;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  vec2 here=gl_FragCoord.xy/float(N),drift=wander(here,capRun,capGrain)/tiles.x;
  // What came after the newest moment is read from the waves of now.
  vec2 most=vec2(spilling(0,sinceNewest,swept(sinceNewest),here)+fresh(0.),0.);
  // Water that breaks again is fresh, though more may be left of harder breaking before. A crest
  // that passes without breaking leaves older foam alone. So it counts how white each of them is.
  float swells=sq(capSwell/capSpread),soft=sqrt(.03+.3*swells),sure=most.x,best=shown(most.x,0.,soft);
  float life=capStep*float(moments-1);
  for(int i=0;i<moments;i++){
    float age=sinceNewest+capStep*float(i);
    // The last moments go out gently.
    vec2 from=here-age*drift;
    float own=textureLod(past,vec3(from,(newest-i+moments)%moments),0.).r,lost=capAge*age-fresh(age)+2.*capSpread*sq(max(0.,age/life-.75)*4.),holes=torn(age);
    if(own+capLimit-capLip-lost<=sure)continue;
    float left=spilling(i+1,capStep,own,from)-lost;
    float seen=shown(left,holes,soft)*thinned(age/capDecay);
    if(seen>best)best=seen,sure=max(sure,left-holes),most=vec2(left,age);
  }
  float over=(most.x-capLimit)/capSpread,aged=most.y/capDecay,left=shown(most.x,torn(most.y),soft);
  float lip=1./(1.+exp(1.7*(capLip-pressed(p))/(capSpread*sqrt(.02+swells))));
  vec2 rest=drained(left,aged);
  // What froth.glsl tears out of a patch takes the rest.
  float weight=exp2(clamp(5.*over,-9.,9.));
  frag=vec4(most.x,most.y*weight,.66*whitened(2.1*lip+rest.x,rest.y,aged),weight);
}
#endif
