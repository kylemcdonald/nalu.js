import { test } from 'node:test'
import assert from 'node:assert/strict'

// Optional GPU check against a running demo server, as in layers.test.js.
const url = process.env.NALU_BROWSER_URL
test('a low eye in a big swell sees crests above the horizon and no gaps in the sea', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.CHROMIUM_FLAGS?.split(/\s+/),
  })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const views = await page.evaluate(async () => {
      const { createOcean, createScene } = await import('./nalu.js')
      const width = 480, height = 270
      const ocean = await createOcean(document.createElement('canvas'), { geometry: true })
      const surface = new Uint16Array(width * height * 4)
      const half = (h) => {
        const e = (h >> 10) & 31, m = h & 1023
        return (h & 0x8000 ? -1 : 1) * (e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24)
      }
      const views = []
      for (const pitch of [0, -0.7, -1.1]) for (let k = 0; k < 5; k++) {
        const scene = createScene('daytime')
        Object.assign(scene, { swell: 0.115, wavelength: 50 })
        Object.assign(scene.camera, { pos: [k * 37, k * 61], yaw: k, pitch, height: 3 })
        // The water level under the eye is read back a frame or two late.
        const settle = async () => {
          let pose
          for (let i = 0; i < 5; i++) {
            pose = ocean.render(5 + k, scene, { width, height })
            ocean.gl.finish()
            await new Promise((done) => setTimeout(done, 2))
          }
          return pose
        }
        scene.camera.height = (await settle()).water + 1.5
        await settle()
        ocean.readSurface(surface)
        const horizon = height / 2 - Math.tan(pitch) * scene.focal * height / 540
        let crest = 0, crestAsSky = 0, gap = 0
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          const i = 4 * (y * width + x), covered = half(surface[i + 3]) > 0.5
          if (y < horizon - 4) gap += !covered
          else if (y > horizon + 3 && half(surface[i]) !== 0) covered ? crest++ : crestAsSky++
        }
        views.push({ pitch, crest, crestAsSky, gap })
      }
      ocean.dispose()
      return views
    })
    assert.ok(views.some((v) => v.crest > 1000), 'a crest stands above the horizon')
    for (const v of views) {
      assert.equal(v.crestAsSky, 0, `sea drawn as sky at pitch ${v.pitch}`)
      assert.equal(v.gap, 0, `gap in the sea at pitch ${v.pitch}`)
    }
  } finally {
    await browser.close()
  }
})
