// Trace the light in many kinds of low cloud, to teach the network in sky-scatter.glsl.
//   node offline/scatter.mjs http://localhost:8791/ data/scatter
// The browser is found as in test/layers.test.js: PLAYWRIGHT_PATH, CHROMIUM_PATH, CHROMIUM_FLAGS.
import fs from 'node:fs'
const [url, out = 'data/scatter', only] = process.argv.slice(2)
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
const trace = fs.readFileSync(new URL('./scatter.glsl', import.meta.url), 'utf8')

// Every preset with low clouds under several suns, then skies drawn at random from the sliders.
let state = 20261227
const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32)
const from = (a, b) => a + (b - a) * random(), log = (a, b) => a * (b / a) ** random()
const cases = []
for (const sky of ['trades', 'deck', 'overcast', 'dusk'])
  for (const sunElevation of [-1, 4, 9, 20, 47, 70]) cases.push({ name: sky, sky, set: { sunElevation } })
for (let i = 0; i < 90; i++) {
  const set = {
    sunElevation: -2 + 90 * random() ** 1.5, sunAzimuth: from(-180, 180), lowCover: from(0.3, 1.2), lowThick: log(0.2, 2),
    lowCell: log(0.4, 3), lowTower: from(0, 1), lowSoft: from(0.1, 1.2), lowFray: from(0, 1.1), lowBillow: log(0.3, 3),
    lowWisp: from(-0.5, 1), lowPatch: from(0, 0.8), lowPatchSize: log(4, 30),
  }
  set.lowDense = log(5, Math.min(100, 90 / set.lowThick))
  cases.push({ name: 'random' + i, sky: 'trades', set })
}
const chosen = only ? cases.filter((c, i) => new RegExp(only).test(c.name)) : cases
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: process.env.CHROMIUM_FLAGS?.split(/\s+/) })
const page = await browser.newPage()
page.on('pageerror', (e) => console.error(e.message))
await page.goto(new URL('lib/nalu.js', url).href)
await page.evaluate(async (trace) => {
  const { createSky } = await import('./sky-sim.js'), { resources } = await import('./resources.js')
  const { createScene, setWeather } = await import('./scenes.js')
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' })
  gl.getExtension('OES_texture_float_linear')
  const sky = await createSky(gl, resources(gl))
  const read = async (n) => (await fetch(`sky-${n}.glsl`)).text()
  const body = (await read('common')) + (await read('cloud')) + trace
  const compile = (flag) => {
    const p = gl.createProgram()
    for (const [type, text] of [
      [gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);}'],
      [gl.FRAGMENT_SHADER, `precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;\n#define ${flag}\n` + body],
    ]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, '#version 300 es\n' + text)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(flag + ': ' + gl.getShaderInfoLog(s))
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
    return p
  }
  const programs = { spots: compile('SPOTS'), inputs: compile('INPUTS'), walk: compile('WALK') }
  const target = (w, h, n) => {
    const fb = gl.createFramebuffer(), textures = []
    for (let i = 0; i < n; i++) {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)
      textures.push({ t })
    }
    gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
    return { fb, w, h, textures }
  }
  const N = 64, WIDE = 32, TALL = 16 // N x N points, WIDE x TALL paths from each in one draw
  const spots = target(N, N, 2), inputs = target(N, N, 3), walk = target(N * WIDE, N * TALL, 1)
  const draw = (p, to, values) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb)
    gl.viewport(0, 0, to.w, to.h)
    gl.useProgram(p)
    let unit = 0
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const { type, name } = gl.getActiveUniform(p, i), key = name.replace('[0]', ''), v = values[key], at = gl.getUniformLocation(p, name)
      if (v === undefined) throw Error(key + ' is not set')
      if (type === gl.FLOAT) gl.uniform1f(at, v)
      else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, v)
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, v)
      else if (type === gl.INT) gl.uniform1i(at, v)
      else {
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(type === gl.SAMPLER_3D ? gl.TEXTURE_3D : gl.TEXTURE_2D, v.t)
        gl.uniform1i(at, unit++)
      }
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  const pixels = (from, i) => {
    const data = new Float32Array(4 * from.w * from.h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, from.fb)
    gl.readBuffer(gl.COLOR_ATTACHMENT0 + i)
    gl.readPixels(0, 0, from.w, from.h, gl.RGBA, gl.FLOAT, data)
    return data
  }
  // One row for each point: 8 inputs, the depth toward the sun, then sun and sky from each half of the paths.
  window.trace = ({ sky: name, set }, draws, seed) => {
    const scene = createScene('boats'), camera = { height: 4, focal: 480, level: 270, pitch: 0.2, roll: 0, spin: 0, x: 0, z: 0 }
    setWeather(scene, name)
    const p = Object.assign(scene.sim, set, { edgeAt: 999, lowReach: 999, sheet: false })
    sky.render(p, 100, camera, { width: 64, height: 36, settle: 2 })
    const values = { ...sky.uniforms(p, 100, { aspect: 1, ...camera }), moistureFrame: [0, 0], moistureMap: sky.dryMap, points: N,
      weather: sky.weather, dryMap: sky.dryMap, billows: sky.billows, modelMap: sky.modelMap, sdfMap: sky.sdfMap, glowMap: sky.glowMap }
    gl.disable(gl.BLEND)
    draw(programs.spots, spots, { ...values, seed })
    const seen = { ...values, spotMap: spots.textures[0], rayMap: spots.textures[1] }
    draw(programs.inputs, inputs, seen)
    const maps = [0, 1, 2].map((i) => pixels(inputs, i)), sums = new Float64Array(N * N * 4)
    let cut = 0
    for (let k = 0; k < draws; k++) {
      draw(programs.walk, walk, { ...seen, seed: seed + 1 + k })
      const got = pixels(walk, 0)
      for (let y = 0; y < walk.h; y++) for (let x = 0; x < walk.w; x++) {
        const i = 4 * (y * walk.w + x), j = 4 * ((y % N) * N + (x % N)) + 2 * (k % 2)
        sums[j] += got[i]
        sums[j + 1] += got[i + 1]
        cut += got[i + 2]
      }
    }
    const rows = [], paths = (WIDE * TALL * draws) / 2
    for (let i = 0; i < N * N; i++)
      if (maps[2][4 * i + 1])
        rows.push(...maps.slice(0, 2).flatMap((m) => [...m.subarray(4 * i, 4 * i + 4)]), maps[2][4 * i], ...[0, 1, 2, 3].map((k) => sums[4 * i + k] / paths))
    const error = gl.getError()
    if (error) throw Error('WebGL error ' + error)
    return { rows, cut: cut / (WIDE * TALL * draws * N * N) }
  }
}, trace)
fs.mkdirSync(out, { recursive: true })
const draws = 2 * Math.ceil((process.env.DRAWS || 4) / 2) // the paths are kept in two halves, to tell the noise
for (const [i, c] of chosen.entries()) {
  const start = Date.now(), { rows, cut } = await page.evaluate(([c, d, s]) => trace(c, d, s), [c, draws, 1000 * (i + 1)])
  const name = `${String(cases.indexOf(c)).padStart(2, '0')}-${c.name}`
  fs.writeFileSync(`${out}/${name}.bin`, new Float32Array(rows))
  const n = rows.length / 13, mean = (k) => rows.reduce((a, v, j) => (j % 13 === k ? a + v : a), 0) / n
  console.log(name.padEnd(14), 'sun', (c.set.sunElevation).toFixed(0).padStart(3), 'points', n, 'sunlight', mean(9).toFixed(4), 'sky', mean(10).toFixed(3), 'cut', cut.toFixed(4), Date.now() - start + 'ms')
}
await browser.close()
