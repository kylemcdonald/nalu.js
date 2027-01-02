// Crests break in the wind where wind waves and swell together press the surface most.
uniform float capLimit,capLip,capSpread;
float breaker(vec2 world,vec2 swellPos,float lod,Untiled cells){
  float mip=lod-log2(tiles.x);
  float pressed=windField(dispMap0,world,mip,cells).w+textureLod(dispLong,swellPos/tiles.z,lod-log2(tiles.z)).w;
  // Far away a pixel averages whole waves. What counts is the share of them past the limit.
  float gone=smoothstep(.5,5.,mip);
  return 1./(1.+exp(1.7*(capLip-pressed)/(capSpread*sqrt(.02+gone*gone))));
}
