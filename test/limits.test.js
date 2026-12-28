import { test } from 'node:test'
import assert from 'node:assert/strict'

// Optional GPU check against a running demo server, as in layers.test.js.
const url = process.env.NALU_BROWSER_URL
test('the picture holds up at night, on long clocks and far from the origin', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.CHROMIUM_FLAGS?.split(/\s+/),
  })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const found = await page.evaluate(async () => {
      const { createOcean, createScene, setWeather, setSky } = await import('./nalu.js')
      const width = 480, height = 270
      const start = async () => createOcean(document.createElement('canvas'))
      // Brightness of every pixel, once the sky and the water level under the eye have settled.
      const shoot = async (ocean, scene, t = 5) => {
        const { gl } = ocean, pixels = new Uint8Array(width * height * 4)
        // The stars have to be fetched, which takes a while on a busy machine.
        for (let i = 0, settling = true; settling || i < 8; i++) {
          if (i === 2000) throw Error('The picture does not settle')
          settling = ocean.render(t, scene, { width, height }).settling
          gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
          await new Promise((done) => setTimeout(done, 2))
        }
        return Array.from({ length: width * height }, (_, i) => (pixels[4 * i] + pixels[4 * i + 1] + pixels[4 * i + 2]) / 3)
      }
      const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length
      const apart = (a, b) => mean(a.map((v, i) => Math.abs(v - b[i])))
      const sceneOf = (name, sky, elevation) => {
        const scene = createScene(name)
        if (sky) setWeather(scene, sky)
        if (elevation != null) setSky(scene.sim, 'sunElevation', elevation)
        return scene
      }
      const found = { order: [], clock: [], blocks: [] }

      // A sky first seen at night must look like one first seen by day.
      for (const [name, sky] of [['daytime', 'trades'], ['sunset', 'noon'], ['daytime', 'dusk']]) {
        const fresh = await start(), used = await start()
        const night = await shoot(fresh, sceneOf(name, sky, -20))
        await shoot(used, sceneOf(name, sky))
        const later = await shoot(used, sceneOf(name, sky, -20))
        found.order.push({ name, sky, night: mean(night), later: mean(later), day: mean(await shoot(used, sceneOf(name, 'noon'))) })
        fresh.dispose(), used.dispose()
      }

      // The sea moves as far in half a second after fifty years as it does at the start.
      const ocean = await start(), scene = createScene('daytime')
      scene.camera.pitch = -0.4
      for (const t of [5, 86400 * 365 + 5, 1.8e9 + 5])
        found.clock.push(apart(await shoot(ocean, scene, t), await shoot(ocean, scene, t + 0.5)))

      // Neighbouring pixels fall into the same block when positions are too coarse.
      for (const pos of [[0, 0], [4e5, 0], [3e6, -5e6]]) {
        scene.camera.pos = pos
        const picture = await shoot(ocean, scene)
        let same = 0
        for (let i = 0; i < width * 100; i++) same += picture[i] === picture[i + 1]
        found.blocks.push(same / (width * 100))
      }
      ocean.dispose()
      return found
    })
    for (const { name, sky, night, later, day } of found.order) {
      assert.ok(Math.abs(night - later) < 1, `${sky} in ${name} is ${night} first seen at night, ${later} otherwise`)
      assert.ok(night < 0.4 * day, `night is darker than day for ${sky} in ${name}`)
    }
    const [now, ...later] = found.clock
    for (const moved of later) assert.ok(moved > 0.6 * now && moved < 1.6 * now, `the sea moves by ${moved}, not ${now}`)
    const [here, ...away] = found.blocks
    for (const same of away) assert.ok(same < here + 0.1, `${same} of the pixels are alike, not ${here}`)
  } finally {
    await browser.close()
  }
})
