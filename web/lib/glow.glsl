void waterLight(vec4 a,vec4 b,vec3 lost,out vec3 bySun,out vec3 bySky){
  vec3 k=(lost-log(.06))/log(.4/.06);
  bySun=exp(mix(vec3(a.x),vec3(a.y),k));
  bySky=exp(mix(vec3(a.z),vec3(a.w),k));
}
