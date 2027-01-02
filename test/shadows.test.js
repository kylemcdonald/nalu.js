import { test } from 'node:test'
import assert from 'node:assert/strict'

// Optional GPU check against a running demo server, as in layers.test.js.
const url = process.env.NALU_BROWSER_URL
test('low clouds shade the sea from below and above them, and leave a clear sky alone', { skip: !url }, async () => {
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
      const ocean = await createOcean(document.createElement('canvas')), { gl } = ocean
      const width = 480, height = 270
      const shoot = (scene) => {
        for (let i = 0; i < 6; i++) ocean.render(20, scene, { width, height })
        const pixels = new Uint8Array(width * height * 4)
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        return pixels
      }
      const view = (sky, high, pitch) => {
        const scene = createScene('cloudy')
        setWeather(scene, sky)
        Object.assign(scene, { focal: 500 })
        scene.sim.lowCover = 0.85
        Object.assign(scene.camera, { height: high, pitch, yaw: 0 })
        return scene
      }
      const found = {}
      for (const [name, sky, high, pitch] of [['below', 'trades', 600, -0.3], ['above', 'trades', 2600, -0.9], ['clear', 'noon', 600, -0.5]]) {
        const scene = view(sky, high, pitch), plain = shoot(scene)
        scene.cloudShadows = 1
        const shaded = shoot(scene)
        let darker = 0, most = 0, redder = 0
        for (let i = 0; i < plain.length; i += 4) {
          const step = plain[i + 1] - shaded[i + 1]
          darker += step > 12
          most = Math.max(most, Math.abs(step))
          // Shade takes light away and leaves the color of the water.
          if (step > 12) redder += shaded[i] - plain[i] > 12
        }
        found[name] = { darker: darker / (width * height), most, redder: redder / Math.max(1, darker), error: gl.getError() }
      }
      ocean.dispose()
      return found
    })
    for (const name of ['below', 'above']) {
      assert.ok(found[name].darker > 0.01 && found[name].darker < 0.5, `${name}: ${found[name].darker} of the picture in shade`)
      assert.ok(found[name].redder < 0.05, `${name}: shade turns ${found[name].redder} of the water red`)
      assert.equal(found[name].error, 0)
    }
    assert.equal(found.clear.most, 0)
  } finally {
    await browser.close()
  }
})
