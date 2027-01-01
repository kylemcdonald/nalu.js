// Trace the light that comes out of the water in many of nalu's seas, to teach the network in glow.glsl.
//   node offline/water.mjs http://localhost:8791/ data/glow
// The browser is found as in test/layers.test.js: PLAYWRIGHT_PATH, CHROMIUM_PATH, CHROMIUM_FLAGS.
import fs from 'node:fs'
const [url, out = 'data/glow', only] = process.argv.slice(2)
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
const trace = fs.readFileSync(new URL('./water.glsl', import.meta.url), 'utf8')

// Seas, suns and eyes drawn at random from the whole range of the sliders. Two of three look
// toward the sun from low over high waves, where the light comes through.
let state = 20261231
const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32)
const from = (a, b) => a + (b - a) * random(), log = (a, b) => a * (b / a) ** random(), pick = (a) => a[Math.floor(random() * a.length)]
export const cases = []
for (let i = 0; i < 800; i++) { // the last 320 are steep, and in the last 160 the swell comes towards the eye
  const steep = i >= 480, meet = i >= 640, glow = steep || i % 3 > 0, scene = pick(['daytime', 'sunset', 'cloudy', 'boats'])
  const c = { name: (meet ? 'meet' : steep ? 'steep' : glow ? 'behind' : 'any') + i, scene, t: from(0, 500), sun: glow ? log(3, 40) : log(1, 90), set: {}, lost: [0, 1, 2, 3].map((k) => 0.015 * 200 ** ((k + random()) / 4)) }
  if (glow || random() < 0.6) Object.assign(c.set, {
    swell: glow ? from(0.02, 0.082) : from(0, 0.082), wavelength: log(8, 40), swellSpread: from(0, 1), swellHeading: from(-180, 180), swellSharp: from(0, 1),
    waves: glow ? from(0.06, 0.14) : from(0, 0.14), peak: glow ? log(1.5, 5) : log(0.3, 5), direction: from(-180, 180), spread: from(0.1, 2.4), chop: from(0.5, 1.6), crestFocus: from(0, 1.2),
  })
  c.camera = { pos: [from(-300, 300), from(-300, 300)], pitch: glow ? from(-0.15, 0.1) : from(-1.2, 0.05) }
  c.over = glow ? log(0.4, 3) : log(0.4, 12)
  c.turn = glow ? from(-0.8, 0.8) : from(-Math.PI, Math.PI) // from the sun
  c.focal = log(330, 1400)
  if (steep) Object.assign(c.set, { swell: from(0.08, 0.13), wavelength: log(8, 25), swellSharp: from(0.5, 1) })
  if (meet) {
    Object.assign(c.set, { swell: from(0.1, 0.13), swellSharp: from(0.6, 1.2), swellSpread: from(0.03, 0.3), waves: from(0.04, 0.12) })
    Object.assign(c, { meet: from(-50, 50), over: log(0.4, 1.6), turn: from(-0.5, 0.5), sun: log(3, 25) })
    c.camera.pitch = from(-0.08, 0.1)
  }
  c.set.crestAir = 0.03 * 40 ** ((i * 0.618034) % 1)
  cases.push(c)
}

// How clear sea water turns light: Fournier and Forand for particles, Rayleigh for the water itself.
// Most of it is turned by less than 6 degrees, which changes nothing here and is left out.
function scattering() {
  const ior = 1.1, back = 0.0095, water = 0.0021, particles = 0.0733, first = (6 * Math.PI) / 180
  const d90 = (4 * 0.5) / (3 * (ior - 1) ** 2), d180 = 2 * d90, v = -Math.log(2 * back * (d90 - 1) + 1) / Math.log(d90), z = (d180 ** -v - 1) / (d180 - 1)
  const at = (c) => {
    const h = (1 - c) / 2, d = (4 * h) / (3 * (ior - 1) ** 2), p = d ** v, a = 1 - d, b = 1 - p
    return water * (0.1875 / Math.PI) * (1 + c * c) + particles * ((v * a - b + (d * b - v * a) / h) / (4 * Math.PI * a * a * p) + (z / (16 * Math.PI)) * (3 * c * c - 1))
  }
  const M = 20000, step = (Math.PI - first) / M, sum = [0]
  for (let i = 0; i < M; i++) { const t = first + (i + 0.5) * step; sum.push(sum[i] + 2 * Math.PI * Math.sin(t) * at(Math.cos(t)) * step) }
  const table = new Float32Array(4 * 2048)
  for (let i = 0, j = 0; i < 2048; i++) {
    while (j < M - 1 && sum[j + 1] < ((i + 0.5) / 2048) * sum[M]) j++
    table[4 * i] = Math.cos(first + (j + (((i + 0.5) / 2048) * sum[M] - sum[j]) / (sum[j + 1] - sum[j])) * step)
    const x = (i + 0.5) / 2048
    table[4 * i + 1] = x < Math.sin(first / 2) ? 0 : at(1 - 2 * x * x) / sum[M]
  }
  return { murk: sum[M], table: [...table] }
}

export async function open(url) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: process.env.CHROMIUM_FLAGS?.split(/\s+/) })
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error(e.message))
  page.on('console', (m) => m.type() === 'error' && console.error(m.text().slice(0, 2000)))
  await page.goto(new URL('lib/nalu.js', url).href)
  await page.evaluate(async ({ trace, murk, table }) => {
    // The water shader also writes down what it knows about each pixel.
    const plain = window.fetch, mark = '  float visible=waveSun();\n'
    window.fetch = async (u) => {
      const r = await plain(u)
      if (!/\/water\.glsl$/.test(u)) return r
      const text = await r.text()
      if (!text.includes(mark)) throw Error('water.glsl has changed')
      return new Response(text.replace('void shade(){', 'uniform float teach;\nvoid shade(){').replace(mark, mark + `
  relief=teach<.5?vec4(view,edge):teach<1.5?vec4(-n.xz/n.y,spread):teach<2.5?behind:teach<3.5?glowView(v,n):airy;\n`))
    }
    const { createOcean, createScene } = await import('./nalu.js'), { N } = await import('./spectrum.js')
    const canvas = document.createElement('canvas'), ocean = await createOcean(canvas, { geometry: true }), gl = ocean.gl
    for (const e of ['OES_texture_float_linear', 'EXT_float_blend']) if (!gl.getExtension(e)) throw Error(e)
    const read = async (n) => (await plain(`${n}.glsl`)).text()
    const body = (await read('common')) + (await read('wake')) + (await read('heave')) + (await read('chart')) + trace
    const compile = (flags) => {
      const p = gl.createProgram()
      for (const [type, text] of [
        [gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);}'],
        [gl.FRAGMENT_SHADER, `precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;\nconst int N=${N};\n${flags.map((f) => `#define ${f}\n`).join('')}` + body],
      ]) {
        const s = gl.createShader(type)
        gl.shaderSource(s, '#version 300 es\n' + text)
        gl.compileShader(s)
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(flags + ': ' + gl.getShaderInfoLog(s))
        gl.attachShader(p, s)
      }
      gl.linkProgram(p)
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(flags + ': ' + gl.getProgramInfoLog(p))
      return p
    }
    const PATHS = 16, programs = { sea: compile(['SEA']), slopes: compile(['SLOPES']), rough: compile(['ROUGH']), walk: compile(['WALK', `PATHS ${PATHS}`]) }
    const texture = (w, h, format, linear, mip = 1) => {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texStorage2D(gl.TEXTURE_2D, mip, format, w, h)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip > 1 ? gl.LINEAR_MIPMAP_LINEAR : linear ? gl.LINEAR : gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      return t
    }
    const target = (w, h, maps) => {
      const fb = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
      maps.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0))
      gl.drawBuffers(maps.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
      return { fb, w, h, maps }
    }
    const WIDE = 64, POINTS = 2048, SIDE = 128 // metres each way, texels, and points of each sea along each side
    const tall = target(POINTS, POINTS, [texture(POINTS, POINTS, gl.RGBA32F)]), sea = target(POINTS, POINTS, [texture(POINTS, POINTS, gl.RGBA32F, true, 12), texture(POINTS, POINTS, gl.R16F, true)])
    const one = target(1, 1, [texture(1, 1, gl.RGBA32F)]), place = texture(SIDE, SIDE, gl.RGBA32F), facing = texture(SIDE, SIDE, gl.RGBA32F)
    const sums = [0, 1].map(() => target(SIDE, SIDE, [0, 1, 2].map(() => texture(SIDE, SIDE, gl.RGBA32F))))
    const phaseMap = texture(2048, 1, gl.RGBA32F, true)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2048, 1, gl.RGBA, gl.FLOAT, new Float32Array(table))
    const draw = (p, to, values) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb)
      gl.viewport(0, 0, to.w, to.h)
      gl.useProgram(p)
      let unit = 0
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const { type, name } = gl.getActiveUniform(p, i), v = values[name], at = gl.getUniformLocation(p, name)
        if (v === undefined) throw Error(name + ' is not set')
        if (type === gl.FLOAT) gl.uniform1f(at, v)
        else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, v)
        else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, v)
        else if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, v)
        else if (type === gl.INT || type === gl.BOOL) gl.uniform1i(at, v)
        else {
          const kind = type === gl.SAMPLER_2D_ARRAY ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D
          gl.activeTexture(gl.TEXTURE0 + unit)
          gl.bindTexture(kind, v)
          gl.uniform1i(at, unit++)
        }
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const pixels = (from, i = 0) => {
      const data = new Float32Array(4 * from.w * from.h)
      gl.bindFramebuffer(gl.FRAMEBUFFER, from.fb)
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + i)
      gl.readPixels(0, 0, from.w, from.h, gl.RGBA, gl.FLOAT, data)
      return data
    }
    const half = new Float32Array(65536).map((_, h) => {
      const e = (h >> 10) & 31, m = h & 1023
      return (h & 0x8000 ? -1 : 1) * (e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24)
    })
    // Where sunlight comes from inside the water under waves this steep: a direction, two axes and a spread.
    function lobe(sun, variance) {
      const n = 1.34, sum = [0, 0, 0], all = []
      for (let i = 0; i < 20000; i++) {
        const r = Math.sqrt(-variance * Math.log(1 - (i + 0.5) / 20000)), a = i * 2.39996323
        const k = 1 / Math.hypot(1, r), m = [-r * Math.cos(a) * k, k, -r * Math.sin(a) * k], c = m[0] * sun[0] + m[1] * sun[1] + m[2] * sun[2]
        if (c < 0.01) continue
        const t = Math.sqrt(1 - (1 - c * c) / (n * n)), A = (c - n * t) / (c + n * t), B = (t - n * c) / (t + n * c)
        const w = (c / m[1]) * (1 - (A * A + B * B) / 2), d = sun.map((x, j) => x / n + m[j] * (t - c / n))
        all.push([d, w])
        d.forEach((x, j) => (sum[j] += w * x))
      }
      const unit = (v) => v.map((x) => x / Math.hypot(...v)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
      const lobe = unit(sum), lobeU = unit(cross([0, 1, 0], lobe)), lobeV = cross(lobe, lobeU)
      const wide = [lobeU, lobeV].map((axis) => Math.sqrt(all.reduce((s, [d, w]) => s + w * (dot(d, axis) / dot(d, lobe)) ** 2, 0) / all.reduce((s, [, w]) => s + w, 0)))
      return { lobe, lobeU, lobeV, lobeWide: wide.map((x) => Math.max(x, 0.012)) }
    }
    // Draw the sea of one case, and remember everything the library worked out for it.
    let known
    window.stage = async (c, width, height) => {
      const scene = createScene(c.scene), rad = Math.PI / 180
      if (c.scene === 'boats') scene.capeDory = scene.followBoat = false
      Object.assign(scene, c.set, { focal: c.focal ?? scene.focal, seek: true })
      if (c.sun !== undefined) scene.sim.sunElevation = c.sun
      Object.assign(scene.camera, c.camera)
      if (c.turn !== undefined) scene.camera.yaw = (scene.sim.sunAzimuth - scene.simHeading) * rad + c.turn
      const render = (teach = 0) => ocean.render(c.t, Object.assign(scene, { teach }), { width, height, stage: (_, params) => { if (params) known = params } })
      if (c.meet !== undefined) scene.swellHeading = scene.camera.yaw / rad + 180 + c.meet
      if (c.over !== undefined) {
        scene.camera.height = 3
        // The height of the water arrives a frame late, and only once the browser had a turn.
        for (let i = 0; i < 4; i++) { const { water } = render(); gl.finish(); await new Promise((r) => setTimeout(r, 2)); scene.camera.height = water + c.over }
      }
      return { scene, render }
    }
    window.survey = (calm = 0) => {
      gl.disable(gl.BLEND)
      const values = { ...known, wide: WIDE, points: POINTS, murk, phaseMap, calm, underMap: sea.maps[1] }
      draw(programs.sea, tall, values)
      draw(programs.slopes, sea, { ...values, underMap: null, tallMap: tall.maps[0] })
      gl.bindTexture(gl.TEXTURE_2D, sea.maps[0])
      gl.generateMipmap(gl.TEXTURE_2D)
      draw(programs.rough, one, { ...values, seaMap: sea.maps[0] })
      const [all, held] = pixels(one), rough = Math.min(0.1, Math.max(0.0012, all - held)), { sunX, sunH } = known
      const up = Math.max(Math.sin(sunH), 0.03), flat = Math.cos(sunH), k = 1 / Math.hypot(up, flat)
      return { ...values, seaMap: sea.maps[0], rough, ...lobe([Math.sin(sunX) * flat * k, up * k, Math.cos(sunX) * flat * k], rough + held) }
    }
    // Radiance from the water at these points, in two halves of the paths to tell the noise:
    // four kinds of water under the sun, the same under an even sky.
    window.light = (values, points, tilts, draws, seed) => {
      for (const [t, data] of [[place, points], [facing, tilts]]) {
        gl.bindTexture(gl.TEXTURE_2D, t)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SIDE, SIDE, gl.RGBA, gl.FLOAT, data)
      }
      for (const s of sums) { gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT) }
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      for (let k = 0; k < draws; k++) { draw(programs.walk, sums[k % 2], { ...values, placeMap: place, facingMap: facing, seed: seed + k }); if (k % 8 === 7) gl.finish() }
      gl.disable(gl.BLEND)
      return sums.map((s) => {
        const [a, b, c] = [0, 1, 2].map((i) => pixels(s, i)), r = new Float32Array(8 * SIDE * SIDE)
        for (let i = 0; i < SIDE * SIDE; i++) for (let j = 0; j < 8; j++) r[8 * i + j] = (j < 4 ? a[4 * i + j] : b[4 * i + j - 4]) / Math.max(c[4 * i], 1e-9)
        return r
      })
    }
    // One row for each point: 8 inputs, its distance, then light from the sun and the sky with waves,
    // twice, without waves, twice, and with bubbles, twice, then 4 inputs about them.
    window.trace = async (c, draws, seed) => {
      const [w, h] = [1280, 720], { render } = await stage(c, w, h), maps = [0, 1, 2, 3, 4].map((k) => { render(k); const d = new Uint16Array(4 * w * h); ocean.readSurface(d); return d })
      const at = (m, i, j) => half[maps[m][4 * i + j]], points = new Float32Array(4 * SIDE * SIDE), tilts = points.slice(), where = [], good = []
      for (let i = 0; i < w * h; i++) { const r = Math.hypot(at(0, i, 0), at(0, i, 1), at(0, i, 2)); if (at(0, i, 3) > 0.99 && r < 50) good.push(i) }
      if (good.length < 2000) return null
      let s = seed >>> 0
      for (let k = 0; k < SIDE * SIDE; k++) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0
        const i = (where[k] = good[Math.floor((s / 2 ** 32) * good.length)])
        for (let j = 0; j < 4; j++) { points[4 * k + j] = j < 3 ? at(0, i, j) : 1; tilts[4 * k + j] = at(1, i, j) }
      }
      const values = { ...survey(), lost: c.lost }
      const waves = light({ ...values, crestAir: 0 }, points, tilts, draws, seed), airy = light(values, points, tilts, draws, seed + 800), level = light({ ...values, calm: 1, crestAir: 0 }, points, tilts, draws / 2, seed + 500)
      const rows = new Float32Array(61 * SIDE * SIDE)
      for (let k = 0; k < SIDE * SIDE; k++) {
        for (let j = 0; j < 8; j++) rows[61 * k + j] = at(j < 4 ? 2 : 3, where[k], j % 4)
        rows[61 * k + 8] = Math.hypot(...points.subarray(4 * k, 4 * k + 3));
        [...waves, ...level, ...airy].forEach((a, i) => rows.set(a.subarray(8 * k, 8 * k + 8), 61 * k + 9 + 8 * i))
        for (let j = 0; j < 4; j++) rows[61 * k + 57 + j] = at(4, where[k], j)
      }
      const bytes = new Uint8Array(rows.buffer), text = []
      for (let i = 0; i < bytes.length; i += 32768) text.push(String.fromCharCode(...bytes.subarray(i, i + 32768)))
      const error = gl.getError()
      if (error) throw Error('WebGL error ' + error)
      return { rows: btoa(text.join('')), rough: values.rough }
    }
  }, { trace, ...scattering() })
  return { page, close: () => browser.close() }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { page, close } = await open(url), chosen = only ? cases.filter((c) => new RegExp(only).test(c.name)) : cases, draws = +(process.env.DRAWS || 64)
  fs.mkdirSync(out, { recursive: true })
  for (const c of chosen) {
    const start = Date.now(), r = await page.evaluate(([c, d, s]) => trace(c, d, s), [c, draws, 1000 * (cases.indexOf(c) + 1)])
    if (!r) { console.log(c.name, 'shows too little water'); continue }
    const bytes = Buffer.from(r.rows, 'base64'), rows = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
    fs.writeFileSync(`${out}/${c.name}.bin`, bytes)
    fs.writeFileSync(`${out}/${c.name}.json`, JSON.stringify(c))
    const n = rows.length / 61, mean = (k) => { let s = 0; for (let j = 0; j < n; j++) s += rows[61 * j + k]; return s / n }
    const against = (k, l) => [0, 1, 2, 3].map((j) => ((mean(k + j) + mean(k + 8 + j)) / (mean(l + j) + mean(l + 8 + j))).toFixed(2)).join(' ')
    console.log(c.name.padEnd(10), c.scene.padEnd(8), 'sun', c.sun.toFixed(0).padStart(2), 'against a level sea: sun', against(9, 25), 'sky', against(13, 29), 'with bubbles', against(41, 25), against(45, 29), 'rough', r.rough.toFixed(4), Date.now() - start + 'ms')
  }
  await close()
}
