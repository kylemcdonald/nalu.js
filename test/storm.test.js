import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lightningAt, rainState, rainFog, RAIN_SPAN } from '../web/lib/storm.js'
import { createScene, sceneNames } from '../web/lib/scenes.js'

test('lightning is rare, soft and the same for the same time, however much of it a scene asks for', () => {
  for (const rate of [3, 12, 1000]) {
    let last = 0, rising = false, pulses = 0, steepest = 0
    const recent = []
    for (let i = 0; i < 3600 * 60; i++) {
      const t = 7e4 + i / 60, { strength } = lightningAt(t, rate)
      assert.ok(strength >= 0 && strength < 1.3)
      steepest = Math.max(steepest, strength - last)
      if (strength > last && !rising) {
        recent.push(t)
        pulses++
      }
      rising = strength > last
      while (recent[0] < t - 1) recent.shift()
      // Three a second is the limit of WCAG 2.3.1.
      assert.ok(recent.length <= 2, `${recent.length} pulses in the second before ${t}`)
      last = strength
    }
    assert.ok(pulses > Math.min(rate, 12) * 55 && pulses < Math.min(rate, 12) * 100, `${pulses} pulses an hour`)
    assert.ok(steepest < 0.35, 'it never lights up from one frame to the next')
  }
  assert.deepEqual(lightningAt(1234.5, 8), lightningAt(1234.5, 8))
  // Most of it comes from one storm cell.
  let near = 0, flashes = 0
  for (let n = 0, last = -9; n < 36e4; n++) {
    const t = n / 50, { strength, bearing } = lightningAt(t, 4, 90)
    if (strength < 0.3 || t - last < 2) continue
    last = t
    flashes++
    near += Math.abs(bearing - Math.PI / 2) < 0.4
  }
  assert.ok(flashes > 450 && flashes < 490 && near / flashes > 0.75 && near / flashes < 0.92, `${near} of ${flashes} from the cell`)
  assert.equal(lightningAt(1234.5, 0).strength, 0)
  assert.equal(lightningAt(1234.5).strength, 0)
})

test('rain starts at nothing, hides more the heavier it falls and stays below the clouds', () => {
  for (const name of sceneNames) if (name !== 'storm') {
    const scene = createScene(name)
    assert.equal(scene.rain, 0)
    assert.equal(scene.lightning, 0)
    assert.deepEqual(rainState(scene, 5, [0, 0]), { rain: 0, rainFog: 0 })
  }
  const scene = createScene('storm')
  const light = rainState({ ...scene, rain: 1 }, 5, [0, 0]), heavy = rainState({ ...scene, rain: 50 }, 5, [0, 0])
  assert.ok(heavy.rainDrops > 5 * light.rainDrops && heavy.rainFog > 10 * light.rainFog)
  // One sees about 1.2 km in a downpour: 3.9 over what is lost per km.
  assert.ok(3.9 / rainFog(50) > 0.8 && 3.9 / rainFog(50) < 1.6)
  assert.deepEqual(rainState(scene, 1000 * scene.sim.lowBase + 1, [0, 0]), { rain: 0, rainFog: 0 })
  // Far from the origin the drops keep the same places.
  const far = rainState(scene, 5, [RAIN_SPAN * 10922 + 3.25, -RAIN_SPAN * 5 + 1])
  assert.deepEqual(far.rainEye, [3.25, 1])
})

// Optional GPU check against a running demo server, as in layers.test.js.
const url = process.env.NALU_BROWSER_URL
test('a storm looks the same after a jump, flashes only where allowed, and its parts go with everything else', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.CHROMIUM_FLAGS?.split(/\s+/),
  })
  try {
    const page = await browser.newPage()
    const open = () => page.goto(new URL('lib/nalu.js', url).href)
    await open()
    const tools = () => {
      globalThis.picture = (ocean, width, height) => {
        const pixels = new Uint8Array(width * height * 4)
        ocean.gl.readPixels(0, 0, width, height, ocean.gl.RGBA, ocean.gl.UNSIGNED_BYTE, pixels)
        return pixels
      }
      globalThis.apart = (a, b) => {
        let sum = 0
        for (let i = 0; i < a.length; i += 4) sum += Math.abs(a[i + 1] - b[i + 1])
        return sum / (a.length / 4)
      }
      globalThis.size = { width: 480, height: 270 }
    }
    await page.evaluate(tools)
    const found = await page.evaluate(async () => {
      const { createOcean, createScene, lightningAt, setWeather } = await import('./nalu.js')
      const ocean = await createOcean(document.createElement('canvas'))
      const draw = (scene, t, before = 0) => {
        for (let i = before; i >= 0; i--) ocean.render(t - i / 60, scene, size)
        return picture(ocean, size.width, size.height)
      }
      const found = {}
      // Only the water and the drops: the clouds gather detail over some frames.
      const storm = Object.assign(createScene('storm'), { lightning: 0 })
      Object.assign(storm.camera, { pitch: -0.7, height: 4 })
      const played = draw(storm, 31, 30)
      draw(storm, 500)
      found.jump = apart(played, draw(storm, 31))
      found.moved = apart(played, draw(storm, 31.05))
      // A step that takes the eye past the place where the drops start over.
      storm.camera.pos = [47.99, 0]
      const near = draw(storm, 31)
      storm.camera.pos = [48.01, 0]
      const step = apart(near, draw(storm, 31))
      storm.camera.pos = [47.97, 0]
      found.seam = step / apart(near, draw(storm, 31))
      // Lightning
      const flashing = createScene('storm')
      let at = 0
      for (let t = 0; t < 600; t += 0.01) if (lightningAt(t, 12).strength > 0.95) { at = t; break }
      const { bearing } = lightningAt(at, 12)
      Object.assign(flashing.camera, { yaw: bearing, pitch: 0.05 })
      flashing.lightning = 0
      const dark = draw(flashing, at, 20)
      flashing.lightning = 12
      const lit = draw(flashing, at, 20)
      const rows = (from, to) => {
        let sum = 0
        for (let i = 4 * size.width * from; i < 4 * size.width * to; i += 4) sum += lit[i + 2] - dark[i + 2]
        return sum / (size.width * (to - from))
      }
      found.flash = { sky: rows(170, 260), sea: rows(0, 100) }
      // Rain from the scene of a boat, at night and among the clouds.
      for (const [name, change] of [
        ['boats', (s) => { s.rain = 20 }],
        ['daytime', (s) => { s.rain = 20; s.windSpeed = 12; s.sim.sunElevation = -30; s.lightning = 12 }],
        ['cloudy', (s) => { s.rain = 20; setWeather(s, 'trades'); s.camera.height = 800 }],
        ['sunset', (s) => { s.rain = 60; s.camera.height = 20000 }],
      ]) {
        const scene = createScene(name)
        change(scene)
        draw(scene, at, 2)
      }
      found.error = ocean.gl.getError()
      ocean.dispose()
      // With the page's own surroundings and clouds.
      const host = await createOcean(document.createElement('canvas'), {
        waterEnvironment: 'uniform sampler2D shadow;uniform sampler2D bank;float environmentSun(vec3 p){return texture(shadow,p.xz*.01).r;}vec3 environmentLight(vec3 p,vec3 r,vec2 s,vec3 sky){return sky*textureLod(bank,r.xz,0.).r;}',
      })
      const white = host.gl.createTexture()
      host.gl.bindTexture(host.gl.TEXTURE_2D, white)
      host.gl.texImage2D(host.gl.TEXTURE_2D, 0, host.gl.RGBA, 1, 1, 0, host.gl.RGBA, host.gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]))
      const hosted = Object.assign(createScene('storm'), { separateClouds: true })
      for (let i = 0; i < 3; i++) host.render(at + i / 60, hosted, { ...size, environment: { shadow: white, bank: white } })
      found.hosted = { error: host.gl.getError(), mean: picture(host, size.width, size.height).reduce((a, b) => a + b, 0) / (size.width * size.height * 4) }
      host.dispose()
      return found
    })
    assert.equal(found.error, 0)
    assert.equal(found.hosted.error, 0)
    assert.ok(found.hosted.mean > 60, `hosted ${found.hosted.mean}`)
    assert.ok(found.jump < 0.3, `after a jump ${found.jump}`)
    assert.ok(found.moved > 4 * found.jump, `a moment later ${found.moved}`)
    assert.ok(found.seam < 1.5, `across the seam ${found.seam}`)
    assert.ok(found.flash.sky > 6 && found.flash.sea > 1, JSON.stringify(found.flash))

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open()
    await page.evaluate(tools)
    const calm = await page.evaluate(async () => {
      const { createOcean, createScene, lightningAt, flashesAllowed } = await import('./nalu.js')
      const ocean = await createOcean(document.createElement('canvas')), scene = createScene('storm')
      let at = 0
      for (let t = 0; t < 600; t += 0.01) if (lightningAt(t, 12).strength > 0.95) { at = t; break }
      const draw = (lightning) => {
        scene.lightning = lightning
        scene.camera.yaw = lightningAt(at, 12).bearing
        for (let i = 20; i >= 0; i--) ocean.render(at - i / 60, scene, size)
        return picture(ocean, size.width, size.height)
      }
      const difference = apart(draw(0), draw(12))
      ocean.dispose()
      return { difference, allowed: flashesAllowed() }
    })
    assert.equal(calm.allowed, false)
    assert.ok(calm.difference < 0.05, `reduced motion ${calm.difference}`)
  } finally {
    await browser.close()
  }
})

test('spray flies in a strong wind only, and hangs on the waves rather than on the clock', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.CHROMIUM_FLAGS?.split(/\s+/),
  })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const found = await page.evaluate(async () => {
      const { createOcean, createScene } = await import('./nalu.js')
      const ocean = await createOcean(document.createElement('canvas')), { gl } = ocean
      const width = 640, height = 360
      const scene = Object.assign(createScene('storm'), { rain: 0, lightning: 0 })
      Object.assign(scene.camera, { yaw: 1.9, pitch: -0.1, pos: [0, 0] })
      const draw = (t, more = {}) => {
        const view = { ...scene, ...more }
        for (let i = 0; i < 2; i++) ocean.render(t, view, { width, height })
        const pixels = new Uint8Array(width * height * 4)
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        return pixels
      }
      const apart = (a, b) => {
        let most = 0, touched = 0
        for (let i = 0; i < a.length; i += 4) {
          const d = Math.abs(a[i + 1] - b[i + 1])
          most = Math.max(most, d)
          touched += d > 4
        }
        return { most, share: touched / (a.length / 4) }
      }
      const t = 90, found = {}
      found.gale = apart(draw(t), draw(t, { spray: 0 }))
      found.breeze = apart(draw(t, { windSpeed: 9 }), draw(t, { windSpeed: 9, spray: 0 }))
      // The same place reached another way, and the same moment after others.
      const first = draw(t)
      draw(4000)
      draw(t + 0.5, { camera: { ...scene.camera, pos: [500, 300], yaw: 0 } })
      found.again = apart(first, draw(t))
      // A step of a metre takes the eye past places on the grid. The spray must not jump.
      const only = (pos) => {
        const camera = { ...scene.camera, pos }, a = draw(t, { camera }), b = draw(t, { camera, spray: 0 })
        let sum = 0
        for (let i = 0; i < a.length; i += 4) sum += a[i + 1] - b[i + 1]
        return sum / 1000
      }
      found.steps = [0, 0.3, 0.6, 0.9, 1.2, 1.5].map((x) => only([x, 0]))
      found.error = gl.getError()
      ocean.dispose()
      return found
    })
    assert.equal(found.error, 0)
    assert.ok(found.gale.most > 20 && found.gale.share > 0.003 && found.gale.share < 0.2, JSON.stringify(found.gale))
    // The clouds still gather a little detail from one picture to the next.
    assert.ok(found.breeze.share < 0.0005, JSON.stringify(found.breeze))
    assert.ok(found.again.share < 0.001, JSON.stringify(found.again))
    const [low, high] = [Math.min(...found.steps), Math.max(...found.steps)]
    assert.ok(low > 0.6 * high, `spray along a path: ${found.steps.map((x) => x.toFixed(1))}`)
  } finally {
    await browser.close()
  }
})
