// Covers the picture, and reads the light that is the same for all of it.
flat out vec3 frameShare,frameSun,frameSea,frameLevel[LEVELS];
flat out vec2 frameLow;
void main(){
  vec4 s=texelFetch(simLight,ivec2(0),0),all=texelFetch(simLight,ivec2(1,0),0);
  frameSun=simCamera(s.rgb*mix(s.a,1.,cloudShade));
  frameLow=mix(vec2(1.),vec2(s.a,all.a),cloudShade);
  frameSea=seaLight();
  frameShare=s.rgb*max(0.,sun().y)/max(all.rgb,vec3(1e-9));
  for(int i=0;i<LEVELS;i++)frameLevel[i]=simCamera(texelFetch(simLight,ivec2(3+i,0),0).rgb);
  gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);
}
