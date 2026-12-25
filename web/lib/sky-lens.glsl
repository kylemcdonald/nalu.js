// From scene light to the numbers a camera records. The curves were measured
// on the footage (analysis/camera_curve.py, analysis/drone_exposure.py).
in vec2 uv;
out vec4 frag;
uniform sampler2D scene,displayLut,domeMap,iceMap,shadowMap;
uniform float inspect; // 1 the dome, 2 the ice from above, 3 the shade cast by low clouds
uniform float rods; // how far night has taken colour from the eye
uniform float gain,colour,blueHue,falloff,response,asShown,soften;
uniform vec3 white;
uniform vec2 frameSize;
const vec3 LUMA=vec3(.2126,.7152,.0722);
const float LX[11]=float[11](-10.,-8.5,-7.,-6.,-5.,-4.,-3.,-2.,-1.2,-.5,.3);
const float LY[11]=float[11](-.0799,.0076,.0388,.0836,.1583,.2720,.4177,.5965,.7740,.8767,.9965);
const float DX[11]=float[11](-12.3906,-8.5303,-6.3882,-5.0282,-3.8189,-2.8453,-2.0080,-1.2869,-.5978,-.0199,.5595);
const float DY[11]=float[11](.0157,.0627,.1255,.1961,.2941,.4118,.5490,.6667,.7843,.8824,.9725);
float along(float x,float X[11],float Y[11]){
  int i=0;
  for(int j=1;j<10;j++)if(x>X[j])i=j;
  return mix(Y[i],Y[i+1],(x-X[i])/(X[i+1]-X[i]));
}
vec3 to2020(vec3 c){return mat3(.6274,.0691,.0164,.3293,.9195,.0880,.0433,.0114,.8956)*c;}
vec3 record(vec3 x){
  x*=white*gain;
  x=mix(x,dot(x,vec3(.11,.62,.27))*vec3(.94,1.,1.12),.93*rods);
  // Cameras draw deep blue nearer to cyan or violet than it is. Grays do not move.
  x.g+=blueHue*(x.b-x.r);
  x=max(mix(vec3(dot(x,LUMA)),x,colour),0.);
  if(response>3.5){ // a plain camera: sRGB with a soft shoulder
    x=1.-exp(-1.35*x);
    return mix(12.92*x,1.055*pow(x,vec3(1./2.4))-.055,step(.0031308,x));
  }
  if(response>2.5){ // the drone
    vec3 e=log2(max(x,1e-5));
    return vec3(along(e.r,DX,DY),along(e.g,DX,DY),along(e.b,DX,DY));
  }
  if(response>1.5){ // Rec.709 look
    vec3 e=log2(max(to2020(x),1e-4));
    vec3 c=vec3(along(e.r,LX,LY),along(e.g,LX,LY),along(e.b,LX,LY));
    float l=dot(c,LUMA);
    return l+(c-l)*1.1094;
  }
  if(response>.5){ // HLG
    x=to2020(x);
    return mix(sqrt(3.*x),.17883277*log(max(12.*x-.28466892,1e-6))+.55991073,step(1./12.,x));
  }
  return pow(x,vec3(1./2.2));
}
vec3 shown(vec3 c){
  c=clamp(c,0.,1.)*32.;
  float b=floor(min(c.b,31.));
  vec2 p=vec2((b*33.+c.r+.5)/1089.,(c.g+.5)/33.);
  return mix(textureLod(displayLut,p,0.).rgb,textureLod(displayLut,p+vec2(33./1089.,0.),0.).rgb,c.b-b);
}
void main(){
  vec3 c=vec3(0.);
  if(inspect>.5){
    vec2 q=(uv*2.-1.)*vec2(frameSize.x/frameSize.y,1.);
    if(inspect<1.5){ // the whole sky as a disc: straight up in the middle, ahead at the top
      float r=length(q)/.94;
      vec2 u=vec2(.5+atan(q.x,q.y)/6.2831853,sqrt(clamp(1.-r,0.,1.)));
      c=clamp(record(textureLod(domeMap,u,0.).rgb),0.,1.);
      if(asShown>.5)c=shown(c);
      c=mix(vec3(.043,.082,.125),c,smoothstep(1.,.996,r));
    }else if(inspect<2.5){
      vec4 a=texture(iceMap,q*.5+.5);
      c=mix(vec3(.06,.14,.24),vec3(1.),clamp((a.r+.8*a.g)*1.1,0.,1.));
    }else{
      float t=exp(-textureLod(shadowMap,q*.25+.5,0.).r);
      c=mix(vec3(.07,.13,.2),vec3(1.,.94,.8),t);
    }
    frag=vec4(c,1.);
    return;
  }
  if(soften>0.){
    float n=0.;
    for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++){
      float w=exp(-.5*float(x*x+y*y)/(soften*soften));
      c+=w*min(texelFetch(scene,clamp(ivec2(gl_FragCoord.xy)+ivec2(x,y),ivec2(0),ivec2(frameSize)-1),0).rgb,vec3(3e4));n+=w;
    }
    c/=n;
  }else c=texelFetch(scene,ivec2(gl_FragCoord.xy),0).rgb;
  c=clamp(record(c),0.,1.);
  vec2 p=(uv-.5)*vec2(540.*frameSize.x/frameSize.y,540.)/vec2(530.,475.);
  c*=max(.3,1.-falloff*dot(p,p));
  if(asShown>.5)c=shown(c);
  c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;
  frag=vec4(c,1.);
}
