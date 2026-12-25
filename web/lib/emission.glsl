// Shared by pressure waves, the air shed from the flanks and airborne spray.
uniform sampler2D voyage;
struct Emission{
  vec2 pos;
  float speed,angle;
  vec4 motion;
  vec2 hit;
  vec4 velocity;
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
  vec4 v=textureLod(bowState,uv+vec2(0.,side<0.?.5:.75),0.);
  return Emission(pos,speed,angle,motion,side<0.?impact.rb:impact.ga,v);
}
float chineStart(Emission e){
  // The forward end of the wetted surface retreats as the bow lifts.
  float froude2=sq(e.speed)/(9.81*waterline.y);
  return pressure.x-1.72*froude2/(.25+froude2)+.54*e.hit.x;
}
