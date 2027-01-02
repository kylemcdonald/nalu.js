import { test } from 'node:test'
import assert from 'node:assert/strict'

// Optional GPU check against a running demo server. Keep the library and
// its ordinary Node tests free of browser automation dependencies.
const url = process.env.NALU_BROWSER_URL
test('offscreen layers project the volume and respond to weather edits', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.CHROMIUM_FLAGS?.split(/\s+/),
  })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const result = await page.evaluate(async () => {
      const { createOcean, createScene, setWeather } = await import('./nalu.js')
      const canvas = document.createElement('canvas')
      const ocean = await createOcean(canvas)
      const gl = canvas.getContext('webgl2')
      const scene = createScene('daytime')
      setWeather(scene, 'trades')
      scene.separateClouds = true
      scene.sim.deckSpan = 128
      scene.sim.cloudEpoch = scene.simStart
      scene.sim.lowStreets = 1
      scene.sim.lowCover = .54
      const texture = (size) => {
        const t = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, t)
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size, size)
        return t
      }
      const target = { fb: gl.createFramebuffer() }
      const attach = (fb, t, level = 0) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, level)
      }
      attach(target.fb, texture(256))
      const read = gl.createFramebuffer()
      const pixels = (tex, level, x, y, size, fp = false) => {
        attach(read, tex, level)
        const data = new (fp ? Float32Array : Uint8Array)(size * size * 4)
        gl.readPixels(x, y, size, size, gl.RGBA, fp ? gl.FLOAT : gl.UNSIGNED_BYTE, data)
        return data
      }
      const render = () => ocean.render(5, scene, { target, width: 256, height: 256 })
      // A guide is already attached during preparation. Verify that the
      // spectrum worker can still receive a structured clone of its input.
      scene.cloudMoisture = { texture: texture(1), span: 180 }
      let posted = false
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (...args) {
        post.apply(this, args)
        posted = true
      }
      await ocean.prepare(scene)
      Worker.prototype.postMessage = post
      delete scene.cloudMoisture
      const first = render()
      const color = new Uint8Array(4)
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb)
      gl.readPixels(128, 128, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, color)
      const a = pixels(first.deck, 0, 896, 896, 256)
      const b = pixels(first.projection, 0, 896, 896, 256)
      let count = 0, maxError = 0
      for (let i = 0; i < a.length; i += 4) {
        let through = 1
        for (let k = 0; k < 4; k++) through *= 1 - a[i + k] / 255
        maxError = Math.max(maxError, Math.abs(b[i] - 255 * (1 - through)))
        if (b[i] > 16) count++
      }
      const before = pixels(first.projection, 11, 0, 0, 1)[0]
      // Depth and light agree in each texel. Over a wide area the light is the average of the
      // light, which is more than the average depth would let through.
      const shade = pixels(first.shadow, 0, 256, 256, 256, true), wide = pixels(first.shadow, 8, 1, 1, 1, true)
      let shadeError = 0, light = 0
      for (let i = 0; i < shade.length; i += 4) {
        shadeError = Math.max(shadeError, Math.abs(shade[i + 1] - Math.exp(-shade[i])))
        light += shade[i + 1] / 65536
      }
      const shadow = { error: shadeError, light, wide: wide[1], depth: Math.exp(-wide[0]) }
      const guide = texture(1)
      scene.cloudMoisture = { texture: guide, span: 180, revision: 0 }
      const dry = pixels(render().projection, 11, 0, 0, 1)[0]
      gl.bindTexture(gl.TEXTURE_2D, guide)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 0, 0, 0]))
      scene.cloudMoisture.revision++
      const wet = pixels(render().projection, 11, 0, 0, 1)[0]
      scene.sim.low = false
      scene.sim.sheetDepth = 0
      const empty = render()
      const clear = Array.from(pixels(empty.clouds, 0, 0, 0, 1, true))
      const dimensions = [canvas.width, canvas.height]
      const normal = ocean.render(5, createScene('daytime'))
      ocean.dispose()
      // A host-supplied half deck is opaque east of the origin and
      // emits only red light. The camera and projection must agree.
      const waterEnvironment = `
        uniform float blockSun, greenBank;
        float environmentSun(vec3 p) { return 1.-blockSun; }
        vec3 environmentLight(vec3 p,vec3 ray,vec2 spread,vec3 sky) {
          return mix(sky,vec3(0.,5.,0.),greenBank*step(0.,ray.y));
        }`
      const environment = { blockSun: 0, greenBank: 0 }
      const custom = await createOcean(canvas, { waterEnvironment, cumulus: {
        uniforms: { boundary: 1 },
        glsl: `
          uniform float boundary;
          vec2 cumulusSample(vec2 at,float h,float foot){
            float x=cloudFrame(at).x-boundary;
            return vec2(step(0.,x),max(0.,-x));
          }
          vec3 cumulusLight(vec3 d,float rho,vec3 E,vec3 above,vec3 below){
            return vec3(100.,0.,0.);
          }
        `,
      } })
      Object.assign(scene.sim, { low: true, lowDense: 60, lowWind: 10, lowWindTo: 90 })
      scene.cloudSteps = 160
      scene.camera = { pos: [4000, 0], height: 50, pitch: .6, yaw: 0 }
      await custom.prepare(scene)
      const frame = custom.render(5, scene, { target, width: 256, height: 256, environment })
      const red = Array.from(pixels(frame.clouds, 0, 128, 128, 1, true))
      const columns = [900, 1024, 1150].map(x => pixels(frame.projection, 0, x, 1024, 1)[0])
      scene.camera.pos = [-4000, 0]
      const west = custom.render(15, scene, { target, width: 256, height: 256, environment })
      const open = Array.from(pixels(west.clouds, 0, 128, 128, 1, true))
      const drift = west.shadowOrigin[0] - frame.shadowOrigin[0]
      // Face west at 500 m. The ray from the eye to the sun meets the
      // 840 m cloud base 1.23 km west, while the ray reflected from
      // the water reaches it 4.83 km west. Move along that baseline
      // so first neither, then one, then both rays meet the half deck.
      Object.assign(scene.sim, {
        sunAzimuth: -90, sunElevation: 15.5, lowBase: .84, lowThick: .28,
        exposure: -3.9, response: 4, ice: false, sheet: false,
      })
      Object.assign(scene, { simHeading: -90, focal: 540, glint: .68, fogReach: 0, seek: true })
      const glitter = (east) => {
        scene.camera = { pos: [0, -east], height: 500, pitch: 0, yaw: 0 }
        const f = custom.render(5, scene, { target, width: 256, height: 256, environment })
        const through = pixels(f.clouds, 0, 128, 199, 1, true)[3]
        const mapX = east / 1000 - .5 / Math.tan(15.5 * Math.PI / 180)
        const x = Math.floor(2048 * (.5 + (mapX - f.shadowOrigin[0]) / f.surfaceSpan))
        const sunlight = pixels(f.transmission, 0, x, 1024, 1)[0]
        const patch = new Uint8Array(12 * 12 * 4)
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb)
        gl.readPixels(122, 51, 12, 12, gl.RGBA, gl.UNSIGNED_BYTE, patch)
        let brightness = 0
        for (let i = 1; i < patch.length; i += 4) brightness += patch[i] / 144
        return { through, sunlight, brightness }
      }
      const reflections = [1000, 4000, 8000].map(glitter)
      environment.blockSun = 1
      const blocked = glitter(1000)
      environment.greenBank = 1
      const reflected = glitter(1000)
      custom.dispose()
      return {
        red, columns, open, drift, reflections, blocked, reflected,
        posted, maxError, count, before, dry, wet, dimensions, clear, color: Array.from(color),
        shadow, stale: !!(empty.deck || empty.projection || normal.clouds),
        error: gl.getError(), retained: gl.isFramebuffer(target.fb) && gl.isTexture(guide),
      }
    })
    assert.equal(result.error, 0)
    assert.deepEqual(result.columns, [0, 0, 255])
    assert(result.red[0] > 50 && result.red[1] < 5 && result.red[3] < .01)
    assert.deepEqual(result.open, [0, 0, 0, 1])
    assert(Math.abs(result.drift - .1) < 1e-5)
    const [sun, hidden, shade] = result.reflections
    assert(sun.through > .99 && hidden.through < .01 && shade.through < .01, JSON.stringify(result.reflections))
    assert.deepEqual(result.reflections.map(r => r.sunlight), [255, 255, 0])
    assert(hidden.brightness > .9 * sun.brightness && hidden.brightness > shade.brightness + 40, JSON.stringify(result.reflections))
    assert.equal(result.blocked.sunlight, 255, 'Scene shadow must leave cloud transmission alone')
    assert(result.blocked.brightness < sun.brightness - 40, 'Scene shadow did not block glint')
    assert(result.reflected.brightness > result.blocked.brightness + 40, 'Missing reflected bank')
    assert.equal(result.posted, true)
    assert.equal(result.stale, false)
    assert(result.shadow.error < 2e-3 && Math.abs(result.shadow.wide - result.shadow.light) < .01, JSON.stringify(result.shadow))
    assert(result.shadow.wide > result.shadow.depth + .02, JSON.stringify(result.shadow))
    assert.equal(result.retained, true)
    assert.deepEqual(result.clear, [0, 0, 0, 1])
    assert.deepEqual(result.dimensions, [300, 150])
    assert(result.color.slice(0, 3).some((v) => v > 0))
    assert(result.count > 500 && result.maxError <= 2.5, JSON.stringify(result))
    assert(result.dry < result.before && result.before < result.wet, JSON.stringify(result))
  } finally {
    await browser.close()
  }
})
test('a steep swell passing the lens never shows the edge of the sea', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: process.env.CHROMIUM_FLAGS?.split(/\s+/) })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const holes = await page.evaluate(async () => {
      const { createOcean, createScene } = await import('./nalu.js')
      const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 }), ocean = await createOcean(canvas), { gl } = ocean
      const d = new Uint8Array(4 * 320 * 50), out = []
      for (const t of [22.8, 23, 108.9]) { // here the swell leans in furthest from beside the view
        ocean.render(t, { ...createScene('backlit'), seek: true })
        gl.readPixels(0, 0, 320, 50, gl.RGBA, gl.UNSIGNED_BYTE, d)
        let n = 0
        // Where no water is drawn, the picture is a dark brown. Dark water is blue.
        for (let i = 0; i < d.length; i += 4) n += Math.max(d[i], d[i + 1], d[i + 2]) < 40 && d[i] >= d[i + 2] - 2
        out.push(n)
      }
      ocean.dispose()
      return out
    })
    assert.ok(Math.max(...holes) < 20, `pixels without water: ${holes}`)
  } finally {
    await browser.close()
  }
})
