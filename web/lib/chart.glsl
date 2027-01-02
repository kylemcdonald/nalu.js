// A chart of the sea around the eye, seen from above and finer close by: how high the water
// stands, how much sunlight goes in there, its slope, and the air under its crests. One unit of
// light is the sun on a surface that faces it. mesh.glsl finds the light behind each wave with it.
uniform float charted; // 1 where the eye is low enough for it
// Half its width in metres, how much finer it is close by, asinh of both, and its points along a side.
uniform vec4 chartSize;
vec2 chartPlace(vec2 at){return .5+asinh(at*chartSize.y)/(2.*chartSize.z);}
vec2 chartPoint(vec2 uv){return sinh(chartSize.z*(2.*uv-1.))/chartSize.y;}
float chartCell(vec2 at){ // metres between its points
  return 2.*chartSize.z/(chartSize.y*chartSize.w)*sqrt(1.+dot(at,at)*sq(chartSize.y));
}
float chartNear(float range){return 1.-smoothstep(.45*chartSize.x,.9*chartSize.x,range);}
const float WATER=1.34; // refractive index
float enters(float c){ // share of the light that goes in at this angle
  float t=sqrt(1.-(1.-c*c)/(WATER*WATER)),a=(c-WATER*t)/(c+WATER*t),b=(t-WATER*c)/(t+WATER*c);
  return 1.-.5*(a*a+b*b);
}
// The sun for the water. At the horizon it still has to come in from above.
vec3 waterSun(){return normalize(vec3(sin(sunX)*cos(sunH),max(sin(sunH),.03),cos(sunX)*cos(sunH)));}
// How much light a cubic metre of sea water turns by an angle with this cosine.
float forward(float c){return .00134*pow(1.0208-c,-1.9)+.00334;}
// Bubbles hang under crests that are about to break, where the waves press the surface together.
// `west` to `north` tell how far the waves carried the water at four points `wide` apart.
uniform float crestAir;
const float AIR=4.,AIR_DEEP=.5,AIR_WIDE=.6; // scatters per metre at most, fades in metres of depth
float airIn(vec2 west,vec2 east,vec2 south,vec2 north,float wide){
  vec2 x=(east-west)/wide,z=(north-south)/wide;
  return smoothstep(1.2,1.7,(1.-x.x)*(1.-z.y)-x.y*z.x);
}
float bubble(float c){return .0221/pow(1.7225-1.7*c,1.5);} // how they turn light: forward, for the most part
#ifdef HEIGHTS
out vec4 frag;
void main(){
  vec2 at=chartPoint(gl_FragCoord.xy/chartSize.w),from=at;
  float cell=chartCell(at),lod=log2(.8*cell*float(N));
  vec3 to=vec3(0.);
  for(int i=0;i<4;i++){
    to=heave(from,length(from),cell,lod);
    from=at-to.xz;
  }
  frag=vec4(to,1.);
}
#endif
#ifdef SUNLIGHT
uniform sampler2D heights;
layout(location=0) out vec4 frag;
layout(location=1) out float air;
vec3 carried(vec2 at){ // how far the waves moved the water that is here now
  vec2 p=chartPlace(at)*chartSize.w-.5,f=fract(p);
  ivec2 a=ivec2(floor(p)),top=ivec2(chartSize.w)-1;
#define TALL(x,y) texelFetch(heights,clamp(a+ivec2(x,y),ivec2(0),top),0).xyz
  return mix(mix(TALL(0,0),TALL(1,0),f.x),mix(TALL(0,1),TALL(1,1),f.x),f.y);
}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),top=ivec2(chartSize.w)-1,a=max(p-1,ivec2(0)),b=min(p+1,top);
  vec2 at=chartPoint(gl_FragCoord.xy/chartSize.w),wide=chartPoint((vec2(b)+.5)/chartSize.w)-chartPoint((vec2(a)+.5)/chartSize.w);
  float h=texelFetch(heights,p,0).y;
  vec2 slope=vec2(texelFetch(heights,ivec2(b.x,p.y),0).y-texelFetch(heights,ivec2(a.x,p.y),0).y,
    texelFetch(heights,ivec2(p.x,b.y),0).y-texelFetch(heights,ivec2(p.x,a.y),0).y)/wide;
  vec3 s=waterSun(),n=normalize(vec3(-slope.x,1.,-slope.y));
  float c=max(0.,dot(n,s)),open=1.,t=chartCell(at);
  // Other waves stand before a low sun.
  float rise=s.y/length(s.xz);
  if(c>0.&&rise<1.5)for(int i=0;i<14;i++){
    t*=1.45;
    vec2 q=at+t*s.xz/length(s.xz);
    open=min(open,.5+(h+t*rise-carried(q).y)/(.04+.06*t));
    if(open<=0.||max(abs(q.x),abs(q.y))>chartSize.x)break;
  }
  frag=vec4(h,c>0.?c*enters(c)*clamp(open,0.,1.):0.,slope);
  air=0.;
  if(crestAir>0.){
    // Sharp crests are narrower than the far cells: average over each, or the air breaks up into spots.
    float cell=chartCell(at);
    vec2 d=vec2(max(.5*AIR_WIDE,.5*cell),0.);
    for(int i=0;i<9;i++){
      ivec2 k=ivec2(i%3,i/3)-1;
      vec2 q=at+.7*cell*vec2(k);
      air+=float((2-abs(k.x))*(2-abs(k.y)))/16.*airIn(carried(q-d).xz,carried(q+d).xz,carried(q-d.yx).xz,carried(q+d.yx).xz,2.*d.x);
    }
  }
}
#endif
