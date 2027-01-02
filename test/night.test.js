import { test } from 'node:test'
import assert from 'node:assert/strict'

// Optional GPU check against a running demo server, as in layers.test.js.
const url = process.env.NALU_BROWSER_URL
test('a sky looks the same whichever sky was there before it', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.CHROMIUM_FLAGS?.split(/\s+/),
  })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const found = await page.evaluate(async () => {
      const { createOcean, createScene, setWeather } = await import('./nalu.js')
      const size = { width: 320, height: 180 }, found = []
      const under = (sunElevation, more) => {
        const scene = createScene('daytime')
        setWeather(scene, 'trades')
        Object.assign(scene.sim, { night: true, sunElevation })
        return Object.assign(scene, more)
      }
      const skies = {
        day: () => under(60), evening: () => under(8), dusk: () => under(-6), late: () => under(-15), night: () => under(-40),
        flashes: () => under(-40, { lightning: 12 }), rain: () => under(-40, { rain: 15, windSpeed: 15 }),
        storm: () => createScene('storm'), cloudy: () => createScene('cloudy'),
      }
      const start = async () => {
        const ocean = await createOcean(document.createElement('canvas'))
        // The stars arrive a moment after the first night is drawn.
        const scene = createScene('cloudy')
        Object.assign(scene.sim, { night: true, sunElevation: -40 })
        for (let i = 0; i < 400 && (i < 3 || ocean.render(50, scene, size).settling); i++) {
          ocean.render(50, scene, size)
          await new Promise((done) => setTimeout(done, 10))
        }
        return ocean
      }
      const shoot = async (ocean, name, beside = 0) => {
        const scene = skies[name](), pixels = new Uint8Array(size.width * size.height * 4)
        scene.sim.sunElevation += beside
        await ocean.prepare(scene)
        for (let i = 0; i < 12; i++) ocean.render(50 + i / 1000, scene, size)
        ocean.gl.readPixels(0, 0, size.width, size.height, ocean.gl.RGBA, ocean.gl.UNSIGNED_BYTE, pixels)
        return pixels
      }
      const alone = {}
      for (const name of Object.keys(skies)) {
        const ocean = await start()
        // Come from almost the same sky, so nothing of another one can be left.
        await shoot(ocean, name, 0.02)
        alone[name] = await shoot(ocean, name)
        ocean.dispose()
      }
      for (const path of ['day night day', 'night day evening', 'day late', 'day dusk night day', 'day flashes day', 'rain day', 'night storm cloudy', 'storm late day']) {
        const ocean = await start(), names = path.split(' ')
        let pixels
        for (const name of names) pixels = await shoot(ocean, name)
        const last = alone[names.at(-1)]
        let sum = 0
        for (let i = 0; i < pixels.length; i++) sum += Math.abs(pixels[i] - last[i])
        found.push({ path, off: sum / pixels.length })
        ocean.dispose()
      }
      return found
    })
    for (const { path, off } of found) assert.ok(off < 1, `${path}: ${off} levels away from the last sky alone`)
  } finally {
    await browser.close()
  }
})
