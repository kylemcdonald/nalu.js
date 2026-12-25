// Air trapped below the surface, a broken white sheet on top, and the
// small-scale relief of that sheet. These affect reflection as well as colour.
struct Froth{
  vec2 slope;
  float air,cover,light;
};
const Froth clearWater=Froth(vec2(0.),0.,0.,1.);

Froth aeration(vec2 pos,vec2 parcel,float footprint){
  if(foam<=0.||length(wakeField(pos,max(footprint,.55),1.).xy)<.001)return clearWater;
  // Parcel coordinates ride the orbital motion of the sea. Shear the
  // residue slowly in this frame while the white lip moves through it.
  vec2 v=turn(.76)*parcel;
  vec2 eddy=vec2(fbm(.83*v+.078*clock),fbm(turn(-1.31)*v*1.08-.061*clock));
  vec2 p=v+1.19*eddy;
  float swirl=fbm(p*1.96+vec2(.067,-.073)*clock);
  float micro=fbm(p*6.2+.091*clock+1.18*swirl);
  vec2 drift=.68*eddy+.13*vec2(swirl,micro);
  vec4 film=wakeField(parcel+drift,footprint,1.);
  float lip=foam*wakeField(pos+.52*drift,footprint,1.).x;
  float residue=foam*film.y;
  float depth=(lip+.71*residue)*max(.05,.86+1.56*swirl+1.08*micro);
  if(depth<.002)return clearWater;

  // A blue-green cloud of suspended bubbles shows through open water.
  // Much less of the old air still reaches the surface as white foam.
  float air=1.-exp(-1.46*depth);
  float strength=depth*(lip+.34*residue)/max(.001,lip+.71*residue);
  vec2 local=parcel+.18*eddy+.031*vec2(swirl,micro);
  vec3 coarse=lumps(local,11.7,.38,vec2(.47,-.31),footprint);
  vec3 fine=lumps(local,29.3,-.95,vec2(-.81,.67),footprint);
  vec3 grain=lumps(local,71.,1.25,vec2(1.38,1.12),footprint);

  // Drain the sheet into tangled ribbons around clear cells. Pull the
  // ribbons along the edge of the deposited foam. Unresolved strands
  // contribute fractional coverage rather than glittering in and out.
  vec2 warp=film.zw/(1.+length(film.zw));
  vec2 lattice=p*vec2(2.72,1.82)+warp+1.45*vec2(swirl,micro)+.045*clock;
  float seam=abs(noise(lattice)-.5+.25*micro+.18*coarse.z+.12*fine.z);
  float web=1.-smoothstep(.014,.084,seam);
  web=mix(web,.18,smoothstep(.032,.18,footprint));
  float graininess=.37*coarse.z+.48*fine.z+.52*grain.z;
  float strands=web*smoothstep(.03,.54,depth);
  float islands=smoothstep(.31,1.29,strength+sqrt(strength)*(.74*micro+graininess));
  float holes=smoothstep(.07,.42,seam-graininess)*(.77-.48*smoothstep(.48,2.7,strength));
  float cover=max(islands*(1.-holes),.83*strands);
  float agitation=wakeTurbulence*(.28*air+.72*cover);
  vec2 slope=agitation*(.14*coarse.xy+.2*fine.xy+.24*grain.xy);
  return Froth(slope,air,cover,1.+.18*micro+.41*graininess);
}

vec3 bubbleLight(){return simCamera(seaLight())/PI;}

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
        // The hull reflection is stored premultiplied in paint space.
        vec3 paint=mirror.rgb/max(.001,mirror.a);
        vec3 hull=decode(paint*vec3(.65,.706,.78))/paintStop;
        col=mix(col,hull,F*mirror.a);
      }
    }
    float shadow=bell(q.x/1.55)*bell(q.y/3.52);
    sunlit=sailLight(surfacePoint,n.y);
    col*=1.-.52*shadow-.28*(1.-sunlit)*smoothstep(.0,.28,sunH);
  }
  if(froth.cover==0.)return col;
  // The white surface rafts scatter light diffusely. Their gaps still
  // show the actual Fresnel reflection, sun glint and submerged bubbles.
  vec3 beam=simSun()/PI;
  vec3 sky=max(vec3(0.),bubbleLight()-beam*max(0.,sun().y));
  vec3 light=sky*(.8+.2*n.y)+beam*sunlit*max(0.,dot(n,sun()));
  return mix(col,.81*light*froth.light,.92*froth.cover);
}
