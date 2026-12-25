uniform sampler2D soundings;
out vec4 frag;
vec2 pairAt(int i,int j){
  return vec2(texelFetch(soundings,ivec2(i,j),0).r,texelFetch(soundings,ivec2(i,j+1),0).r);
}
vec3 balance(int i){
  vec2 aft=pairAt(i,0),mid=pairAt(i,2),fore=pairAt(i,4);
  vec2 beam=.25*(aft+fore)+.5*mid;
  return vec3(.5*(beam.x+beam.y),dot(fore-aft,vec2(.5/4.75)),(beam.x-beam.y)/1.53);
}
// Causal, damped response to the hydrostatic plane. Roll takes longer
// to settle than heave. Index increases backwards by 1/12 s.
vec3 attitudeAt(int i){
  vec3 sum=vec3(0.),total=vec3(0.);
  for(int k=0;k<16;k++){
    float t=(float(k)+.5)/12.;
    vec3 w=t*exp(-t*vec3(8.3,6.1,3.8));
    sum+=w*balance(i+k);
    total+=w;
  }
  vec3 plane=sum/total;
  return vec3(plane.x-immersion,atan(plane.y),radians(heel)+.85*atan(plane.z));
}
vec2 contactAt(int i,vec3 plane){
  return pairAt(i,6)-(plane.x+3.02*sin(plane.y)+vec2(.395,-.395)*sin(plane.z));
}
// Sample the vertical displacement of each station relative to the
// rigid hull. A uniform lift (a long swell) produces little radiation.
vec4 relativeWater(int i,int side,vec3 plane){
  vec4 water;
  for(int k=0;k<4;k++){
    vec2 xz=stationAt(side,k);
    water[k]=pairAt(i,2*k)[side]-dot(vec3(1.,xz),vec3(plane.x,-sin(plane.z),sin(plane.y)));
  }
  return water;
}
void main(){
  int i=min(int(gl_FragCoord.x),textureSize(soundings,0).x-20);
  vec3 plane=attitudeAt(i);
  if(gl_FragCoord.y<1.){frag=vec4(plane,1.);return;}
  if(gl_FragCoord.y>2.){
    int side=int(gl_FragCoord.y)-2;
    vec4 v=(relativeWater(i,side,plane)-relativeWater(i+2,side,attitudeAt(i+2)))*6.;
    frag=.4*tanh(v/.4);
    return;
  }
  vec2 submergence=contactAt(i,plane);
  vec2 entry=(submergence-contactAt(i+2,attitudeAt(i+2)))*6.;
  // Upwash at the flared bow. Convert incident normal velocity to
  // pressure head, then test which side of the lip is breaking.
  vec2 face=(pairAt(i,6)-pairAt(i,4))/.7-plane.y;
  vec2 impact=max(vec2(0.),.69*yacht.w+1.72*entry+.57*yacht.w*face);
  vec2 head=impact*impact/19.62;
  vec2 jet=clamp(.53*head+.31*(submergence-.15),.002,.24);
  vec2 white=smoothstep(.026,.128,jet)*smoothstep(.05,.23,submergence);
  frag=vec4(white,jet);
}
