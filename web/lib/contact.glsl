// The normal includes its envelope and interference between pressure
// sources. Filtering the result carries height and tilt together.
uniform sampler2D wavePatch;
uniform vec2 wakeStep;
out vec4 frag;
vec2 wave(ivec2 p){
  vec2 w=texelFetch(wavePatch,p,0).rg;
#ifdef PLANING
  // Converging fronts break instead of piling up without bound.
  w.r=.49*tanh(w.r/.49);
#endif
  return w;
}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  int n=textureSize(wavePatch,0).x;
  if(p.x==0||p.x==n-1||p.y%n==0||p.y%n==n-1){frag=vec4(0.);return;}
  ivec2 x=ivec2(1,0),z=x.yx;
  vec2 c=wave(p);
  vec2 slope=vec2(wave(p-x).r-wave(p+x).r,wave(p-z).r-wave(p+z).r)/(2.*wakeStep);
#ifdef PLANING
  c.y+=breaking*.59*smoothstep(.29,.67,length(slope))*smoothstep(.005,.14,c.x);
#endif
  frag=vec4(c.x,slope,c.y);
}
