// Break the surface itself in turbulent water, before computing normals
// and filtering. Height is independent of the amount of visible whiteness.
uniform sampler2D wavePatch;
uniform vec2 wakeStep;
out vec4 frag;
vec2 wave(ivec2 p){
  vec4 w=texelFetch(wavePatch,p,0);
  if(w.g>0.&&wakeTurbulence>0.){
    vec2 pos=(vec2(p)+.5)*wakeStep-.5*wakeGrid.z+wakeGrid.xy;
    // Intersecting eddies lift patches of the crest by a few centimetres.
    // The fourth channel weights recently entrained air more strongly.
    float strength=wakeTurbulence*(1.-exp(-.54*w.g-1.7*w.a));
    vec2 twist=vec2(noise(pos*1.18+clock*.43),noise(turn(1.91)*pos*1.61-clock*.29))-.5;
    vec2 displacement=twist*.28*strength;
    w=textureLod(wavePatch,wakeUV(pos+displacement),0.);
    float roll=noise(turn(.37)*pos*1.74+vec2(.38,-.48)*clock)-.5;
    float boil=noise(turn(-.85)*pos*3.42+vec2(-.92,.71)*clock+1.43*roll)-.5;
    w.r+=strength*wakeHeight*(.112*roll+.073*boil);
    w.g*=1.+wakeTurbulence*(.55*roll+.36*boil);
  }
  // Converging waves break instead of piling up without bound.
  return vec2(.49*tanh(w.r/.49),w.g);
}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  int n=textureSize(wavePatch,0).x;
  if(p.x==0||p.x==n-1||p.y==0||p.y==n-1){frag=vec4(0.);return;}
  ivec2 x=ivec2(1,0),z=x.yx;
  vec2 c=wave(p);
  vec2 slope=vec2(wave(p-x).r-wave(p+x).r,wave(p-z).r-wave(p+z).r)/(2.*wakeStep);
  c.y+=breaking*.59*smoothstep(.29,.67,length(slope))*smoothstep(.005,.14,c.x);
  frag=vec4(c.x,slope,c.y);
}
