// Which triangle of the sea each pixel shows. Most triangles cover only a few pixels, and a
// GPU shades whole 2x2 blocks for each one, so shading while drawing them would run
// water.glsl several times per pixel. Draw only their numbers here and shade once after.
// One strip per row of the mesh, two triangles per cell.
#ifdef SEA_VERTEX
uniform sampler2DArray corners;
uniform ivec2 grid;
flat out uint number;
void main(){
  ivec2 at=ivec2(gl_VertexID>>1,gl_InstanceID+(gl_VertexID&1));
  gl_Position=projectView(texelFetch(corners,ivec3(at,0),0).xyz);
  // LEADING is the place of the flat vertex in each triangle: 0 the first, 2 the last.
  number=uint(gl_InstanceID*2*grid.x+gl_VertexID-LEADING+1);
}
#else
flat in uint number;
out uvec4 frag;
void main(){frag=uvec4(number);}
#endif
