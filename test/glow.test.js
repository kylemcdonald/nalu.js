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
    const { level, behind, all, still, airy } = await page.evaluate(async () => {
      const gl = document.createElement('canvas').getContext('webgl2'), size = 64
      gl.getExtension('EXT_color_buffer_float')
      const glow = await (await fetch('glow.glsl')).text(), p = gl.createProgram()
      // Across: the height of the sun. Up: how steeply the eye looks down. Three kinds of water at once.
      for (const [type, text] of [
        [gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);}'],
        [gl.FRAGMENT_SHADER, `precision highp float;uniform vec4 wave;uniform vec2 turn;uniform bool air;out vec4 frag;${glow}
void main(){
  vec2 uv=gl_FragCoord.xy/${size}.;
  float high=mix(.03,1.,uv.x),low=mix(.03,1.,uv.y);
  vec3 s=vec3(0.,high,sqrt(1.-high*high)),v=vec3(turn.x,0.,turn.y)*sqrt(1.-low*low)-vec3(0.,low,0.),up=vec3(0.,1.,0.);
  vec3 w=refract(v,up,1./1.34),down=-refract(-s,up,1./1.34),bySun,bySky;
  vec4 look=vec4(dot(w,down),-w.y,down.y,high);
  if(air)airLight(wave,look,log(vec3(.03,.2,1.5)),bySun,bySky);
  else waterLight(wave,look,log(vec3(.03,.2,1.5)),bySun,bySky);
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
      const light = (wave, turn, air = false) => {
        gl.uniform1i(gl.getUniformLocation(p, 'air'), air)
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
      return { level: [[0, 1], [1, 0], [0, -1]].map((turn) => range(light([0, 0, 0, 0], turn))), behind: range(light([1, 1, 0.05, 0.05], [0, 1])), all,
        still: range(light([0, 0, 0, 0], [0, 1], true)), airy: [0.5, 1, 2, 4].map((a) => range(light([a, 1.3 * a, a / 2, a], [0, 1], true))) }
    })
    for (const [low, mean, high] of level) {
      assert.ok(Math.abs(mean - 1) < 0.1, `a level sea keeps its light: ${mean}`)
      assert.ok(low > 0.6 && high < 1.5, `from every side: ${low} to ${high}`)
    }
    assert.ok(behind[1] > 1.3, `light comes through the wave: ${behind[1]}`)
    assert.ok(all.every((v) => v >= 0 && v < 21), 'nothing runs away')
    assert.deepEqual(still, [0, 0, 0], 'no light from bubbles where there are none')
    for (const [i, [low, mean]] of airy.entries()) assert.ok(low > 0 && (!i || mean > airy[i - 1][1]), `more bubbles are brighter: ${airy.map((v) => v[1])}`)
  } finally {
    await browser.close()
  }
})

test('bubbles light up steep crests and leave a calm sea as it was', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: process.env.CHROMIUM_FLAGS?.split(/\s+/) })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const { calm, steep } = await page.evaluate(async () => {
      const { createOcean, createScene } = await import('./nalu.js')
      const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 }), ocean = await createOcean(canvas), { gl } = ocean
      const scene = { ...createScene('cloudy'), seek: true }
      Object.assign(scene.camera, { height: 1.4, pitch: 0, yaw: (scene.sim.sunAzimuth - scene.simHeading) * Math.PI / 180 })
      const draw = (crestAir) => {
        for (let i = 0; i < 3; i++) ocean.render(20, { ...scene, crestAir })
        const d = new Uint8Array(4 * 320 * 180)
        gl.readPixels(0, 0, 320, 180, gl.RGBA, gl.UNSIGNED_BYTE, d)
        return d
      }
      const change = () => {
        // Green only: the camera's colours take away red where there is more green.
        const a = draw(0), b = draw(1)
        let low = 0, high = 0
        for (let i = 1; i < a.length; i += 4) [low, high] = [Math.min(low, b[i] - a[i]), Math.max(high, b[i] - a[i])]
        return [low, high]
      }
      Object.assign(scene, { swell: 0.02, waves: 0.03 })
      const calm = change()
      Object.assign(scene, { swell: 0.08, wavelength: 14, swellSharp: 0.9, waves: 0.13, peak: 4, chop: 1.4 })
      const steep = change()
      ocean.dispose()
      return { calm, steep }
    })
    assert.deepEqual(calm, [0, 0], 'a calm sea has no bubbles')
    assert.ok(steep[1] > 4 && steep[0] > -2, `steep crests get brighter, nothing gets darker: ${steep}`)
  } finally {
    await browser.close()
  }
})
test('with a longer reach, distant crests light up too and the other scenes stay as they were', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: process.env.CHROMIUM_FLAGS?.split(/\s+/) })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const { far, back } = await page.evaluate(async () => {
      const { createOcean, createScene } = await import('./nalu.js')
      const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 }), ocean = await createOcean(canvas), { gl } = ocean
      const draw = (name, t, set) => {
        for (let i = 0; i < 3; i++) ocean.render(t, { ...createScene(name), seek: true, ...set })
        const d = new Uint8Array(4 * 640 * 360)
        gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.UNSIGNED_BYTE, d)
        return d
      }
      const first = draw('cloudy', 20), near = draw('backlit', 28, { lightReach: 70 }), wide = draw('backlit', 28)
      let far = 0
      for (let i = 1; i < near.length; i += 4) far += wide[i] - near[i] > 10
      const again = draw('cloudy', 20, { lightReach: undefined })
      let back = 0
      for (let i = 0; i < first.length; i++) back = Math.max(back, Math.abs(first[i] - again[i]))
      ocean.dispose()
      return { far, back }
    })
    assert.ok(far > 500, `pixels of the distant crest that light up: ${far}`)
    assert.ok(back <= 1, `the scene without the setting changes by ${back}`)
  } finally {
    await browser.close()
  }
})
