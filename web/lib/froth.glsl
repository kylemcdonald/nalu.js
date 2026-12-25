// Air trapped below the surface, a broken white sheet on top, and the
// small-scale relief of that sheet. These affect reflection as well as colour.
struct Froth{
  vec2 slope;
  float air,cover,light;
};
const Froth clearWater=Froth(vec2(0.),0.,0.,1.);

Froth aeration(vec2 pos,float footprint){
  // A previous pass can be ahead of the boat. Sample in the water's
  // frame and let slower eddies fold the advancing fronts into filaments.
  if(foam<=0.||wakeField(pos,max(footprint,.45)).a<.001)return clearWater;
  vec2 v=turn(.76)*pos;
  vec2 eddy=vec2(fbm(.83*v+.113*clock),fbm(turn(-1.31)*v*1.08-.091*clock));
  vec2 p=v+1.06*eddy;
  float swirl=fbm(p*1.96+vec2(.09,-.13)*clock);
  float micro=fbm(p*6.2+.135*clock+1.18*swirl);
  float density=foam*wakeField(pos+.79*eddy+.16*vec2(swirl,micro),footprint).a;
  density*=max(.12,.88+1.5*swirl+1.07*micro);
  if(density<.003)return clearWater;

  // Clumps of bubbles and centimetre-scale froth on the larger boils.
  // Different rates shear the layers past one another, never with the hull.
  vec2 local=pos+.16*eddy+.034*vec2(swirl,micro);
  vec3 coarse=lumps(local,12.7,.38,vec2(.92,-.61),footprint);
  vec3 fine=lumps(local,31.3,-.95,vec2(-1.42,1.21),footprint);
  vec3 grain=lumps(local,72.,1.25,vec2(2.3,1.74),footprint);
  float bubbles=.66*swirl+.64*micro+.26*coarse.z+.24*fine.z+.19*grain.z;
  float fresh=.72*smoothstep(.28,2.56,density);
  // Clear cells open up as the sheet drains, leaving thin rims.
  vec2 lattice=p*vec2(2.84,1.69)+1.83*vec2(swirl,micro)+.065*clock;
  float seam=abs(noise(lattice+vec2(.36*micro,.28*swirl))-.5+.32*micro+.14*swirl);
  float ribbon=mix(1.-smoothstep(.012,.127,seam),.304,smoothstep(.034,.24,footprint));
  float solid=smoothstep(.34,.95,density+(1.1-.5*fresh)*bubbles*sqrt(density));
  float lace=ribbon*smoothstep(.05,.42,density)*(.95-.35*fresh);
  float holes=(1.-fresh)*smoothstep(.035,.294,seam+.19*micro)*.78;
  holes+=.32*smoothstep(.11,.44,-bubbles-.16*grain.z);
  // Let the cores of pronounced bubbles thin and expose their wet rims.
  float pits=smoothstep(.16,.46,grain.z-.4*fine.z);
  float cover=max(solid*(1.-holes),lace)*(1.-.38*pits);
  float air=smoothstep(.025,.88,density);
  float strength=wakeTurbulence*(.41*air+.59*cover);
  vec2 slope=strength*(.25*coarse.xy+.34*fine.xy+.36*grain.xy);
  float light=1.+.16*swirl+.13*micro+wakeTurbulence*(.14*coarse.z+.19*fine.z+.28*grain.z);
  return Froth(slope,air,cover,light);
}

vec3 churn(vec3 col,vec3 surfacePoint,Froth froth,vec3 n,vec3 reflected){
  vec2 pos=surfacePoint.xz;
  vec2 q=turn(-yacht.z)*(pos-yacht.xy);
  float sunlit=1.;
  if(dot(q,q)<(motorBoat?81.:900.)){
    vec3 eyeRay=normalize(surfacePoint-vec3(boat.x,height,boat.y));
    float distanceAhead=dot(yacht.xy-pos,eyeRay.xz)/max(.02,dot(eyeRay.xz,eyeRay.xz));
    if(distanceAhead>0.){
      vec3 bounce=mix(eyeRay,reflected*vec3(1.,-1.,1.),.81);
      vec4 uv=projectView(surfacePoint-vec3(boat.x,height,boat.y)+bounce*distanceAhead);
      vec2 tex=.5+.5*uv.xy/max(.02,uv.w);
      if(all(lessThan(abs(tex-.5),vec2(.496)))){
        vec4 mirror=textureLod(hullMirror,tex,clamp(log2(1.+distanceAhead*.54),.3,4.));
        float F=.16+.58*pow(1.-sat(-dot(eyeRay,n)),4.);
        col+=F*(mirror.rgb*vec3(166,180,198)-col*mirror.a);
      }
    }
    float shadow=bell(q.x/1.55)*bell(q.y/3.52);
    sunlit=sailLight(surfacePoint,n.y);
    col*=1.-.52*shadow-.28*(1.-sunlit)*smoothstep(.0,.28,sunH);
  }
  if(froth.air+froth.cover==0.)return col;
  float diffuse=max(0.,dot(n,sun()));
  vec3 light=skyIrradiance()*(.68+.32*n.y)+directLight()*(.58+.42*sunlit)*(.21+.79*diffuse);
  vec3 irradiance=sqrt(max(vec3(0.),light));
  vec3 white=vec3(224,225,216)*irradiance*froth.light;
  col=mix(col,vec3(101,160,166)*irradiance,.41*froth.air);
  return mix(col,white,.96*froth.cover);
}
