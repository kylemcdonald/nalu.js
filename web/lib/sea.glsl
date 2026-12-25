// Which triangle of the sea each pixel shows. Most triangles cover only a few pixels, and a
// GPU shades whole 2x2 blocks for each one, so shading while drawing them would run
// water.glsl several times per pixel. Draw only their numbers here and shade once after.
// One strip per row of the mesh, two triangles per cell.
#ifdef SEA_VERTEX
uniform sampler2DArray corners;
uniform ivec2 grid;
flat out uint number;
#ifdef OPEN_HULL
out vec3 local;
#endif
void main(){
  ivec2 at=ivec2(gl_VertexID>>1,gl_InstanceID+(gl_VertexID&1));
  vec3 v=texelFetch(corners,ivec3(at,0),0).xyz;
  gl_Position=projectView(v);
#ifdef OPEN_HULL
  // Invert the rigid transform in sailing.glsl. Interpolating in this
  // frame also cuts triangles whose vertices are all outside the skiff.
  vec3 motion=texelFetch(bowState,ivec2(0,0),0).xyz;
  local=v+vec3(boat.x-yacht.x,height-motion.x,boat.y-yacht.y);
  local.xz=turn(-yacht.z)*local.xz;
  local.yz=turn(-motion.y)*local.yz;
  local.xy=turn(-motion.z)*local.xy;
#endif
  // LEADING is the place of the flat vertex in each triangle: 0 the first, 2 the last.
  number=uint(gl_InstanceID*2*grid.x+gl_VertexID-LEADING+1);
}
#else
flat in uint number;
out uvec4 frag;
#ifdef OPEN_HULL
in vec3 local;
// Keep the cut inside the outer skin of the chine (yamaha.js). Only
// water above the floor can reach the open interior.
bool inSkiff(){
  if(abs(local.x)>.9||abs(local.z)>3.49||local.y<-.045)return false;
  float t=local.z/3.5052,f=max(0.,t),a=max(0.,-t);
  float w=(.894-.065*a*a-.45*f*f-.22*pow(f,5.))*sqrt(1.-pow(f,33.))-.099*pow(a,55.);
  float floorY=-.021+.046*t*t+.51*pow(f,4.);
  return local.y>floorY-.005&&abs(local.x)<w*.851;
}
#endif
void main(){
#ifdef OPEN_HULL
  if(inSkiff())discard;
#endif
  frag=uvec4(number);
}
#endif
