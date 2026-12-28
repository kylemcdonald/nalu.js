// The simulated sky as the ocean uses it: which sky each scene has, and what the water
// needs from it (its picture, its dome for reflections, the sun, and the camera's response).
import { createSky } from './sky-sim.js'
import { adapt } from './sky-night.js'
import { northOf } from './sky-place.js'

const rad = Math.PI / 180

export async function linkSky(gl, gpu, cumulus) {
  const sky = await createSky(gl, gpu, { cumulus })
  const first = new Map() // how bright each sky is before anything about it is changed
  function meter() {
    const v = sky.read(sky.light).map((x) => x / sky.boost)
    return { air: sky.meter(), sea: [...v.slice(4, 7)], sky: 0.2126 * v[8] + 0.7152 * v[9] + 0.0722 * v[10] }
  }
  let last = null,
    lastTime = 0
  // Three rows from physical light to the camera's own, as record() in sky-lens.glsl.
  function response(s, gain, wideMix = +(s.response === 1 || s.response === 2)) {
    const k = gain * 2 ** s.exposure
    const white = [2 ** (s.warmth + s.tint / 2), 2 ** (-s.tint / 2), 2 ** (-s.warmth + s.tint / 2)]
    let m = [0, 1, 2].map((r) => [0, 1, 2].map((c) => (r === c ? k * white[c] : 0)))
    for (let c = 0; c < 3; c++) m[1][c] += s.blueHue * (m[2][c] - m[0][c])
    const grey = [0, 1, 2].map((c) => 0.2126 * m[0][c] + 0.7152 * m[1][c] + 0.0722 * m[2][c])
    m = m.map((row) => row.map((v, c) => grey[c] + (v - grey[c]) * s.colour))
    if (!wideMix) return m
    // The camera's own primaries, BT.2020.
    const wide = [[0.6274, 0.3293, 0.0433], [0.0691, 0.9195, 0.0114], [0.0164, 0.088, 0.8956]]
    return wide.map((row, i) => [0, 1, 2].map((c) => {
      const value = row.reduce((sum, v, j) => sum + v * m[j][c], 0)
      return (1 - wideMix) * m[i][c] + wideMix * value
    }))
  }
  const same = (a, b) => sky.air.every((k) => a[k] === b[k])
  // Draw the sky for one frame of the ocean. `view` is the ocean's camera.
  function render(id, p, base, t, view, w, h, stage) {
    const s = p.sim,
      turn = p.simHeading * rad
    // The sky is soft, so it needs no more lines than this on a finer screen.
    const lines = Math.min(h, p.skyLines ?? 1080),
      width = Math.round((w * lines) / h)
    // Build a new sky at once. Its parts otherwise change over some frames.
    const jumped = id + s.sky !== last || t < lastTime - 0.2 || t > lastTime + 2 || p.seek
    const [x, z] = view.boat
    const camera = {
      pitch: view.pitch, roll: view.roll, level: view.level, focal: view.focal, aspect: w / h, spin: view.spin + turn,
      // A few metres change nothing overhead, and a steady height keeps the tables of the air.
      height: view.height < 12 ? 4 : view.height,
      zenith: p.camera.zenith, lift: p.camera.lift,
      x: x * Math.cos(turn) + z * Math.sin(turn),
      z: z * Math.cos(turn) - x * Math.sin(turn),
    }
    const now = p.simStart + t
    const draw = (params, settle) =>
      sky.render(params, now, camera, {
        separate: !!p.separateClouds, moisture: p.cloudMoisture, width, height: lines,
        // Through a long lens, draw distant clouds at full size with more
        // steps, or the thin band flickers as the camera turns.
        ...(p.separateClouds
          ? { scale: p.cloudScale ?? .65, steps: p.cloudSteps ?? 108 }
          : view.focal > 1100 ? { scale: 1, steps: 150 } : { scale: 0.5, steps: lines > 900 ? 90 : lines > 640 ? 76 : 62 }), settle, stage,
      })
    // The aerial composite applies the volume after the terrain. A fixed
    // camera response also avoids metering a different sky at each altitude.
    if (p.separateClouds) {
      const scene = draw(s, jumped ? 2 : 1)
      last = id + s.sky
      lastTime = t
      const [simR, simG, simB] = response(s, 1 / sky.boost)
      gl.bindVertexArray(null)
      return {
        simScene: scene.t, simDome: sky.dome.t, simLight: sky.light.t, simLow: sky.low?.t,
        simDeck: sky.deck?.t, simProjection: sky.projection?.t, deckTime: sky.deckTime,
        simIce: sky.iceMap.t,
        simShadow: sky.shadowMap.t, shadowOrigin: sky.shadowOrigin,
        transmission: sky.transmission?.t,
        surfaceSpan: sky.transmission ? sky.surfaceSpan : 0,
        simR, simG, simB, simTurn: turn, rods: 0, simBody: [1, 1, 1], aboveClouds: false,
      }
    }
    if (!first.has(id)) {
      draw(base.sim, 2)
      first.set(id, meter())
    }
    const scene = draw(s, jumped ? 6 : 1)
    last = id + s.sky
    lastTime = t
    const own = first.get(id),
      borrowed = s.sky !== base.sim.sky,
      key = id + s.sky
    // Another scene's sky is first exposed to be as bright as this scene's own.
    if (borrowed && !first.has(key)) first.set(key, { ...meter(), params: structuredClone(s) })
    const start = borrowed ? first.get(key) : own
    // After that the lens opens as the air darkens, as far as `follow` lets it.
    const usualFor = (source, sample) => response(source.sim, 1)
      .map((row) => row.reduce((sum, v, c) => sum + v * sample.sea[c], 0))
    const usual = usualFor(base, own)
    const eye = same(s, start.params ?? base.sim) ? { gain: 1, rods: 0 } : adapt(start.air, sky.meter(), s)
    const gain = (borrowed ? own.sky / Math.max(start.sky, 1e-9) : 1) * eye.gain
    const [simR, simG, simB] = response(s, gain / sky.boost)
    gl.bindVertexArray(null)
    return {
      simScene: scene.t, simDome: sky.dome.t, simLight: sky.light.t, simLow: (sky.low ?? sky.light).t,
      surfaceSpan: 0, shadowOrigin: [0, 0],
      simR, simG, simB, simTurn: turn,
      rods: eye.rods,
      simBody: usual.map((v) => 1 / Math.max(v, 1e-9)),
      aboveClouds: s.low && camera.height > 1000 * s.lowBase,
    }
  }
  return { render, get settling() { return sky.settling } }
}
// What the rest of the ocean takes from a scene's simulated sky.
export const underSky = (p) => ({
  sunX: p.sim.sunAzimuth - p.simHeading,
  north: northOf(p.sim) - p.simHeading,
  response: p.sim.response,
  falloff: p.sim.falloff,
  glint: p.glint * (p.mirror.glintGain ?? 1),
  lowTint: p.mirror.lowTint,
  lowGain: p.mirror.lowGain,
  midTint: p.mirror.midTint,
  midGain: p.mirror.midGain,
  zenithTint: p.mirror.zenithTint,
})
