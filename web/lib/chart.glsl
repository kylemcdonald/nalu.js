// A chart of the sea around the eye, seen from above and finer close by: how high the water
// stands, how much sunlight goes in there, and its slope. One unit of light is the sun on a
// surface that faces it. mesh.glsl finds the light behind each wave with it.
uniform float charted; // 1 where the eye is low enough for it
const float CHART=70.,CURVE=27.2899; // half the width in metres, and sinh(4)
vec2 chartPlace(vec2 at){return .5+.125*asinh(at*(CURVE/CHART));}
vec2 chartPoint(vec2 uv){return (CHART/CURVE)*sinh(8.*uv-4.);}
float chartCell(vec2 at,float cells){ // metres between its points
  return 8.*CHART/(CURVE*cells)*sqrt(1.+dot(at,at)*sq(CURVE/CHART));
}
const float WATER=1.34; // refractive index
float enters(float c){ // share of the light that goes in at this angle
  float t=sqrt(1.-(1.-c*c)/(WATER*WATER)),a=(c-WATER*t)/(c+WATER*t),b=(t-WATER*c)/(t+WATER*c);
  return 1.-.5*(a*a+b*b);
}
// The sun for the water. At the horizon it still has to come in from above.
vec3 waterSun(){return normalize(vec3(sin(sunX)*cos(sunH),max(sin(sunH),.03),cos(sunX)*cos(sunH)));}
// How much light a cubic metre of sea water turns by an angle with this cosine.
float forward(float c){return .00134*pow(1.0208-c,-1.9)+.00334;}
#ifdef HEIGHTS
out vec4 frag;
void main(){
  vec2 at=chartPoint(gl_FragCoord.xy/vec2(CELLS)),from=at;
  float cell=chartCell(at,CELLS),lod=log2(.8*cell*float(N));
  vec3 to=vec3(0.);
  for(int i=0;i<4;i++){
    to=heave(from,length(from),cell,lod);
    from=at-to.xz;
  }
  frag=vec4(to.y,0.,0.,1.);
}
#endif
#ifdef SUNLIGHT
uniform sampler2D heights;
out vec4 frag;
float tall(vec2 at){
  vec2 p=chartPlace(at)*CELLS-.5,f=fract(p);
  ivec2 a=ivec2(floor(p)),top=ivec2(CELLS)-1;
#define TALL(x,y) texelFetch(heights,clamp(a+ivec2(x,y),ivec2(0),top),0).r
  return mix(mix(TALL(0,0),TALL(1,0),f.x),mix(TALL(0,1),TALL(1,1),f.x),f.y);
}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),top=ivec2(CELLS)-1,a=max(p-1,ivec2(0)),b=min(p+1,top);
  vec2 at=chartPoint(gl_FragCoord.xy/vec2(CELLS)),wide=chartPoint((vec2(b)+.5)/CELLS)-chartPoint((vec2(a)+.5)/CELLS);
  float h=texelFetch(heights,p,0).r;
  vec2 slope=vec2(texelFetch(heights,ivec2(b.x,p.y),0).r-texelFetch(heights,ivec2(a.x,p.y),0).r,
    texelFetch(heights,ivec2(p.x,b.y),0).r-texelFetch(heights,ivec2(p.x,a.y),0).r)/wide;
  vec3 s=waterSun(),n=normalize(vec3(-slope.x,1.,-slope.y));
  float c=max(0.,dot(n,s)),open=1.,t=chartCell(at,CELLS);
  // Other waves stand before a low sun.
  float rise=s.y/length(s.xz);
  if(c>0.&&rise<1.5)for(int i=0;i<14;i++){
    t*=1.45;
    vec2 q=at+t*s.xz/length(s.xz);
    open=min(open,.5+(h+t*rise-tall(q))/(.04+.06*t));
    if(open<=0.||max(abs(q.x),abs(q.y))>CHART)break;
  }
  frag=vec4(h,c>0.?c*enters(c)*clamp(open,0.,1.):0.,slope);
}
#endif
