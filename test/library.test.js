import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  createScene, createOcean, sceneNames, setWeather, skyNames, places, setSky,
  sunAt, hourOf, starFrame, angularFrequency, bandTiles, spectrum, N,
} from 'nalu.js'
import { yachtAt } from '../web/lib/scenes.js'
import { resources } from '../web/lib/resources.js'
import { chapters } from '../web/guide-text.js'

test('all four scenes have independent state and the same editable fields', () => {
  assert.deepEqual(sceneNames, ['daytime', 'sunset', 'cloudy', 'sailing'])
  const base = createScene()
  for (const name of sceneNames) {
    const a = createScene(name), b = createScene(name)
    assert.deepEqual(Object.keys(a).sort(), Object.keys(base).sort())
    assert.equal(a.capeDory, name === 'sailing')
    a.camera.pos[0]++
    a.tiles[1]++
    a.sim.lowShift[0]++
    a.bodyColor[0]++
    assert.deepEqual(b, createScene(name))
    assert.notDeepEqual(a.camera, b.camera)
    assert.notDeepEqual(a.tiles, b.tiles)
    assert.notDeepEqual(a.bodyColor, b.bodyColor)
    assert.notDeepEqual(a.sim.lowShift, b.sim.lowShift)
  }
  assert.throws(() => createScene('toString'), RangeError)
})

test('changing weather respects a chosen place, day and local time', () => {
  const p = createScene('sunset')
  setSky(p.sim, 'place', 'cowes')
  setSky(p.sim, 'day', 180)
  setSky(p.sim, 'hour', 13)
  const { sunElevation, sunAzimuth } = p.sim
  for (const weather of Object.keys(skyNames)) {
    setWeather(p, weather)
    assert.equal(p.sim.sky, weather)
    assert.equal(p.sim.place, 'cowes')
    assert.equal(p.sim.day, 180)
    assert.equal(hourOf(p.sim), 13)
    assert.equal(p.sim.sunElevation, sunElevation)
    assert.equal(p.sim.sunAzimuth, sunAzimuth)
  }
  const prior = structuredClone(p)
  assert.throws(() => setSky(p.sim, 'place', 'unknown'), RangeError)
  assert.throws(() => setWeather(p, 'unknown'), RangeError)
  assert.deepEqual(p, prior)
})

test('all locations produce valid skies and use local daylight saving time', () => {
  const { sim } = createScene()
  assert.deepEqual(Object.values(places).map(p => p.name), [
    'Basilaki', 'Fulaga', 'Taumako', 'Polowat', 'Auckland', 'Sydney', 'Southampton/Cowes',
    'Stockholm', 'San Francisco', 'La Rochelle', 'Kiel', 'Annapolis', 'Palma de Mallorca', 'Buenos Aires',
  ])
  for (const place of Object.keys(places)) {
    setSky(sim, 'place', place)
    for (const day of [1, 180]) {
      setSky(sim, 'day', day)
      assert.ok(sunAt(sim, 12).height > sunAt(sim, 0).height)
      for (const row of starFrame(sim)) assert.ok(Math.abs(Math.hypot(...row) - 1) < 1e-10)
    }
  }
  // The Solent's solar noon falls close to 13:00 in summer and 12:00 in winter.
  setSky(sim, 'place', 'cowes')
  assert.ok(sunAt(sim, 13).height > sunAt(sim, 12).height)
  setSky(sim, 'day', 1)
  assert.ok(sunAt(sim, 12).height > sunAt(sim, 13).height)
})

test('spectra are finite and repeatable at each wave scale', () => {
  for (const name of sceneNames) {
    const p = createScene(name)
    const modes = spectrum(p)
    assert.equal(modes.length % (N * N * 4), 0)
    assert.ok(modes.every(Number.isFinite))
    assert.ok(modes.some(x => x !== 0))
    assert.deepEqual(modes, spectrum(p))
    assert.ok(bandTiles(p).every(length => length > 0))
  }
  assert.equal(angularFrequency(0), 0)
  assert.ok(angularFrequency(2) > angularFrequency(1))
})

test('Cape Dory moves independently of the viewer', () => {
  const scene = createScene('sailing')
  const initial = yachtAt(0)
  scene.camera.pos = [17, 42]
  assert.deepEqual(yachtAt(0), initial)
  assert.notDeepEqual(yachtAt(3), initial)
  assert.deepEqual(scene.camera.pos, [17, 42])
})

test('unsupported contexts fail before allocating, and allocations are released once', async () => {
  await assert.rejects(createOcean({ getContext: () => null }), /WebGL 2/)
  const deleted = []
  const gpu = resources({ createTexture: () => ({}), deleteTexture: x => deleted.push(x) })
  const a = gpu.create('Texture'), b = gpu.create('Texture')
  gpu.release(a)
  gpu.dispose()
  gpu.dispose()
  assert.deepEqual(deleted, [a, b])
  assert.throws(() => gpu.create('Texture'), /disposed/)
})

test('each guide excerpt points to live renderer code', async () => {
  for (const chapter of chapters) {
    for (const [file, start, end] of chapter.code) {
      const src = await readFile(new URL('../web/lib/' + file, import.meta.url), 'utf8')
      const first = src.indexOf(start)
      assert.ok(first >= 0 && src.indexOf(end, first) >= 0, chapter.slug + ' / ' + file)
    }
  }
})
