import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createScene, sceneNames, spectrum } from 'nalu.js'
import { strongest, seaUnder, rideOver } from '../web/lib/surface.js'
import { epochOf } from '../web/lib/spectrum.js'

const at = (scene, bands, t, boat) => {
  const { epoch, within } = epochOf(t + scene.waveEpoch), rad = Math.PI / 180
  return seaUnder(bands, {
    ...scene, epoch, seedTime: within, boat, swellAngle: scene.swellHeading * rad, trainAngle: scene.trainHeading * rad,
  })
}
test('the height of the sea depends on time and place alone and moves without jerks', () => {
  for (const name of sceneNames) {
    const scene = createScene(name), bands = strongest(spectrum(scene), scene)
    let last = at(scene, bands, 30, [3, 4]), most = 0
    for (let i = 1; i <= 240; i++) {
      const now = at(scene, bands, 30 + i / 60, [3, 4])
      // The steep front of a breaker in a storm does pass within a moment.
      assert.ok(Math.abs(now - last) < (name === 'storm' ? 1 : 0.06), `${name} moves by ${now - last} m in a frame`)
      most = Math.max(most, Math.abs(now))
      last = now
    }
    assert.ok(most > 0.03 && most < (name === 'storm' ? 16 : 8), `${name} reaches ${most} m`)
    at(scene, bands, 9e5, [-70, 20])
    assert.equal(at(scene, bands, 34, [3, 4]), last)
  }
  const flat = Object.assign(createScene(), { swell: 0, waves: 0, ripples: 0, tail: 0 })
  assert.equal(at(flat, strongest(spectrum(flat), flat), 5, [0, 0]), 0)
})

test('an eye in the way of the waves of a storm is lifted over them gently', () => {
  const scene = createScene('storm'), bands = strongest(spectrum(scene), scene), rad = Math.PI / 180
  const eye = (t, height, boat = [0, 0], more = {}) => {
    const view = { ...scene, ...more, height, boat, swellAngle: scene.swellHeading * rad, trainAngle: scene.trainHeading * rad }
    return rideOver(bands, view, t, scene.waveEpoch, 0.9)
  }
  for (const height of [scene.camera.height, 2]) {
    let last, speed, hardest = 0, closest = Infinity, lifted = 0
    for (let i = 0; i < 60 * 60; i++) {
      const t = 200 + i / 60, now = eye(t, height)
      closest = Math.min(closest, now - at(scene, bands, t, [0, 0]))
      lifted += now > height
      if (speed !== undefined) hardest = Math.max(hardest, Math.abs((now - last) * 60 - speed) * 60)
      if (last !== undefined) speed = (now - last) * 60
      last = now
    }
    assert.ok(closest > 0.3, `${closest} m from the water`)
    assert.ok(hardest < 25, `${hardest} m/s² from ${height} m`)
    assert.ok(height > 2 || lifted > 600)
  }
  const there = eye(229.8, 2)
  eye(7000, 2)
  eye(229.8, 2, [40, 9])
  assert.equal(eye(229.8, 2), there)
  assert.notEqual(eye(229.8, 2, [0, 0], { swellSharp: 0 }), there)
  // In a calmer sea the eye stays where the scene puts it.
  const calm = createScene(), waves = strongest(spectrum(calm), calm)
  assert.equal(rideOver(waves, { ...calm, height: 1.5, boat: [0, 0] }, 5, calm.waveEpoch, 0.9), 1.5)
})

test('an eye that travels with a boat is lifted over the crests further along its way', () => {
  const scene = createScene('storm'), bands = strongest(spectrum(scene), scene), rad = Math.PI / 180
  for (const course of [0.4, 2.5, 4.6]) {
    const path = (t) => [7 * t * Math.sin(course), 7 * t * Math.cos(course)]
    const eye = (t) => rideOver(bands, {
      ...scene, height: 2, boat: path(t), swellAngle: scene.swellHeading * rad, trainAngle: scene.trainHeading * rad,
    }, t, scene.waveEpoch, 0.9, path)
    let last, speed, hardest = 0, closest = Infinity, looks, fresh = 0
    for (let i = 0; i < 60 * 40; i++) {
      const t = 90 + i / 60, now = eye(t)
      closest = Math.min(closest, now - at(scene, bands, t, path(t)))
      if (speed !== undefined) hardest = Math.max(hardest, Math.abs((now - last) * 60 - speed) * 60)
      if (last !== undefined) speed = (now - last) * 60
      if (looks) for (const [k, look] of bands.near.heights) fresh += looks.get(k) !== look
      looks = bands.near.heights
      last = now
    }
    assert.ok(closest > 0.3, `${closest} m from the water`)
    assert.ok(hardest < 25, `${hardest} m/s²`)
    assert.ok(fresh < 60 * 40 / 5, `${fresh} heights worked out for 2400 pictures`)
    const there = eye(100)
    eye(5000)
    assert.ok(Math.abs(eye(100) - there) < 1e-9)
  }
})

// Optional GPU check against a running demo server, as in layers.test.js.
const url = process.env.NALU_BROWSER_URL
test('the height worked out in the page is that of the drawn sea, right after a jump too', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.CHROMIUM_FLAGS?.split(/\s+/),
  })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const { apart, jumps } = await page.evaluate(async () => {
      const { createOcean, createScene, sceneNames, boatAt } = await import('./nalu.js')
      const ocean = await createOcean(document.createElement('canvas')), { gl } = ocean
      const width = 320, height = 180, size = { width, height }, apart = [], jumps = []
      const grab = () => {
        const pixels = new Uint8Array(width * height * 4)
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        return pixels
      }
      for (const name of [...sceneNames, 'speedboat']) {
        const scene = createScene(name)
        await ocean.prepare(scene)
        // Straight down, the distance to the water and its height add up to the height of the eye.
        for (let i = 0; i < 12; i++) {
          const t = 25 + 61.7 * i, down = { ...scene, followBoat: false, camera: { ...scene.camera, height: 3, pitch: -Math.PI / 2 } }
          const [x, z, heading] = boatAt(t, scene)
          // With a boat, over the wave at the side of its stern.
          if (scene.capeDory || scene.motorBoat)
            down.camera.pos = [x - 9 * Math.sin(heading) + 2.5 * Math.cos(heading), z - 9 * Math.cos(heading) - 2.5 * Math.sin(heading)]
          const pose = ocean.render(t, down, size)
          apart.push([name, t, pose.height - ocean.focusAt(0.5, 0.5) - pose.water])
        }
        // The same sea, played for a while or jumped to. The sky settles over some frames, so
        // look down at the water, from low over it.
        const low = { ...scene, camera: { ...scene.camera, height: 1.2, pitch: -0.5 } }
        for (let i = 30; i > 0; i--) {
          ocean.render(100 - i / 60, low, size)
          if (i % 4 === 0) await new Promise((done) => setTimeout(done))
        }
        for (let i = 0; i < 8; i++) ocean.render(100, low, size)
        const played = grab()
        ocean.render(7000, low, size)
        ocean.render(100, low, size)
        const jumped = grab()
        jumps.push([name, Math.sqrt(played.reduce((sum, v, i) => sum + (v - jumped[i]) ** 2, 0) / played.length)])
      }
      ocean.dispose()
      return { apart, jumps }
    })
    // Where a high sea folds over, one place has several heights. The eye keeps 30 cm from all of them.
    for (const [name, t, gap] of apart) assert.ok(Math.abs(gap) < (name === 'storm' ? 0.2 : 0.06), `${name} at ${t} s is off by ${gap} m`)
    for (const [name, rms] of jumps) assert.ok(rms < 0.5, `${name} differs by ${rms} levels after a jump`)
  } finally {
    await browser.close()
  }
})

test('no part of the view misses the sea, however high the waves of the wind are', { skip: !url }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.CHROMIUM_FLAGS?.split(/\s+/),
  })
  try {
    const page = await browser.newPage()
    await page.goto(new URL('lib/nalu.js', url).href)
    const { holes, apart } = await page.evaluate(async () => {
      const { createOcean, createScene } = await import('./nalu.js')
      const ocean = await createOcean(document.createElement('canvas')), { gl } = ocean, size = { width: 480, height: 270 }, holes = []
      const pixels = new Uint8Array(size.width * size.height * 4)
      const seas = [[30, 4], [50, 7], [60, 5], [100, 12]].map(([peak, height]) => Object.assign(createScene('boats'), {
        capeDory: false, followBoat: false, windSpeed: 16, focal: 900, waves: 0.111, peak, waveWidth: 0.78, direction: -58, swell: 0,
        tiles: [14.4 * peak, 6.5, 16.7 * peak], camera: { pos: [0, 0], yaw: 0, pitch: -0.03, height },
      }))
      const storm = Object.assign(createScene('storm'), { rain: 0, lightning: 0 })
      storm.camera.height = 2
      for (const scene of [...seas, storm]) {
        let black = 0
        for (let t = 0; t < 120; t++) {
          ocean.render(t, scene, size)
          gl.readPixels(0, 0, size.width, size.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
          for (let i = 0; i < pixels.length; i += 4) black += pixels[i] + pixels[i + 1] + pixels[i + 2] < 12
        }
        holes.push(black)
      }
      // Without a boat there is none to follow.
      let apart = 0
      for (let t = 20; t < 60; t += 0.5) {
        const [still, follows] = [false, true].map((followBoat) => ocean.render(t, { ...storm, followBoat }, { width: 64, height: 36 }).height)
        apart = Math.max(apart, Math.abs(still - follows))
      }
      ocean.dispose()
      return { holes, apart }
    })
    assert.deepEqual(holes, [0, 0, 0, 0, 0])
    assert.equal(apart, 0)
  } finally {
    await browser.close()
  }
})
