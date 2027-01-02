import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createScene, sceneNames, spectrum } from 'nalu.js'
import { whitecapCover, whitecapState, pressing } from '../web/lib/whitecaps.js'

test('whitecaps start at seven knots, grow with the wind and stay off where no wind is set', () => {
  assert.equal(whitecapCover(0), 0)
  assert.equal(whitecapCover(3.6), 0)
  for (let wind = 4; wind < 30; wind += 0.5) assert.ok(whitecapCover(wind + 0.5) > whitecapCover(wind))
  // The two measured curves meet at 10.2 m/s.
  assert.ok(Math.abs(whitecapCover(10.19) / whitecapCover(10.21) - 1) < 0.05)
  for (const name of sceneNames.slice(0, 5)) {
    const scene = createScene(name)
    assert.equal(whitecapState(scene).capCover, 0)
    const pressed = pressing(spectrum(scene), scene)
    const [breeze, gale] = [8, 20].map((windSpeed) => whitecapState({ ...scene, windSpeed }, pressed))
    assert.ok(gale.capCover > breeze.capCover && gale.capLimit < breeze.capLimit && gale.capLimit > 0, name)
    assert.equal(whitecapState({ ...scene, windSpeed: 20, whitecaps: 0 }, pressed).capCover, 0)
  }
})

// Optional GPU check against a running demo server, as in layers.test.js.
const url = process.env.NALU_BROWSER_URL
test('more wind makes more foam, the same after a jump in time, and with the host’s own surroundings', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.CHROMIUM_FLAGS?.split(/\s+/),
  })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const { white, jump, error } = await page.evaluate(async () => {
      const { createOcean, createScene } = await import('./nalu.js')
      const size = { width: 480, height: 480 }
      const shoot = (ocean, scene, t) => {
        ocean.render(t, scene, size)
        const pixels = new Uint8Array(480 * 480 * 4)
        ocean.gl.readPixels(0, 0, 480, 480, ocean.gl.RGBA, ocean.gl.UNSIGNED_BYTE, pixels)
        return pixels
      }
      const sea = (windSpeed) => {
        const scene = Object.assign(createScene('boats'), { capeDory: false, followBoat: false, windSpeed })
        scene.camera = { pos: [0, 0], yaw: 0, pitch: -Math.PI / 2, height: 30 }
        return scene
      }
      const ocean = await createOcean(document.createElement('canvas'))
      const share = (a, b) => {
        let n = 0
        for (let i = 0; i < a.length; i += 4) n += a[i] - b[i] > 60
        return n / (a.length / 4)
      }
      const bare = shoot(ocean, sea(0), 50), white = [3, 8, 14, 22].map((wind) => share(shoot(ocean, sea(wind), 50), bare))
      const scene = sea(14)
      for (let i = 30; i > 0; i--) shoot(ocean, scene, 50 - i / 60)
      const played = shoot(ocean, scene, 50)
      shoot(ocean, scene, 4000)
      const jumped = shoot(ocean, scene, 50)
      const jump = played.reduce((most, v, i) => Math.max(most, Math.abs(v - jumped[i])), 0)
      ocean.dispose()
      // The host's surroundings take the texture units of the boats.
      const waterEnvironment = `uniform sampler2D hostA,hostB;
        float environmentSun(vec3 p){return textureLod(hostA,p.xz,0.).r;}
        vec3 environmentLight(vec3 p,vec3 r,vec2 s,vec3 sky){return sky*textureLod(hostB,r.xz,0.).r;}`
      const other = await createOcean(document.createElement('canvas'), { waterEnvironment }), { gl } = other
      const texture = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4).fill(255))
      other.render(50, { ...sea(14), separateClouds: true }, { ...size, environment: { hostA: texture, hostB: texture } })
      const error = gl.getError()
      other.dispose()
      return { white, jump, error }
    })
    assert.equal(white[0], 0)
    assert.ok(white[1] > 0 && white[2] > 2 * white[1] && white[3] > 1.5 * white[2], `foam over ${white}`)
    assert.ok(white[3] < 0.2)
    assert.ok(jump <= 1, `a jump changes the picture by ${jump} levels`)
    assert.equal(error, 0)
  } finally {
    await browser.close()
  }
})
