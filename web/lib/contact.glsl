// Break the surface itself in turbulent water, before computing normals
// and filtering. Height is independent of the amount of visible whiteness.
uniform sampler2D wavePatch;
uniform float wakeStep;
in vec2 uv;
layout(location=0) out vec4 frag;
layout(location=1) out vec4 bubbles;
vec3 wave(ivec2 p){
  vec4 w=texelFetch(wavePatch,p,0);
  if(w.g>0.&&wakeTurbulence>0.){
    vec2 pos=(vec2(p)+.5)*wakeStep-.5*wakeGrid.z+wakeGrid.xy;
    // Fresh entrained air drives the chop. Draining foam does not lift
    // the surface again or slide with the passing crest.
    float strength=wakeTurbulence*(1.-exp(-1.43*w.g));
    vec2 twist=vec2(noise(pos*1.18+clock*.43),noise(turn(1.91)*pos*1.61-clock*.29))-.5;
    vec2 displacement=twist*.28*strength;
    w.rg=textureLod(wavePatch,wakeUV(pos+displacement),0.).rg;
    float roll=noise(turn(.37)*pos*1.74+vec2(.38,-.48)*clock)-.5;
    float boil=noise(turn(-.85)*pos*3.42+vec2(-.92,.71)*clock+1.43*roll)-.5;
    w.r+=strength*wakeHeight*(.112*roll+.073*boil);
    w.g*=1.+wakeTurbulence*(.55*roll+.36*boil);
  }
  // Converging waves break instead of piling up without bound.
  return vec3(.49*tanh(w.r/.49),w.ga);
}
void main(){
  int n=textureSize(wavePatch,0).x;
  ivec2 p=ivec2(uv*float(n));
  if(p.x==0||p.x==n-1||p.y==0||p.y==n-1){frag=bubbles=vec4(0.);return;}
  ivec2 x=ivec2(1,0),z=x.yx;
  vec3 c=wave(p);
  vec3 dx=(wave(p-x)-wave(p+x))/(2.*wakeStep);
  vec3 dz=(wave(p-z)-wave(p+z))/(2.*wakeStep);
  vec2 slope=vec2(dx.x,dz.x);
  c.y+=breaking*.26*smoothstep(.29,.67,length(slope))*smoothstep(.005,.14,c.x);
  frag=vec4(c.x,slope,c.y);
  bubbles=vec4(c.yz,dx.z,dz.z);
}
