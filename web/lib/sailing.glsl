layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 material;
out vec3 pWorld;
out vec3 normalWorld;
out vec4 pigment;
out vec3 local;
uniform float mirrorBoat;
vec3 orient(vec3 p,float trim,float list){
  p.xy=turn(list)*p.xy;
  p.yz=turn(trim)*p.yz;
  p.xz=turn(yacht.z)*p.xz;
  return p;
}
void main(){
  vec3 motion=texelFetch(bowState,ivec2(0,0),0).xyz;
  float heave=motion.x,trim=motion.y,list=motion.z;
  vec3 p=position;
  if(material.w==2.){
    float flap=.022*sin(p.y*4.1-clock*4.6+p.z)*sin(clock*1.4+p.y);
    p.x+=flap*smoothstep(.3,1.5,abs(p.z-.7));
  }
  local=p;

  pWorld=orient(p,trim,list)+vec3(yacht.x,heave,yacht.y);
  normalWorld=orient(normal,trim,list);
  pigment=material;
  vec3 pos=pWorld;
  if(mirrorBoat>1.5){gl_Position=vec4(solarProject(pWorld),1.);return;}
  if(mirrorBoat>.5)pos.y=-pos.y;
  gl_Position=projectView(pos-vec3(boat.x,height,boat.y));
}
