// Rain before the eye. Drops fill a box around it that repeats in all directions, so each only
// needs its number and the time: where it is now follows from its speed and the wind.
// Farther rain only dims the view: see rainFog in storm.js.
out vec2 disc;
flat out vec4 mist;
uniform float rainBox,rainLeast,rainRate,rainTime,rain;
uniform vec2 rainWind,rainEye;
float some(int i,int k){
  uint h=uint(i)*1664525u+uint(k)*2654435769u;
  h=(h^(h>>15u))*2246822519u;h=(h^(h>>13u))*3266489917u;
  return float(h^(h>>16u))/4294967296.;
}
void main(){
  int id=gl_InstanceID;
  // Small drops are common and large ones rare. They fall faster the larger they are (Atlas et al. 1973).
  float wide=min(5.5,rainLeast-log(1.-.995*some(id,3))/rainRate);
  float fall=9.65-10.3*exp(-.6*wide);
  // Whole boxes in RAIN_AGAIN seconds, so the clock can start over without a jump.
  float unit=rainBox/4096.;
  vec3 v=vec3(rainWind.x+.9*(some(id,4)-.5),-fall,rainWind.y+.9*(some(id,5)-.5));
  v=unit*floor(v/unit+.5);
  vec3 seed=vec3(some(id,0),some(id,1),some(id,2));
  vec3 eye=vec3(rainEye.x,height,rainEye.y);
  // Most of the box lies ahead.
  vec3 ahead=ray(vec2(0.));
  vec3 middle=.4*rainBox*ahead;
  vec3 q=fract(seed+v*(rainTime/rainBox)-(eye+middle)/rainBox)-.5;
  vec3 at=middle+rainBox*q;
  float range=length(at);
  // The shutter is open for a while, and the drop draws a line.
  vec3 path=v*min(.016,.16/length(v));
  disc=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;
  vec4 a=projectView(at-.5*path),b=projectView(at+.5*path);
  vec3 sides=smoothstep(.5,.4,abs(q));
  float seen=sides.x*sides.y*sides.z*smoothstep(.25,.8,range);
  if(a.w<.2||b.w<.2||seen<=0.){gl_Position=vec4(2.,2.,2.,1.);mist=vec4(0.);return;}
  float metres=.001*wide;
  float pixel=range/focal*(540./size.y); // metres
  float drawn=max(metres,1.15*pixel);
  // To a camera the line is so faint, a few parts in a hundred, that rain is hardly there. The eye
  // follows the drops and sees more.
  float share=.55*sqrt(metres/drawn);
  // A drop shows nearly the whole view around it, upside down: mostly the sky, which is brightest overhead.
  vec3 light=(1.05+.5*some(id,6))*seaLight()/PI;
  mist=vec4(encode(simCamera(light)),share*seen*exp(-.0004*rain*range));
  vec2 scale=focal/vec2(270.*size.x/size.y,270.);
  vec2 A=a.xy/a.w/scale,B=b.xy/b.w/scale;
  vec2 along=normalize(B-A+1e-7);
  float radius=.5*1.5*drawn/range;
  vec2 place=mix(A,B,.5+.5*disc.y)+along*disc.y*radius+vec2(-along.y,along.x)*disc.x*radius;
  float w=mix(a.w,b.w,.5+.5*disc.y);
  gl_Position=vec4(place*scale*w,w-.2,w);
}
