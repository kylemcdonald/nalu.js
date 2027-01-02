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
test('each whitecap leaves one short trail that fades, and as much foam as is measured at sea', { skip: !url }, async () => {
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
      const ocean = await createOcean(document.createElement('canvas')), { gl } = ocean, size = 512
      const shoot = (scene, t, whitecaps) => {
        const pixels = new Uint8Array(size * size * 4)
        for (let i = 0; i < 2; i++) ocean.render(t, { ...scene, whitecaps }, { width: size, height: size })
        gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        return pixels
      }
      const found = []
      // Long waves that carry many short ones, over a swell. It is the short ones that break.
      const mixed = {
        waves: 0.05, waveWidth: 0.5, spread: 0.46, crestFocus: 0.7, chop: 1.15, tail: 0.05, tailTilt: 0.28, tailCut: 0.15,
        swell: 0.02, wavelength: 170, swellWidth: 0.2, swellSharp: 0.5,
      }
      // Length of the waves, wind, and the height of an eye that looks straight down.
      for (const [peak, windSpeed, height, more] of [
        [5, 9, 300], [5, 14, 1000], [18, 11, 150], [18, 11, 620], [60, 16, 620], [60, 16, 2000], [100, 25, 4000],
        [36, 8, 500, { ...mixed, tiles: [290, 22, 4000] }], [88, 13, 1200, { ...mixed, tiles: [400, 28, 4000] }],
      ]) {
        const scene = Object.assign(createScene('boats'), {
          capeDory: false, followBoat: false, windSpeed, focal: 805, waves: 0.111, peak, waveWidth: 0.78, direction: -58,
          tiles: [14.4 * peak, 6.5, 16.7 * peak], swell: 0, ...more, camera: { pos: [0, 0], yaw: 0, pitch: -Math.PI / 2, height },
        })
        Object.assign(scene.sim, { low: false, sunElevation: 72 })
        const along = [-Math.sin(58 * Math.PI / 180), Math.cos(58 * Math.PI / 180)], alike = new Float64Array(60)
        let cover = 0
        for (const t of [12, 47, 91]) {
          const white = shoot(scene, t, 1), bare = shoot(scene, t, 0), foam = new Float32Array(size * size)
          for (let i = 0; i < foam.length; i++) foam[i] = Math.max(0, Math.min(1, (white[4 * i] - bare[4 * i]) / (215 - bare[4 * i])))
          const mean = foam.reduce((a, b) => a + b) / foam.length
          cover += mean / 3
          // How much the foam looks like itself some pixels downwind.
          for (let d = 0; d < 60; d++) {
            const step = Math.round(along[1] * d) * size + Math.round(along[0] * d)
            for (let y = 60; y < size - 60; y += 2)
              for (let x = 60; x < size - 60; x += 2) alike[d] += (foam[y * size + x] - mean) * (foam[y * size + x + step] - mean)
          }
        }
        // It may only fall with the distance. Within a wave's length no other crest is near.
        const pixel = height / 805 * 540 / size, wave = Math.min(59, Math.round(0.9 * peak / pixel))
        let least = 1, repeats = 0
        for (let d = 1; d <= wave; d++) {
          least = Math.min(least, alike[d] / alike[0])
          repeats = Math.max(repeats, alike[d] / alike[0] - least)
        }
        const end = alike.findIndex((a) => a < 0.2 * alike[0])
        found.push({ peak, windSpeed, height, cover, repeats, trail: (end < 0 ? 60 : end) * pixel / peak })
      }
      ocean.dispose()
      return found
    })
    for (const { peak, windSpeed, height, cover, repeats, trail } of found) {
      const sea = `${peak} m waves in ${windSpeed} m/s from ${height} m`, share = cover / whitecapCover(windSpeed)
      assert.ok(repeats < 0.04, `${sea}: foam repeats along the wind (${repeats})`)
      assert.ok(trail < 0.6, `${sea}: trails ${trail} waves long`)
      assert.ok(share > 0.4 && share < 3, `${sea}: ${share} times the foam measured at sea`)
    }
  } finally {
    await browser.close()
  }
})
