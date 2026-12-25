// Three r187. Share the renderer's half-float lens texture directly,
// including highlights above 1.0. No round-trip through an SDR canvas.
import * as THREE from './three-hdr.js'

export function hlgOutput(gl) {
  const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl, alpha: false })
  const source = new THREE.ExternalTexture()
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  const uniforms = { source: { value: source }, pack10: { value: false } }
  const pass = new THREE.RawShaderMaterial({
    uniforms,
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `in vec3 position;
      void main(){gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `precision highp float;
      precision highp int;
      uniform highp sampler2D source;
      uniform bool pack10;
      out vec4 result;
      // The LA sky and diffuse fit use the camera's BT.2020 HLG code
      // values. Reconstruct relative scene light, retaining the extra
      // solar energy above reference white, then roll off the last stop.
      const float a=.17883277,b=.28466892,c=.55991073;
      vec3 inverseHLG(vec3 v){
        return mix(v*v/3.,(exp((min(v,1.16)-c)/a)+b)/12.,greaterThan(v,vec3(.5)));
      }
      vec3 hlg(vec3 x){
        return mix(sqrt(3.*x),a*log(max(vec3(1.e-6),12.*x-b))+c,greaterThan(x,vec3(1./12.)));
      }
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy);
        if(pack10)p.y=textureSize(source,0).y-1-p.y;
        vec3 linear=inverseHLG(max(vec3(0.),texelFetch(source,p,0).rgb));
        vec3 peak=max(linear-.64,vec3(0.));
        linear=min(linear,vec3(.64))+.36*(1.-exp(-peak/.36));
        vec3 rgb=clamp(hlg(linear),0.,1.);
        if(pack10){
          // Lossless little-endian X2BGR10 transport, independent of
          // implementation-selected framebuffer read formats.
          uvec3 q=uvec3(floor(rgb*1023.+.5));
          uint word=q.x|(q.y<<10u)|(q.z<<20u);
          result=vec4(uvec4(word,word>>8u,word>>16u,word>>24u)&255u)/255.;
        }else result=vec4(rgb,1.);
      }`,
  })
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pass)
  screen.frustumCulled = false
  scene.add(screen)
  return (tex, w, h, bytes) => {
    const dither = gl.isEnabled(gl.DITHER)
    gl.disable(gl.DITHER)
    renderer.resetState()
    source.sourceTexture = tex
    uniforms.pack10.value = !!bytes
    if (bytes) target.setSize(w, h)
    renderer.setRenderTarget(bytes ? target : null)
    renderer.setViewport(0, 0, w, h)
    renderer.render(scene, camera)
    if (bytes) gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    renderer.setRenderTarget(null)
    renderer.resetState()
    gl.bindVertexArray(null)
    gl.disable(gl.DEPTH_TEST)
    if (dither) gl.enable(gl.DITHER)
  }
}
