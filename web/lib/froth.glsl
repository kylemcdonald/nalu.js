// Air trapped below the surface, a broken white sheet on top, and the
// small-scale relief of that sheet. These affect reflection as well as colour.
struct Froth{
  vec2 slope;
  float air,cover,light;
};
const Froth clearWater=Froth(vec2(0.),0.,0.,1.);

#ifdef WHITECAPS
// Nothing is stored: a crest that now stands some metres downwind broke right here a moment
// ago, so its foam is found by looking that way. Each look takes in a whole stretch of the way
// (normal.glsl), and what broke harder stays white for longer.
uniform float capSpan,capAge,capRunLong,capStreak,capGrain;
uniform vec2 capRun; // metres per second, in the frame of the wind waves
float trailing(vec2 world,vec2 swellPos,float lod,vec2 torn,Untiled cells){
  float mip=lod-log2(tiles.x),middle=textureLod(dispMap1,vec2(.5),8.).w,most=-1e3;
  vec2 own=world/tiles.x,copies[3];
  if(cells.near<1.)for(int i=0;i<3;i++)copies[i]=copyAt(cells,i,world,tiles.x)/tiles.x;
  for(int i=0;i<4;i++){
    float ago=capSpan*float(i);
    vec2 back=capRun*ago/tiles.x;
    float pressed=middle;
    if(cells.near>0.)pressed+=cells.near*(textureLod(dispMap1,own+back,mip).w-middle);
    if(cells.near<1.)for(int k=0;k<3;k++)pressed+=cells.weight[k]*(textureLod(dispMap1,copies[k]+back,mip).w-middle);
    float between=ago+capSpan*(.5+.8*torn.x);
    pressed+=textureLod(dispLong,(swellPos+vec2(0.,capRunLong*between))/tiles.z,lod-log2(tiles.z)).w;
    most=max(most,pressed-capAge*ago);
  }
  float gone=smoothstep(.5,5.,mip),soft=.16+.4*gone,over=(most-capLimit)/capSpread+.9*torn.y+.5*torn.x;
  return 1.-exp(-1.5*soft*log(1.+exp(min(over/soft,40.))));
}
// Foam of the breaking crest, and what earlier crests left.
vec2 whitecaps(vec2 world,vec2 swellPos,float footprint,Untiled cells){
  float lod=log2(footprint*float(N));
  // Large breakers leave large patches, torn on every scale below their own.
  vec2 torn=vec2(fbm(capGrain*world+.05*clock,capGrain*footprint),fbm(1.1*capGrain*world+9.1-.04*clock,1.1*capGrain*footprint));
  float lip=breaker(world,swellPos,lod,cells),old=trailing(world+.6*torn/capGrain,swellPos,lod,torn,cells);
  // A gale draws the foam out into long streaks along the wind.
  if(capStreak>0.){
    vec2 along=normalize(capRun),q=vec2(dot(world,along),dot(world,vec2(-along.y,along.x)));
    q.y+=1.1*sin(.11*q.x+.6*sin(.043*q.y))+2.2*torn.x+1.1*torn.y;
    float line=fbm(vec2(.11*q.x-.03*clock,.74*q.y+11.),.74*footprint),thread=fbm(vec2(.62*q.x+5.,2.7*q.y),2.7*footprint);
    old=max(old,.95*capStreak*smoothstep(.1,.42,line+.75*thread+.25*torn.y)*smoothstep(-.12,.2,thread+.5*torn.y));
  }
  // The largest breakers are torn too.
  return vec2(1.9*lip*clamp(.8+1.5*torn.y+.8*torn.x,.25,1.25),1.5*old);
}
vec4 boatFoam(vec2 pos,float reach,float layer){
#ifndef WATER_ENVIRONMENT
  if(boatEnabled)return wakeField(pos,reach,layer);
#endif
  return vec4(0.);
}
#else
#define boatFoam wakeField
#endif
Froth aeration(vec2 pos,vec2 parcel,float footprint,vec2 cap){
  float reach=max(footprint,.55);
  float wake=foam>0.?boatFoam(pos,reach,0.).w+boatFoam(pos,reach,1.).y:0.;
  if(wake<.001&&cap.x+cap.y<.004)return clearWater;
  // Parcel coordinates ride the orbital motion of the sea. Shear the
  // residue slowly in this frame while the white lip moves through it.
  vec2 v=turn(.76)*parcel;
  vec2 eddy=vec2(fbm(.83*v+.061*clock,.83*footprint),fbm(turn(-1.31)*v*1.08-.054*clock,1.08*footprint));
  vec2 p=v+1.19*eddy;
  float swirl=fbm(p*1.96+vec2(.05,-.06)*clock,2.7*footprint);
  float micro=fbm(p*6.2+.075*clock+1.18*swirl,8.*footprint);
  vec2 drift=.68*eddy+.13*vec2(swirl,micro);
  vec4 film=boatFoam(parcel+drift,footprint,1.);
  // The lip and the face move with the wave. Tie both to its crest and
  // lift old foam off the face, whichever wave or hull it came from.
  vec2 crest=pos+.16*drift;
  float lip=foam*boatFoam(crest,footprint,0.).w+cap.x;
  float face=boatFoam(crest,footprint,1.).x;
  float residue=(foam*film.y+cap.y)*(1.-.94*face);
  float depth=(lip+.58*residue)*max(.05,.86+1.56*swirl+1.08*micro);
  if(depth<.002)return clearWater;

  // A blue-green cloud of suspended bubbles shows through open water.
  // Much less of the old air still reaches the surface as white foam.
  float air=1.-exp(-1.46*depth);
  float strength=depth*(lip+.34*residue)/max(.001,lip+.58*residue);
  vec2 local=parcel+.18*eddy+.031*vec2(swirl,micro);
  vec3 coarse=lumps(local,11.7,.38,vec2(.47,-.31),footprint);
  vec3 fine=lumps(local,29.3,-.95,vec2(-.81,.67),footprint);
  vec3 grain=lumps(local,71.,1.25,vec2(1.38,1.12),footprint);

  // Drain the sheet into tangled ribbons around clear cells. Pull the
  // ribbons along the edge of the deposited foam. Unresolved strands
  // contribute fractional coverage rather than glittering in and out.
  vec2 warp=film.zw/(1.+length(film.zw));
  vec2 lattice=p*vec2(2.72,1.82)+.27*warp+1.45*vec2(swirl,micro)+.032*clock;
  float seam=abs(noise(lattice)-.5+.25*micro+.18*coarse.z+.12*fine.z);
  float graininess=.37*coarse.z+.48*fine.z+.52*grain.z;
  // Thinner patches open up first. Integrate the edge over the pixel
  // so a line can thin to a faint trace without snapping on and off.
  float wet=smoothstep(-.24,.28,.68*micro+swirl+graininess);
  float thickness=mix(.016,.116,wet);
  float blur=.035+1.45*footprint;
  float web=1.-smoothstep(thickness-blur,thickness+blur,seam);
  web=mix(web,.17,smoothstep(.043,.19,footprint));
  float strands=web*smoothstep(.015,.59,depth)*(.48+.52*wet);
  float islands=smoothstep(.19,1.23,strength+sqrt(strength)*(1.05*micro+graininess));
  float holes=smoothstep(.07,.42,seam-graininess)*(.77-.48*smoothstep(.48,2.7,strength));
  float cover=max(islands*(1.-holes),.82*strands);
  // Of a whitecap smaller than a pixel only the share of it remains, as large as that of the
  // foam drawn close by.
  if(cap.x+cap.y>0.)cover=mix(cover,sat(.35*depth),smoothstep(.1,.5,footprint));
  float agitation=wakeTurbulence*(.28*air+.72*cover);
  vec2 slope=agitation*(.14*coarse.xy+.2*fine.xy+.24*grain.xy);
  return Froth(slope,air,cover,1.+.18*micro+.41*graininess);
}

vec3 bubbleLight(){return simCamera(seaLight())/PI;}

// The white surface rafts scatter light diffusely. Their gaps still
// show the actual Fresnel reflection, sun glint and submerged bubbles.
vec3 foamy(vec3 col,Froth froth,vec3 n,float sunlit,vec3 v,vec3 within){ // within: light that leaves the water under the foam
  vec3 beam=simSun()/PI;
  vec3 sky=max(vec3(0.),bubbleLight()-beam*max(0.,sun().y)*frameLow.y);
  vec3 light=sky*(.8+.2*n.y)+beam*sunlit*max(0.,dot(n,sun()));
  light=(.81*light+.65*within)*froth.light; // a third of the light below passes the foam
  // Bubbles are small domes. Somewhere on each of them a spot mirrors the sun to the eye, and
  // when that stands low ahead, at a grazing angle that mirrors most of it. Their rims do the
  // same with the sky behind.
  float ahead=dot(v,sun());
  if(ahead>.2){
    float F=.02+.98*pow(1.-sqrt(.5-.5*min(ahead,1.)),5.);
    light+=.25*(2.*F/(1.+F))*beam*sunlit*smoothstep(-.12,.12,dot(n,sun()))*froth.light;
    light+=.07*smoothstep(.2,.8,ahead)*skyLight(az(v),.03,3.);
  }
  return mix(col,light,.92*froth.cover);
}
#ifndef WATER_ENVIRONMENT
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
  return foamy(col,froth,n,sunlit*frameLow.x,normalize(surfacePoint-vec3(boat.x,height,boat.y)),vec3(0.));
}
#endif
