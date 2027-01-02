import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  createScene, createOcean, sceneNames, setWeather, skyNames, places, setSky, boatAt, setBoatSpeed, speedboatAt, setMotorSpeed,
  sunAt, hourOf, starFrame, angularFrequency, bandTiles, spectrum, N,
} from 'nalu.js'
import { yamaha23, skiffSections } from '../web/lib/yamaha.js'
import { calibration } from '../web/lib/calibration.js'
import { rate, sampleCourse } from '../web/lib/bow.js'
import { doryWake, skiffWake, pressureSources, fineWakeGrid, broadWakeGrid, wakeGrid } from '../web/lib/wake.js'
import { resources } from '../web/lib/resources.js'
import { chapters } from '../web/guide-text.js'
import { EPOCH, TURN, epochOf, turnPerEpoch } from '../web/lib/spectrum.js'

test('all scenes have independent state and the same editable fields', () => {
  assert.deepEqual(sceneNames, ['daytime', 'sunset', 'cloudy', 'boats', 'backlit', 'storm'])
  const base = createScene()
  for (const name of sceneNames) {
    const a = createScene(name), b = createScene(name)
    assert.deepEqual(Object.keys(a).sort(), Object.keys(base).sort())
    assert.equal(a.capeDory, name === 'boats')
    assert.equal(a.motorBoat, false)
    assert.equal(a.followBoat, a.capeDory)
    a.throttle.push({ time: 0 })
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

test('waves keep their phase on a clock that runs for decades', () => {
  for (const omega of [0.37, 2.2, 31.4, 160].map(Math.fround)) {
    const turn = turnPerEpoch(omega)
    // From one moment to the next across an epoch, the phase moves on by omega times the step.
    for (const t of [EPOCH, 86400 * 365, 1.8e9]) {
      const phase = (seconds) => {
        const { epoch, within } = epochOf(seconds)
        assert.ok(within >= 0 && within < EPOCH)
        return omega * within + (2 * Math.PI * Number((BigInt(turn) * BigInt(epoch)) % BigInt(TURN))) / TURN
      }
      const at = Math.ceil(t / EPOCH) * EPOCH
      const step = phase(at + 0.25) - phase(at - 0.25) - omega / 2
      assert.ok(Math.abs(Math.sin(step / 2)) < 1e-5, `${omega} rad/s at ${t} s`)
    }
  }
  assert.equal(epochOf(-1).within, EPOCH - 1)
})

test('Boats uses the Sailing water and sky calibration', () => {
  const { height, sim, ...sea } = calibration.sailing
  const scene = createScene('boats')
  for (const [key, value] of Object.entries(sea)) assert.deepEqual(scene[key], value, key)
  for (const [key, value] of Object.entries(sim)) assert.deepEqual(scene.sim[key], value, key)
})

test('both hulls have the same course and speed control, independent of the viewer', () => {
  const scene = createScene('boats')
  const motor = createScene('speedboat')
  assert.deepEqual(scene, createScene('sailing'))
  assert.deepEqual(motor, { ...scene, motorBoat: true, capeDory: false })
  assert.equal((boatAt(0, scene)[3] * 3600 / 1852).toFixed(1), '7.0')
  assert.ok(scene.foamLifetime > 0)
  setBoatSpeed(scene, 1.25, 5)
  setMotorSpeed(motor, 1.25, 5)
  for (const t of [-4, 0, 1.25, 3, 11])
    assert.deepEqual(boatAt(t, scene), speedboatAt(t, motor))
  const initial = boatAt(0, scene)
  scene.camera.pos = [17, 42]
  assert.deepEqual(boatAt(0, scene), initial)
  assert.notDeepEqual(boatAt(3, scene), initial)
  assert.deepEqual(scene.camera.pos, [17, 42])
})

test('the Yamaha has a 23 ft hull and a separate outboard behind the transom', () => {
  const { verts, indices } = yamaha23()
  assert.equal(verts.length % 10, 0)
  assert.equal(indices.length % 3, 0)
  assert.ok(verts.every(Number.isFinite))
  assert.ok(indices.every(i => Number.isInteger(i) && i >= 0 && i < verts.length / 10))
  const band = [], motor = []
  for (let i = 0; i < verts.length; i += 10) {
    if (verts[i + 6] === 1 && verts[i + 7] === 0.57) band.push(verts[i + 2])
    if (verts[i + 2] < -3.7) motor.push(verts[i + 1])
  }
  assert.ok(Math.abs(Math.max(...band) - Math.min(...band) - 23 * 0.3048) < 1e-6)
  assert.ok(Math.min(...motor) < -0.25 && Math.max(...motor) > 0.8)
})

test('the water cut uses the same chine and rail stations as the Yamaha', () => {
  const { verts } = yamaha23()
  const sections = skiffSections()
  const skin = new Set()
  for (let i = 0; i < verts.length; i += 10)
    skin.add(verts.slice(i, i + 3).map(v => v.toFixed(4)).join())
  for (let i = 0; i < sections.length; i += 4) {
    const [z, width, chine, rim] = sections.subarray(i, i + 4)
    if (i) assert.ok(z > sections[i - 4])
    for (const [x, y] of [[0.858 * width, chine], [width, rim - 0.038]])
      assert.ok(skin.has([x, y, z].map(v => v.toFixed(4)).join()))
  }
})

test('both hulls place sources at the immersed entry and run', () => {
  for (const { waterline, pressure } of [doryWake, skiffWake]) {
    const [beam, length, draft] = waterline
    const [bow, stern, fore, aft] = pressure
    assert.ok(bow > 0 && stern < 0 && bow - stern <= length)
    assert.ok(draft > 0 && fore > 0 && aft > 0 && Math.max(fore, aft) <= beam)
  }
  assert.ok(doryWake.waterline[2] > skiffWake.waterline[2])
  assert.equal(doryWake.waterline[3], 0)
  assert.ok(skiffWake.waterline[3] < skiffWake.pressure[1])
  assert.equal(createScene('sailing').wakeTurbulence, 1)
  assert.equal(createScene('speedboat').wakeTurbulence, 1)
})

test('a square transom sheds water and deeper slices contribute less', () => {
  const slice = widths => widths.map(x => [-x, x])
  const top = slice([1, 1, 1, 1, 1]), bottom = slice([0, 0, 1, 0, 0])
  const hull = { from: -2, to: 2, draft: 1, sides: [top] }
  assert.deepEqual(pressureSources(hull).pressure, [2, -2, 1, 1])
  const [bow, stern] = pressureSources({ ...hull, sides: [top, bottom] }).pressure
  assert.equal(bow, -stern)
  assert.ok(bow > (2 + 0.5) / 2 && bow < 2)
})

test('the shared course crosses itself and reports the velocity along its tangent', () => {
  const scene = createScene('speedboat')
  scene.motorSpeed = 11.5
  const scale = Math.hypot(30, 19) / scene.motorSpeed
  const crossing = Math.PI * scale
  const dt = 1e-4
  for (const t of [-10, 0, crossing, crossing + Math.PI * scale / 2, crossing + Math.PI * scale]) {
    const [x, z, heading, speed] = speedboatAt(t, scene)
    const past = speedboatAt(t - dt, scene), future = speedboatAt(t + dt, scene)
    assert.ok(Math.abs((future[0] - past[0]) / (2 * dt) - speed * Math.sin(heading)) < 1e-6)
    assert.ok(Math.abs((future[1] - past[1]) / (2 * dt) - speed * Math.cos(heading)) < 1e-6)
    assert.ok(Math.abs(x) <= 30 && Math.abs(z) <= 9.5)
  }
  const first = speedboatAt(crossing, scene), second = speedboatAt(crossing + Math.PI * scale, scene)
  assert.ok(Math.hypot(...first.slice(0, 2), ...second.slice(0, 2)) < 1e-10)
  assert.ok(Math.abs(first[2] - second[2]) > 1)
  assert.ok(speedboatAt(crossing + Math.PI * scale / 2, scene)[3] < first[3])
})

test('a straight course holds its heading through changes of speed, and the broad wake keeps up', () => {
  const scene = createScene('sailing')
  assert.equal(scene.course, null)
  scene.course = 34
  scene.motorSpeed = 4
  setBoatSpeed(scene, 10, 15)
  const heading = 34 * Math.PI / 180
  for (const t of [-12, 0, 5, 10, 11.7, 7200]) {
    const [x, z, angle, speed] = boatAt(t, scene)
    const distance = t < 10 ? 4 * t : 40 + 15 * (t - 10)
    assert.ok(Math.abs(x - distance * Math.sin(heading)) < 1e-8 && Math.abs(z - distance * Math.cos(heading)) < 1e-8)
    assert.equal(angle, heading)
    assert.equal(speed, t < 10 ? 4 : 15)
    // The hull and at least a hundred metres of its wake are inside, clear of the faded edge.
    const [u, v, span] = broadWakeGrid([x, z, angle], scene)
    assert.ok(Number.isInteger(u) && Number.isInteger(v))
    for (const d of [7, -100])
      for (const at of [x + d * Math.sin(heading) - u, z + d * Math.cos(heading) - v])
        assert.ok(Math.abs(at) < 0.45 * span, `${d} m along the course at ${t} s`)
  }
  assert.deepEqual(broadWakeGrid(boatAt(40, createScene('boats')), createScene('boats')), wakeGrid)
})

test('changing throttle preserves earlier wake samples and never moves the hull instantly', () => {
  const scene = createScene('speedboat')
  const at = t => speedboatAt(t, scene)
  const before = at(-1), stop = at(3).slice(0, 3)
  setMotorSpeed(scene, 3, 0)
  assert.deepEqual(at(6), [...stop, 0])
  setMotorSpeed(scene, 8, 5)
  setMotorSpeed(scene, 8, 8)
  assert.deepEqual(at(8).slice(0, 3), stop)
  assert.notDeepEqual(at(10).slice(0, 3), stop)
  assert.deepEqual(at(7), [...stop, 0])
  assert.deepEqual(at(-1), before)
  assert.throws(() => setMotorSpeed(scene, 2, -1), RangeError)
})

test('a sudden stop never changes the speed or position of an old wave source', () => {
  const scene = createScene('boats'), stop = 1.704
  scene.motorSpeed = 11.5
  const at = t => boatAt(t, scene)
  const history = new Float32Array(4 * rate * 3)
  const tick = Math.floor(stop * rate)
  const original = Float32Array.from(at(tick / rate))
  setBoatSpeed(scene, stop, 0)
  for (let i = 0; i < 240; i++) {
    const t = stop + i / 120
    const sample = sampleCourse(history, t, at)
    const offset = 4 * (sample.tick - tick)
    assert.deepEqual(history.slice(offset, offset + 4), original)
    assert.equal(history[offset - 1], 0)
    assert.ok(Math.abs((sample.tick - sample.phase) / rate - t) < 1e-12)
  }
})

test('the fine wake follows the hull between history ticks and stays put after a stop', () => {
  const scene = createScene('boats')
  scene.motorSpeed = 11.5
  const stop = 5.137
  setBoatSpeed(scene, stop, 0)
  // In hull coordinates the grid centre should stay the same distance
  // astern, even through a turn and a wrap of the heading.
  const gridAt = t => fineWakeGrid(boatAt(t, scene))
  const [cx, cz] = gridAt(0)
  const aft = Math.hypot(cx, cz)
  for (let t = 0; t < stop; t += 1 / 120) {
    const [x, z, heading] = boatAt(t, scene)
    const [u, v, span] = gridAt(t)
    assert.ok(Math.abs(x - u - aft * Math.sin(heading)) < 1e-10)
    assert.ok(Math.abs(z - v - aft * Math.cos(heading)) < 1e-10)
    for (const { pressure: [bow, stern] } of [doryWake, skiffWake])
      assert.ok(Math.max(Math.abs(aft + bow), Math.abs(aft + stern)) < span / 2)
  }
  assert.deepEqual(gridAt(stop + 4), gridAt(stop))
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
