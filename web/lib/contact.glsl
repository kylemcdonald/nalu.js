// The normal includes its envelope and interference between pressure
// sources. Filtering the result carries height and tilt together.
uniform sampler2D wavePatch;
uniform vec2 wakeStep;
out vec4 frag;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  int n=textureSize(wavePatch,0).x;
  if(p.x==0||p.x==n-1||p.y%n==0||p.y%n==n-1){frag=vec4(0.);return;}
  ivec2 x=ivec2(1,0),z=x.yx;
  vec2 c=texelFetch(wavePatch,p,0).rg;
  vec2 slope=vec2(texelFetch(wavePatch,p-x,0).r-texelFetch(wavePatch,p+x,0).r,
                  texelFetch(wavePatch,p-z,0).r-texelFetch(wavePatch,p+z,0).r)/(2.*wakeStep);
  frag=vec4(c.x,slope,c.y);
}
