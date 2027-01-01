import { test } from 'node:test'
import assert from 'node:assert/strict'

// Optional GPU check against a running demo server, as in layers.test.js.
const url = process.env.NALU_BROWSER_URL
test('the network leaves a level sea alone and lights a wave with the sun behind it', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: process.env.CHROMIUM_FLAGS?.split(/\s+/) })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const { level, behind, all } = await page.evaluate(async () => {
      const gl = document.createElement('canvas').getContext('webgl2'), size = 64
      gl.getExtension('EXT_color_buffer_float')
      const glow = await (await fetch('glow.glsl')).text(), p = gl.createProgram()
      // Across: the height of the sun. Up: how steeply the eye looks down. Three kinds of water at once.
      for (const [type, text] of [
        [gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);}'],
        [gl.FRAGMENT_SHADER, `precision highp float;uniform vec4 wave;uniform vec2 turn;out vec4 frag;${glow}
void main(){
  vec2 uv=gl_FragCoord.xy/${size}.;
  float high=mix(.03,1.,uv.x),low=mix(.03,1.,uv.y);
  vec3 s=vec3(0.,high,sqrt(1.-high*high)),v=vec3(turn.x,0.,turn.y)*sqrt(1.-low*low)-vec3(0.,low,0.),up=vec3(0.,1.,0.);
  vec3 w=refract(v,up,1./1.34),down=-refract(-s,up,1./1.34),bySun,bySky;
  waterLight(wave,vec4(dot(w,down),-w.y,down.y,high),log(vec3(.03,.2,1.5)),bySun,bySky);
  frag=vec4(bySun,min(bySky.x,min(bySky.y,bySky.z)));
}`],
      ]) {
        const s = gl.createShader(type)
        gl.shaderSource(s, '#version 300 es\n' + text)
        gl.compileShader(s)
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
        gl.attachShader(p, s)
      }
      gl.linkProgram(p)
      gl.useProgram(p)
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, size, size)
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer())
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
      gl.viewport(0, 0, size, size)
      const light = (wave, turn) => {
        gl.uniform4fv(gl.getUniformLocation(p, 'wave'), wave)
        gl.uniform2fv(gl.getUniformLocation(p, 'turn'), turn)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        const data = new Float32Array(4 * size * size)
        gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, data)
        return data
      }
      const range = (d) => [Math.min(...d), d.reduce((a, b) => a + b) / d.length, Math.max(...d)]
      const all = []
      for (const a of [-4, 0, 3]) for (const b of [-4, 0, 3]) for (const turn of [[0, 1], [1, 0], [0, -1]]) all.push(...range(light([a, b, a / 4, b / 4], turn)))
      return { level: [[0, 1], [1, 0], [0, -1]].map((turn) => range(light([0, 0, 0, 0], turn))), behind: range(light([1, 1, 0.05, 0.05], [0, 1])), all }
    })
    for (const [low, mean, high] of level) {
      assert.ok(Math.abs(mean - 1) < 0.1, `a level sea keeps its light: ${mean}`)
      assert.ok(low > 0.6 && high < 1.5, `from every side: ${low} to ${high}`)
    }
    assert.ok(behind[1] > 1.3, `light comes through the wave: ${behind[1]}`)
    assert.ok(all.every((v) => v >= 0 && v < 21), 'nothing runs away')
  } finally {
    await browser.close()
  }
})
