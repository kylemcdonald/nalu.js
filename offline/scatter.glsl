// Follow light backward through nalu's own low clouds. This is compiled after sky-common.glsl
// and sky-cloud.glsl, so the density, the light volumes and the network's inputs are the ones
// the sky draws with. Lengths are in km; x and z are relative to the eye.
uniform int seed,points;    // points: how many lie along each side of the square of points
uniform sampler2D spotMap,rayMap;
uvec3 state;
vec3 random(){
  state=state*1664525u+1013904223u;
  state.x+=state.y*state.z;state.y+=state.z*state.x;state.z+=state.x*state.y;
  state^=state>>16u;
  state.x+=state.y*state.z;state.y+=state.z*state.x;state.z+=state.x*state.y;
  return (vec3(state>>8u)+.5)/16777216.;
}
void sow(){state=uvec3(gl_FragCoord.xy,seed);random();}
vec3 bounce(vec3 d,vec3 u){
  float g=u.z<.55?.86:u.z<.85?.5:-.25,c=(1.+g*g-sq((1.-g*g)/(1.-g+2.*g*u.x)))/(2.*g);
  vec3 t=normalize(cross(d,abs(d.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),b=cross(d,t);
  float s=sqrt(max(0.,1.-c*c)),a=2.*PI*u.y;
  return normalize(c*d+s*(cos(a)*t+sin(a)*b));
}
const float DETAIL=.012; // finest noise that the walks can see
// Walk to the next droplet along d (delta tracking). 1: met one. 0: left the layer. -1: gave up.
int travel(inout vec3 p,vec3 d,inout int budget){
  float most=1.2*lowDense;
  for(;budget>0;budget--){
    float h=p.y/lowThick;
    Patches P=patchesAt(p.xz);
    float clear=.85*clearAt(P,clamp(h,0.,1.))*lowCell;
    if(clear>.5/most){
      p+=d*clear;
      if(p.y<=0.||p.y>=lowThick)return 0;
      continue;
    }
    vec3 u=random();
    p-=d*log(u.x)/most;
    if(p.y<=0.||p.y>=lowThick)return 0;
    if(sampleDensity(patchesAt(p.xz),p.xz,p.y/lowThick,DETAIL,dryness(p.xz))*lowDense>u.y*most)return 1;
  }
  return -1;
}
#ifdef SPOTS
// Points as a camera meets them: the first droplet along a line of sight into the layer.
layout(location=0) out vec4 spot; // where, and the width of the filter there
layout(location=1) out vec4 ray;  // line of sight, and 1 if it met a cloud
void main(){
  sow();
  vec3 u=random(),v=random();
  float a=2.*PI*u.x,y=(u.y<.6?1.:-1.)*max(.01,u.z*u.z),r=sqrt(1.-y*y);
  vec3 d=vec3(r*cos(a),y,r*sin(a)),p=vec3((v.xy-.5)*60.,y>0.?1e-5:lowThick-1e-5).xzy;
  int budget=1500,met=travel(p,d,budget);
  spot=vec4(p,.01*pow(14.,v.z));
  ray=vec4(d,met>0?1.:0.);
}
#endif
#ifdef INPUTS
layout(location=0) out vec4 a;
layout(location=1) out vec4 b;
layout(location=2) out vec4 c; // depth toward the sun, and 1 where the sky would light this point
void main(){
  ivec2 at=ivec2(gl_FragCoord.xy);
  vec4 spot=texelFetch(spotMap,at,0),ray=texelFetch(rayMap,at,0);
  float h=spot.y/lowThick,dry=dryness(spot.xz);
  Patches P=patchesAt(spot.xz);
  float rho=ray.w>0.&&dry<1.?sampleDensity(P,spot.xz,h,spot.w,dry):0.;
  if(rho<=.002){a=b=c=vec4(0.);return;}
  Setting s=settingAt(P,spot.xz,h,spot.w,dry,rho,1.,dot(ray.xyz,sun));
  a=s.a;b=s.b;c=vec4(s.front,1.,0.,0.);
}
#endif
#ifdef WALK
// One path for each pixel. x: sunlight that met more than one droplet, for one unit of sun.
// y: 1 if the path left through the top. z: 1 if it was cut short.
out vec4 frag;
void main(){
  sow();
  ivec2 at=ivec2(gl_FragCoord.xy)%points;
  vec4 spot=texelFetch(spotMap,at,0),ray=texelFetch(rayMap,at,0);
  frag=vec4(0.);
  if(ray.w<=0.)return;
  vec3 p=spot.xyz,d=ray.xyz;
  int budget=6000,met=1;
  for(int i=0;i<3000;i++){
    d=bounce(d,random());
    met=travel(p,d,budget);
    if(met<1)break;
    vec3 q=p;
    int shade=400;
    if(travel(q,sun,shade)==0)frag.x+=dropPhase(dot(d,sun));
  }
  frag.y=met==0?(p.y>=lowThick?1.:0.):.5;
  frag.z=met==0?0.:1.;
}
#endif
