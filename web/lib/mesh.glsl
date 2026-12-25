uniform ivec2 grid;
uniform float clearance; // the eye above the water right under it
uniform float skim;      // 1 for a free camera close over the waves, which stand all around it
out vec3 view;
out vec2 world, swellPos;
out float meshCell;
void main(){
  vec2 uv=vec2(gl_VertexID%(grid.x+1),gl_VertexID/(grid.x+1))/vec2(grid);
  float x=(uv.x-.5)*540.*size.x/size.y*1.16;
  float top=min(315.,270.-level-focal*tan(pitch));
  float refine=.68*(1.-smoothstep(254.,315.,top));
  float f=mix(uv.y,uv.y*uv.y,refine);
  vec2 yz=elevation(vec2(0.,mix(top,-350.,f)));
  float y=max(.04,-yz.x);
  // Close over the waves, lay the rows out from the water under the eye instead of the mean sea,
  // and let them reach some metres past every side of the view: waves lean in from there.
  float over=mix(height,clearance,skim);
  vec2 flat_=vec2(x,yz.y)*over/y;
  if(skim>0.){
    flat_.x+=skim*3.*(2.*uv.x-1.);
    flat_.y-=skim*3.*smoothstep(.62,1.,uv.y);
    if(top<315.)flat_.y+=skim*3.*smoothstep(.38,0.,uv.y);
  }
  vec2 pos=turn(spin)*flat_;
  world=seaCoords(pos+boat);
  swellPos=swellCoords(pos+boat);
  // Project the actual vertex spacing onto the mean sea plane. Each
  // displacement is band limited to the size of a mesh cell in metres.
  float dx=1.16*540.*size.x/(size.y*float(grid.x));
  float dy=(top+350.)*mix(1.,2.*uv.y,refine)/float(grid.y);
  float cell=over/y*max(dx,dy*length(vec2(x*cos(pitch),focal))/y);
  // Far off, the edge of a wave is finer than a pixel and would flicker as the camera moves.
  // The mesh keeps only what is broader than a few of its cells there; the shading has the rest.
  float coarser=loosen>0.?mix(.48,5.,smoothstep(.13,1.,cell)*smoothstep(24.,68.,length(pos))):.48;
  float lod=log2(max(coarser*cell,.00001)*float(N));
  meshCell=lod;
  vec3 offset=heave(pos,length(pos),cell,lod);
  if(capeDory)offset.y+=wakeSurface(pos+boat+offset.xz,cell).x;
  // Keep a closed perimeter off screen even with the lens just above
  // the crests. Only the extra rows and columns outside the view taper.
  offset*=1.-(1.-skim)*smoothstep(.90,1.,abs(uv.x*2.-1.));
  offset*=1.-(1.-skim)*smoothstep(.84,1.,uv.y);
  if(top>=315.)offset*=smoothstep(0.,.055,uv.y);
  offset.y=min(offset.y,mix(.91*height,1e4,skim));
  view=vec3(pos.x,-height,pos.y)+offset;
  gl_Position=projectView(view);
}
