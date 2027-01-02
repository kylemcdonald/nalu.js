// The height of the water under the eye, worked out in the page from the same waves that the
// graphics card turns into maps. Nothing is read back from the card, so no frame waits for it,
// and the first picture after a jump in time already knows how high the sea stands.
import { N, trainTile, bandTiles, epochOf } from './spectrum.js'

// Waves too small to lift the surface by a few millimetres between them are left out. The
// search for the right point of the sea makes do with the few strongest.
const SLIGHT = 0.004, MOST = 1536, FEW = 384
// A table of cosines. A quarter turn on, it holds minus the sines.
const TURN = 8192, QUARTER = TURN / 4, STEP = TURN / (2 * Math.PI)
const wave = Float32Array.from({ length: TURN + QUARTER }, (_, i) => Math.cos(i / STEP))
const WIDTH = 10 // numbers to a wave
export const HIGH = 0.5 // metres; the standard deviation of a high sea

// The strongest waves of each band: [kx, kz, height, frequency, turns per epoch, phase], the
// heading (x, z), and the slopes that the maps, with their finite grid, make of them.
export function strongest(data, p) {
  const tiles = bandTiles(p), bands = []
  for (const c of [0, 1, 2, 4]) {
    const first = 4 * N * N * c
    if (first >= data.length) continue
    // Count the energy by size, to find the size from which waves matter.
    const sizes = new Float64Array(256), tally = new Uint32Array(256)
    const sizeOf = (e) => Math.max(0, Math.min(255, Math.floor(200 + 6 * Math.log2(e))))
    let total = 0
    for (let n = first; n < first + 4 * N * N; n += 4) {
      const e = data[n] * data[n] + data[n + 1] * data[n + 1]
      if (!e) continue
      const s = sizeOf(e)
      sizes[s] += 0.5 * e
      tally[s]++
      total += 0.5 * e
    }
    if (total < SLIGHT ** 2) continue
    let least = 255, count = tally[255], left = total - sizes[255], few = 0, strong = 0
    while (least > 0 && left > SLIGHT ** 2 && count + tally[least - 1] <= MOST) {
      count += tally[--least]
      left -= sizes[least]
      if (count <= FEW) few = count, strong = least
    }
    if (!few) few = count, strong = least
    const tile = c === 4 ? trainTile : tiles[c], unit = (2 * Math.PI) / tile, step = tile / N
    const list = new Float64Array(WIDTH * count)
    let front = 0, back = few
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const n = first + 4 * (i + N * j), e = data[n] * data[n] + data[n + 1] * data[n + 1]
        if (!e) continue
        const s = sizeOf(e)
        if (s < least) continue
        const x = (i >= N / 2 ? i - N : i) * unit, z = (j >= N / 2 ? j - N : j) * unit, k = Math.hypot(x, z)
        // The maps hold their values at the centres of their pixels.
        const phase = Math.atan2(data[n + 1], data[n]) - ((x + z) * step) / 2
        list.set([x, z, Math.sqrt(e), data[n + 2], data[n + 3], phase, x / k, z / k,
          Math.sin(x * step) / step, Math.sin(z * step) / step], WIDTH * (s < strong ? back++ : front++))
      }
    bands.push({ c, list, few, count, scale: Math.max(0.00001, Math.sqrt(total)) })
  }
  return bands
}
// How far each wave has turned at a moment.
function advance(band, epoch, within) {
  const { list, count } = band
  band.phase ??= new Float64Array(count)
  for (let i = 0, n = 0; i < count; i++, n += WIDTH) {
    const past = (Math.imul(list[n + 4], epoch) & 0xffffff) / 16777216
    band.phase[i] = (list[n + 5] - list[n + 3] * within) * STEP - past * TURN
  }
}
const ramp = (a, b, x) => ((x = Math.max(0, Math.min(1, (x - a) / (b - a)))), x * x * (3 - 2 * x))
// Height, the way the water is carried (x, z) and how those change along x and z, all in the
// frame of the band, with the crests shaped as in crest.glsl.
const sum = new Float64Array(8)
function read(band, x, z, focus, count) {
  const { list, phase } = band
  x *= STEP
  z *= STEP
  let h = 0, dx = 0, dz = 0, xx = 0, xz = 0, zx = 0, zz = 0
  for (let i = 0, n = 0; i < count; i++, n += WIDTH) {
    const turn = (list[n] * x + list[n + 1] * z + phase[i]) & (TURN - 1), high = list[n + 2]
    const c = high * wave[turn], s = high * wave[turn + QUARTER] // s is minus the sine
    const a = list[n + 6], b = list[n + 7], ca = -c * a, cb = -c * b
    h += c
    dx += a * s
    dz += b * s
    xx += ca * list[n + 8]
    xz += ca * list[n + 9]
    zx += cb * list[n + 8]
    zz += cb * list[n + 9]
  }
  if (focus > 0) {
    const pressed = 0.5 * (Math.hypot(xx - zz, zx + xz) - xx - zz)
    const around = dx * dx + dz * dz
    const envelope = Math.sqrt(2 * band.scale ** 2 + 0.42 * (h * h + around))
    const squeeze = ramp(0.005, 0.19, pressed)
    const more = 1 + focus * ((0.31 * h) / envelope + 0.14 * squeeze) * (1 - ramp(0.18, 0.38, pressed))
    h += focus * ((0.27 * (h * h - around)) / envelope + 0.23 * squeeze * Math.max(0, h) - 0.041 * band.scale)
    dx *= more
    dz *= more
  }
  sum[0] = h
  sum[1] = dx
  sum[2] = dz
  // How much the sideways motion presses the surface together, as in normal.glsl.
  sum[3] = xx
  sum[4] = zz
  sum[5] = xz * zx
  return sum
}
// The same way around as turn() in common.glsl.
const turned = (a, x, z) => [Math.cos(a) * x + Math.sin(a) * z, Math.cos(a) * z - Math.sin(a) * x]

export const TALLEST = 6.5 // times the standard deviation of a sea; no focused crest reaches higher
const roughness = (bands) => Math.sqrt(bands.reduce((sum, b) => sum + b.scale ** 2, 0))
// The height of the sea at params.boat, as heave.glsl would carry it there. `rough` makes do with
// the strongest waves until the last round.
export function seaUnder(bands, params, rough = false) {
  const { swellAngle, swellSharp = 0, swellDrift = 0, drift = 0, chop = 0, rippleStrain = 0, advection = 0 } = params
  const [wind, ripples, swell, train] = [0, 1, 2, 4].map((c) => bands.find((b) => b.c === c))
  for (const band of bands) advance(band, params.epoch, params.seedTime)
  const [X, Z] = params.boat
  let x = X, z = Z, height = 0
  // Waves also move sideways, so look for the point of the sea that has been carried here.
  // In a high sea every wave counts for that too: it is steep enough to magnify what is missed.
  const ROUNDS = rough ? 3 : 5, exact = !rough && roughness(bands) > HIGH ? 3 : 1
  for (let i = 1; i <= ROUNDS; i++) {
    const part = (band) => (i <= ROUNDS - exact ? band.few : band.count)
    let sx = 0, sz = 0, px = x, pz = z
    height = 0
    if (swell) {
      const s = read(swell, ...turned(-swellAngle, x, z), swellSharp, part(swell))
      height += s[0]
      ;[sx, sz] = turned(swellAngle, s[1], s[2])
      px -= swellDrift * sx
      pz -= swellDrift * sz
    }
    let [qx, qz] = turned(0.274, px, pz)
    if (drift > 0) {
      const a = qx, b = qz
      qx += drift * (23 * Math.sin(b * 0.0131 + a * 0.021) + 6.2 * Math.sin(a * 0.066 - b * 0.044) + 1.36 * Math.cos(b * 0.37 + a * 0.21))
      qz += drift * (19 * Math.sin(a * 0.0173 + b * 0.0087) + 7.7 * Math.sin(b * 0.054 - a * 0.044) + 1.09 * Math.cos(a * 0.37 + b * 0.21))
    }
    let wx = 0, wz = 0, pressed = 0
    if (wind) {
      const w = read(wind, qx, qz, params.crestFocus, part(wind))
      height += w[0]
      wx = chop * w[1]
      wz = chop * w[2]
      pressed = 1 - (1 + chop * w[3]) * (1 + chop * w[4]) + chop * chop * w[5]
    }
    if (ripples) {
      const r = read(ripples, ...turned(-0.49, qx - advection * wx, qz - advection * wz), params.rippleFocus, part(ripples))
      const more = Math.max(0.42, Math.min(1.65, 1 + rippleStrain * pressed))
      height += more * r[0]
      const [rx, rz] = turned(0.49, r[1], r[2])
      wx += more * params.rippleChop * rx
      wz += more * params.rippleChop * rz
    }
    if (train) {
      let [a, b] = turned(-params.trainAngle, x, z)
      const bend = ramp(0, 0.3, params.trainSpread), c = a, d = b
      a += bend * (4.1 * Math.sin(c * 0.015 + d * 0.009) + 2.6 * Math.sin(d * 0.026 - c * 0.011))
      b += bend * (3.7 * Math.sin(d * 0.015 + c * 0.009) + 2.6 * Math.sin(c * 0.026 - d * 0.011))
      height += read(train, a, b, 0, part(train))[0]
    }
    ;[wx, wz] = turned(-0.274, wx, wz)
    x = X - wx - swellSharp * sx
    z = Z - wz - swellSharp * sz
  }
  return height
}

// In a high sea a crest rises by metres within a moment. An eye in its way has to be lifted in
// good time, and gently. The highest water within WINDOW beats of a moment is never below the
// water at that moment, and neither is its average over as many beats. The average is smooth.
// Heights are looked up at fixed moments, so every picture finds the same ones. `path` says where
// the eye is at a time, if it travels.
const BEAT = 0.2, WINDOW = 5 // seconds; beats each way
// What seaUnder() reads besides the waves, the time and the place.
const SHAPE = ['swellAngle', 'swellSharp', 'swellDrift', 'drift', 'chop', 'crestFocus', 'rippleFocus', 'rippleChop',
  'rippleStrain', 'advection', 'trainAngle', 'trainSpread']
export function rideOver(bands, params, t, waveEpoch, clear, path = () => [0, 0]) {
  // Nothing to do in a calmer sea or over the highest crest.
  const rms = roughness(bands), { height } = params
  if (rms < HIGH || height > clear + TALLEST * rms) return height
  const key = [waveEpoch, ...SHAPE.map((name) => params[name])].join(), beat = t / BEAT, now = Math.floor(beat)
  const known = bands.near?.key === key ? bands.near.heights : new Map(), here = path(t)
  const heights = new Map(), over = []
  for (let k = now - 2 * WINDOW; k <= now + 1 + 2 * WINDOW; k++) {
    // An eye that travels with a boat meets each crest further along its way.
    const there = path(k * BEAT), boat = params.boat.map((x, i) => x - here[i] + there[i])
    let look = known.get(k)
    if (!look || Math.hypot(look.boat[0] - boat[0], look.boat[1] - boat[1]) > 0.01) {
      const { epoch, within } = epochOf(k * BEAT + waveEpoch)
      look = { boat, water: seaUnder(bands, { ...params, boat, epoch, seedTime: within }, true) }
    }
    heights.set(k, look)
    over.push(Math.max(height, look.water + clear))
  }
  bands.near = { key, heights }
  let sum = 0, weights = 0
  for (let m = now - WINDOW; m <= now + 1 + WINDOW; m++) {
    const off = (m - beat) / WINDOW
    if (Math.abs(off) >= 1) continue
    const weight = 1 + Math.cos(Math.PI * off), i = m - now + 2 * WINDOW
    sum += weight * Math.max(...over.slice(Math.max(0, i - WINDOW), i + WINDOW + 1))
    weights += weight
  }
  return sum / weights
}
