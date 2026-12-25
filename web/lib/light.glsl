// Covers the picture, and reads the light that is the same for all of it.
flat out vec3 frameSun,frameSea;
void main(){
  frameSun=simSun();
  frameSea=seaLight();
  gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);
}
