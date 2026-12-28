import { test } from 'node:test'
import assert from 'node:assert/strict'

// Optional GPU check against a running demo server, as in layers.test.js.
const url = process.env.NALU_BROWSER_URL
test('climbing to the clouds leaves no stripes on the sea and no late updates', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.CHROMIUM_FLAGS?.split(/\s+/),
  })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const { stripes, lag } = await page.evaluate(async () => {
      const { createOcean, createScene, setWeather } = await import('./nalu.js')
      const width = 480, height = 270, rows = 140
      const canvas = Object.assign(document.createElement('canvas'), { width, height })
      const ocean = await createOcean(canvas), gl = ocean.gl
      const pixels = new Uint8Array(width * height * 4)
      // The mean of each column of the sea, from 0 to 255.
      const columns = () => {
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        return Array.from({ length: width }, (_, x) => {
          let sum = 0
          for (let y = 0; y < rows; y++) for (let c = 0; c < 3; c++) sum += pixels[4 * (y * width + x) + c]
          return sum / rows / 3
        })
      }
      const scene = createScene('boats')
      setWeather(scene, 'dusk')
      scene.followBoat = false
      Object.assign(scene.camera, { pos: [13800, 22200], yaw: 5.4, pitch: -0.3 })
      const base = 1000 * scene.sim.lowBase, reach = 30
      let t = 605, stripes = 0, lag = 0
      for (let i = 0; i <= 96; i++) {
        scene.camera.height = base - 290 + 3 * i
        ocean.render((t += 1 / 60), scene)
        if (i < 24 || i % 24) continue
        const moving = columns()
        for (let k = 0; k < 18; k++) ocean.render(t, scene)
        const still = columns()
        lag = Math.max(lag, ...moving.map((v, x) => Math.abs(v - still[x])))
        let square = 0
        for (let x = reach; x < width - reach; x++) {
          const near = moving.slice(x - reach, x + reach + 1)
          square += (moving[x] - near.reduce((a, b) => a + b) / near.length) ** 2 / (width - 2 * reach)
        }
        stripes = Math.max(stripes, Math.sqrt(square))
      }
      ocean.dispose()
      return { stripes, lag }
    })
    assert.ok(stripes < 0.8, `stripes of ${stripes.toFixed(2)} levels`)
    assert.ok(lag < 0.5, `the sea trails the camera by ${lag.toFixed(2)} levels`)
  } finally {
    await browser.close()
  }
})
