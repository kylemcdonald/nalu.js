in vec2 offset;
flat in vec4 energy;
flat in vec2 phase;
flat in int source;
uniform float foamLifetime,wakeStep;
out vec4 frag;
float remaining(float seconds){
  return foamLifetime>0.?exp(-seconds/foamLifetime):0.;
}
void main(){
  float d=offset.x/energy.w,age=energy.z;
  float h,air,film=0.;
  if(source<2){
    // The ridge peels off the hull with a tight tip over a longer back.
    // Let that tip spread into the shoulder as the wave travels out.
    float young=(1.-smoothstep(.18,2.1,age))*smoothstep(2.5,4.5,energy.w/wakeStep);
    float shoulder=bell(d*(d>0.?1.48+.2*young:.76));
    float crest=mix(shoulder,bell(d*3.1),.29*young);
    h=crest-.64*bell((d+1.71)*.92)+.31*bell(d+3.36);
    air=(bell((d+.12)/1.21)+.12*bell(d+2.53))*exp(-age*phase.y);
    // Integrate deposition along the normal to this moving front. For
    // any fixed water parcel, passage stays constant as age increases.
    // Unlike storing rendered frames this also works after a seek.
    float distanceRun=phase.x*age+offset.x;
    float passage=max(0.,distanceRun)/max(.001,phase.x);
    float elapsed=max(0.,age-passage);
    float swept=smoothstep(-.23,.24,distanceRun)*(1.-smoothstep(-.45,.08,offset.x));
    float born=exp(-phase.y*passage)*swept;
    film=.61*born*remaining(elapsed);
  }else if(source==2){
    float across=.5*sq(offset.x)/max(.65,phase.y);
    float along=offset.y*(.65+.08*age);
    h=bell(d)*cos(phase.x*(along-phase.y+across));
    air=0.;
  }else{
    // A depression just off the transom and a rising turbulent boil.
    h=bell(d)*(-1.37+2.28*smoothstep(.05,.49,age));
    float jet=bell(.89*d);
    float broken=exp(-age*.94);
    air=jet*broken*exp(-age*.28);
    film=jet*(1.-broken)*remaining(age);
  }
  vec2 wave=vec2(h,air)*energy.xy*bell(offset.y);
  frag=vec4(wave,wave.x*smoothstep(.8,1.6,age),film*energy.y*bell(offset.y));
}
