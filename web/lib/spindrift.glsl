// Spray blown off breaking crests. A place on the grid runs along with the waves, so the crest
// it stands on now is the one its puff came from a moment ago. Nothing has to be remembered.
#ifdef SPRAY_VERTEX
out vec2 disc;
flat out vec4 mist;
flat out vec3 torn; // how ragged the puff is along its flight, and where it reads the noise
uniform float rainTime,rainFog,sprayStrong,sprayCell;
uniform vec2 sprayRun,sprayWind,sprayFrom;
uniform ivec2 sprayCorner;
const int WIDE=96;
float some(ivec2 c,int k){
  uint h=uint(c.x)*1664525u+uint(c.y)*22695477u+uint(k)*2654435769u;
  h=(h^(h>>15u))*2246822519u;h=(h^(h>>13u))*3266489917u;
  return float(h^(h>>16u))/4294967296.;
}
void main(){
  ivec2 at=ivec2(gl_InstanceID%WIDE,gl_InstanceID/WIDE),c=(at+sprayCorner)&4095;
  // Whole lives in 4096 s, so the clock can start over without a jump.
  float lives=floor(4096.*mix(.75,1.5,some(c,0))),beat=rainTime*lives/4096.+some(c,1),life=mod(floor(beat),lives);
  float age=fract(beat)*4096./lives;
  int n=8*int(life);
  vec2 pos=(sprayFrom+vec2(at)+vec2(some(c,n+2),some(c,n+3)))*sprayCell;
  gl_Position=vec4(2.,2.,2.,1.);mist=vec4(0.);torn=vec3(0.);disc=vec2(0.);
  float range=length(pos),reach=.5*float(WIDE)*sprayCell;
  vec2 edge=abs(vec2(at)/float(WIDE)*2.-1.);
  // The wide grid takes over where the fine one ends.
  float share=smoothstep(1.,.75,max(edge.x,edge.y))*(sprayCell<1.?1.:smoothstep(20.,45.,range));
  if(share<=0.)return;
  float lod=log2(max(.25,.004*range))+8.;
  vec2 world=seaCoords(pos+boat),swellPos=swellCoords(pos+boat);
  float torn_=breaker(world,swellPos,lod,untile(world,range));
  float strength=share*min(1.,1.6*sprayStrong*smoothstep(.3,.85,torn_)*(.35+some(c,n+4)));
  if(strength<.02)return;
  vec3 lip=heave(pos,range,.25,lod);
  bool drop=(at.x+at.y)%3==0&&sprayCell<1.;
  // The wind takes hold of fine spray within a moment. It rises with the air over the crest.
  float late=drop?.55:.3,pulled=age-late*(1.-exp(-age/late));
  float up=(drop?.6+1.9*some(c,n+5):.3+.9*some(c,n+5))*min(1.5,.06*length(sprayWind));
  vec2 blown=sprayWind*(.55+.6*some(c,n+6))-sprayRun;
  vec3 v=vec3(blown*(1.-exp(-age/late)),up-(drop?6.:2.2)*age).xzy;
  vec3 center=vec3(pos.x,-height,pos.y)+lip+vec3(blown*pulled,.1+up*age-(drop?3.:1.1)*age*age).xzy;
  float away=length(center);
  float radius=drop?.012+.02*some(c,n+7):(.16+.85*age)*(.6+.8*some(c,n+7))*sqrt(sprayCell/.9);
  float pixel=away/focal*(540./size.y);
  float drawn=max(radius,.8*pixel);
  float fade=smoothstep(0.,.08,age)*sq(max(0.,1.-age*lives/4096.))*smoothstep(drop?.6:2.,drop?2.5:9.,away);
  float solid=strength*fade*(drop?.9:.95/(1.+1.6*age))*radius/drawn*exp(-.001*rainFog*away);
  // As white as foam, and brighter where the sun stands behind it.
  vec3 light=.8*simCamera(seaLight())/PI+.4*simSun()/PI*sq(max(0.,dot(normalize(center),sun())));
  mist=vec4(encode(light),solid);
  torn=vec3(drop?0.:1.,float(c.x&63)*3.7+17.*some(c,n+2),float(c.y&63)*5.3);
  disc=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;
  vec2 scale=focal/vec2(270.*size.x/size.y,270.);
  vec4 a=projectView(center),b=projectView(center+(drop?.016:.035)*v);
  if(a.w<.25||b.w<.25){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec2 A=a.xy/a.w/scale,along=b.xy/b.w/scale-A;
  float stretch=length(along),wide=drawn/away;
  along/=max(stretch,1e-6);
  // A puff that flies past is drawn out into threads, one that flies at the eye is round.
  if(!drop){
    float past=min(1.2,stretch/wide);
    stretch=1.3*past*wide;
    torn.x=2.3*(1.+1.3*past)/(1.+2.5*past);
  }
  vec2 place=A+disc.x*along*(wide+stretch)+disc.y*vec2(-along.y,along.x)*wide;
  gl_Position=vec4(place*scale*a.w,a.w-.2,a.w);
}
#else
in vec2 disc;
flat in vec4 mist;
flat in vec3 torn;
layout(location=0) out vec4 frag;
#ifdef GEOMETRY
layout(location=1) out vec4 relief;
#endif
void main(){
  float soft=sq(max(0.,1.-dot(disc,disc)));
  // A puff is ragged: threads of drops with air between them.
  if(torn.x>0.)soft*=smoothstep(.12,.88,.6*noise(torn.yz+disc*vec2(torn.x,2.3))+.4*noise(torn.zy+disc*vec2(2.5*torn.x,5.9)))*1.5;
  frag=vec4(mist.rgb,mist.a*soft);
#ifdef GEOMETRY
  relief=vec4(0.);
#endif
}
#endif
