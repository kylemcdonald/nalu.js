// The waves and airborne spray share the same moving source. Interpolate
// the heading on the shorter arc even when atan crossed its branch cut.
uniform sampler2D voyage;
struct Emission{
  vec2 pos;
  float speed,angle;
  vec4 motion;
  vec2 hit;
};
Emission emitted(float age,float side){
  float time=age*12.;
  int i=int(time);
  vec4 a=texelFetch(voyage,ivec2(i,0),0);
  vec4 b=texelFetch(voyage,ivec2(i+1,0),0);
  vec2 pos=mix(a.xy,b.xy,fract(time));
  float speed=length(b.xy-a.xy)*12.;
  float angle=a.z+atan(sin(b.z-a.z),cos(b.z-a.z))*fract(time);
  vec2 uv=vec2((time+.5)/float(textureSize(bowState,0).x),.125);
  vec4 motion=textureLod(bowState,uv,0.);
  vec4 impact=textureLod(bowState,uv+vec2(0.,.25),0.);
  vec2 hit=side<0.?impact.rb:impact.ga;
  return Emission(pos,speed,angle,motion,hit);
}
float chineStart(Emission e){
  return 1.64-.96*smoothstep(2.,9.,e.speed)+.54*e.hit.x;
}
