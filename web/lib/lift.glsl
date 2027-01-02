// How far the wake of a boat lifts the water right under the eye.
out vec4 frag;
void main(){
  frag=vec4(wakeSurface(boat,.04).x,0.,0.,1.);
}
