in vec2 offset;
flat in vec4 energy;
flat in vec2 phase;
flat in int source;
out vec4 frag;
void main(){
  float d=offset.x/energy.w,age=energy.z;
  float h,air;
  if(source<2){
    // A steep outer face, a hollow, then the smaller returning crest.
    float crest=bell(d*(d>0.?1.28:.835));
    h=crest-.64*bell((d+1.71)*.92)+.31*bell(d+3.36);
    air=bell((d+.12)/1.21)+.15*bell(d+2.53);
  }else if(source==2){
    float across=.5*sq(offset.x)/max(.65,phase.y);
    float along=offset.y*(.65+.08*age);
    h=bell(d)*cos(phase.x*(along-phase.y+across));
    air=0.;
  }else{
    // A depression just off the transom and a rising turbulent boil.
    h=bell(d)*(-1.37+2.28*smoothstep(.05,.49,age));
    air=bell(.89*d);
  }
  vec2 wave=vec2(h,air)*energy.xy*bell(offset.y);
  frag=vec4(wave,wave.x*smoothstep(.8,1.6,age),wave.y*exp(-age*.75));
}
