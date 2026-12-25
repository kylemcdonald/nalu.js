// Reconstruct short sections of the two diverging wave trains and the wash.
// Each packet starts in the boat's frame at emission, then travels in the
// water's frame. This lets a new turn run right across an older wave.
uniform sampler2D voyage;
out vec2 offset;
flat out vec4 energy; // height, foam, age and spreading width
flat out int source;
void main(){
  int strip=gl_InstanceID/5, lane=gl_InstanceID%5;
  source=lane/2; // bow, stern, screw
  float side=lane%2==0?-1.:1.;
  float time=(float(strip)+.5)/3.; // units of a hull sample
  float age=time/12.;
  int i=int(time);
  vec4 a=texelFetch(voyage,ivec2(i,0),0);
  vec4 b=texelFetch(voyage,ivec2(i+1,0),0);
  vec2 pos=mix(a.xy,b.xy,fract(time));
  float speed=length(b.xy-a.xy)*12.;
  float angle=a.z+atan(sin(b.z-a.z),cos(b.z-a.z))*fract(time);
  vec2 uv=vec2((time+.5)/float(textureSize(bowState,0).x),.125);
  float yawRate=textureLod(bowState,uv,0.).w;
  vec4 impact=textureLod(bowState,uv+vec2(0.,.25),0.);
  vec2 hit=side<0.?impact.rb:impact.ga;
  float drive=smoothstep(.25,5.8,speed);
  float planing=smoothstep(2.,9.,speed);
  vec2 origin,normal;
  float h,air,width;
  float spread=.51+.084*age; // along a crest
  if(source<2){
    bool bow=source==0;
    // The forward end of the wetted chine retreats as the bow rises.
    origin=bow?vec2(side*.66,1.64-.96*planing+.54*hit.x):vec2(side*.72,-3.26);
    // A front moving at c crosses the track at the speed of its source.
    // Include the sideways velocity of each end as the boat comes about.
    float c=(bow?2.06:1.62)*wakeWidth;
    float forward=clamp((c-side*yawRate*origin.y)/max(speed,.5),-.72,.86);
    normal=vec2(side*sqrt(1.-forward*forward),forward);
    origin+=normal*c*age;
    float load=bow?.68+.4*hit.x+1.06*hit.y:1.+.18*side*yawRate;
    width=(bow?.285:.33)+.086*age;
    h=load*(bow?.168:.197)*exp(-.145*age)*smoothstep(0.,.17,age);
    // White water peels off the chines. Older swells mostly show in relief.
    air=load*(bow?1.68:1.14)*exp(-age*(bow?.73:.59));
  }else{
    // Momentum of the propeller jet decays quickly in the surrounding sea.
    origin=vec2(yawRate*1.1,-3.83);
    origin.y-=1.75*planing*(1.-exp(-age*1.8));
    normal=vec2(1.,0.);
    width=wakeWidth*(.395+.58*sqrt(age)+.077*age);
    spread=.59+.23*age;
    h=.096*exp(-1.21*age);
    air=2.48*exp(-.56*age)+.36*exp(-.19*age);
  }
  // Integrate per metre of travel, with a normalized Gaussian along the
  // front. The last seconds drain smoothly before leaving the history.
  float weight=speed/36.*.56419/spread*drive*(1.-smoothstep(8.,12.,age));
  energy=vec4(weight*h*wakeHeight,weight*air*breaking,age,width);
  vec2 corner=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;
  offset=vec2((source==2?2.4:4.7)*width,2.55)*corner;
  vec2 q=origin+normal*offset.x+vec2(-normal.y,normal.x)*offset.y*spread;
  gl_Position=vec4((pos+turn(angle)*q)*2./wakeSize.xy,0.,1.);
}
