import { N, STEP, AHEAD } from './wake.js'

// The waves that a hull makes, from the shape it has under water. Linear theory of a ship in
// steady motion on deep water (Michell 1898, in the form for any thin sources): every level
// slice of a hull pushes water aside at its bow and lets it close at its stern. In Fourier
// space the free surface answers each wavenumber at once, and the V of a wake, the waves
// across it and the interference between sources all follow from that.
const g = 9.81

const cosines = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N)),
  sines = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / N)),
  reversed = Uint16Array.from({ length: N }, (_, i) => {
    let r = 0
    for (let b = 1; b < N; b <<= 1) r = (r << 1) | (i & b ? 1 : 0)
    return r
  })
function line(re, im, start, stride, sign) {
  for (let i = 0; i < N; i++) {
    const j = reversed[i]
    if (j <= i) continue
    const a = start + i * stride,
      b = start + j * stride
    let t = re[a]
    re[a] = re[b]
    re[b] = t
    t = im[a]
    im[a] = im[b]
    im[b] = t
  }
  for (let half = 1; half < N; half *= 2)
    for (let k = 0; k < half; k++) {
      const c = cosines[(k * N) / (2 * half)],
        s = sign * sines[(k * N) / (2 * half)]
      for (let i = k; i < N; i += 2 * half) {
        const a = start + i * stride,
          b = a + half * stride
        const x = re[b] * c - im[b] * s,
          y = re[b] * s + im[b] * c
        re[b] = re[a] - x
        im[b] = im[a] - y
        re[a] += x
        im[a] += y
      }
    }
}
// Forward with sign -1, backward with 1; rows run across the boat.
function transform(re, im, sign) {
  for (let j = 0; j < N; j++) line(re, im, j * N, 1, sign)
  for (let i = 0; i < N; i++) line(re, im, i, N, sign)
}
// How much of each cell a slice covers.
function footprint(hull, side) {
  const out = new Float32Array(N * N),
    n = side.length
  for (let j = 0; j < N; j++) {
    const z = j * STEP[1] + AHEAD - N * STEP[1],
      u = ((z - hull.from) / (hull.to - hull.from)) * (n - 1)
    if (u <= 0 || u >= n - 1) continue
    const i = Math.floor(u),
      at = (k) => side[i][k] + (u - i) * (side[i + 1][k] - side[i][k]),
      lo = at(0) / STEP[0] + N / 2,
      hi = at(1) / STEP[0] + N / 2
    for (let k = Math.floor(lo - 0.5); k <= hi + 0.5; k++) out[j * N + k] = Math.max(0, Math.min(hi, k + 0.5) - Math.max(lo, k - 0.5))
  }
  return out
}
const wave = (i, k) => ((i < N / 2 ? i : i - N) * 2 * Math.PI) / (N * STEP[k])

// What does not depend on speed: the hull's slices, each weakened by its depth.
function prepare(hulls) {
  const re = new Float32Array(N * N),
    im = new Float32Array(N * N),
    level = new Float32Array(N * N)
  for (const hull of hulls)
    hull.sides.forEach((side, s) => {
      const a = footprint(hull, side)
      if (!s) a.forEach((v, i) => (level[i] = Math.max(level[i], v)))
      const b = new Float32Array(N * N),
        depth = (hull.draft * (s + 0.5)) / hull.sides.length,
        thick = hull.draft / hull.sides.length
      transform(a, b, -1)
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const w = thick * Math.exp(-Math.hypot(wave(i, 0), wave(j, 1)) * depth),
            n = j * N + i
          re[n] += w * a[n]
          im[n] += w * b[n]
        }
    })
  const beam = Math.max(...hulls.map((h) => Math.max(...h.sides[0].map(([a, b]) => b - a))))
  return { re, im, level, hulls, beam }
}
// Height, slope across, slope along and foam, for a boat at `speed` m/s.
function solve({ re, im, level, hulls, beam }, speed) {
  const out = new Float32Array(4 * N * N)
  if (speed < 0.05) return out
  const a = new Float32Array(N * N),
    b = new Float32Array(N * N),
    c = new Float32Array(N * N),
    d = new Float32Array(N * N)
  // The theory is for slender hulls. Water slips around a broad bow before it can build
  // the shortest waves, so those are held back by the beam.
  const blunt = 0.05 + 0.075 * beam
  const fade = 0.05 * Math.max(1, speed / 1.6) // waves die out over some tens of seconds
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const n = j * N + i,
        kx = wave(i, 0),
        kz = wave(j, 1),
        k = Math.hypot(kx, kz)
      if (!k) continue
      // (U kz + i fade)^2, and the answer of the surface -w2 / (g k - w2).
      const p = speed * kz,
        wr = p * p - fade * fade,
        wi = 2 * p * fade,
        dr = g * k + 0.000074 * k ** 3 - wr,
        q = Math.exp(-((k * blunt) ** 2)) / (dr * dr + wi * wi) / (N * N),
        hr = -(wr * dr - wi * wi) * q,
        hi = -(wi * dr + wr * wi) * q
      const er = hr * re[n] - hi * im[n],
        ei = hr * im[n] + hi * re[n]
      // Sideways drift of the surface: i kx phi, with phi = g eta / (i (U kz + i fade)).
      const m = p * p + fade * fade,
        ur = (g * kx * (er * p + ei * fade)) / m,
        ui = (g * kx * (ei * p - er * fade)) / m
      // Two real fields travel in one complex transform.
      a[n] = er - kx * er
      b[n] = ei - kx * ei
      c[n] = -kz * ei - ui
      d[n] = kz * er + ur
    }
  transform(a, b, 1)
  transform(c, d, 1)
  // A bow also throws water out to both sides. It lands clear of the hull still moving
  // outward, slows down, and lies there as two lines of foam that part behind the boat.
  function thrown(hull, x, z) {
    const wide = Math.max(...hull.sides[0].map(([p, q]) => q - p)),
      size = Math.sqrt(wide / 2.15),
      born = hull.from + 0.86 * (hull.to - hull.from),
      age = (born - z) / speed
    if (age < 0) return 0
    const at = Math.max(0, Math.min(1, (z - hull.from) / (hull.to - hull.from))) * (hull.sides[0].length - 1),
      station = hull.sides[0][Math.round(at)],
      peak = hull.sides[0].reduce((m, s) => [Math.min(m[0], s[0]), Math.max(m[1], s[1])], [9, -9]),
      out = 0.36 * speed * size * 4 * (1 - Math.exp(-age / 4)),
      thick = (0.1 + 0.17 * age ** 0.7) * size
    let sum = 0
    for (const side of [0, 1]) {
      const skin = z > hull.from ? station[side] : peak[side] * 0.6,
        middle = (side ? 1 : -1) * Math.max(Math.abs(skin - 0.5 * (peak[0] + peak[1])) + 0.1 * size, out) + 0.5 * (peak[0] + peak[1])
      sum += Math.exp(-(((x - middle) / thick) ** 2))
    }
    return sum * size * smooth(0, 0.35, age) * (Math.exp(-age / 7) + 1.3 * Math.exp(-age / 0.9)) * 2.6
  }
  // Foam: made where the bow and the flanks tear the surface, in the churned water behind
  // the stern, and where the hull's own waves are too steep to stand. The water carries it
  // aft past the boat and sideways, spreads it and lets it burst.
  const smooth = (x, y, v) => ((v = Math.max(0, Math.min(1, (v - x) / (y - x)))), v * v * (3 - 2 * v))
  const power = smooth(0.3, 2.4, speed) + 0.35 * smooth(2, 6, speed),
    past = STEP[1] / speed // seconds a row takes to pass
  let foam = new Float32Array(N),
    next = new Float32Array(N)
  const last = hulls.map((h) => [h.from, h.to])
  for (let j = N - 1; j >= 0; j--) {
    const z = j * STEP[1] + AHEAD - N * STEP[1],
      keep = Math.exp(-past / 5.5),
      spread = Math.min(0.24, (0.016 * STEP[1]) / STEP[0] ** 2)
    for (let i = 1; i < N - 1; i++) {
      const n = j * N + i
      const from = Math.max(1, Math.min(N - 2.001, i - (Math.max(-0.5 * speed, Math.min(0.5 * speed, d[n])) * past) / STEP[0])),
        f = Math.floor(from),
        read = (k) => foam[k] + (from - f) * (foam[k + 1] - foam[k])
      next[i] = keep * (read(f) + spread * (read(f - 1 < 0 ? 0 : f - 1) + read(Math.min(N - 2, f + 1)) - 2 * read(f)))
      const steep = Math.hypot(b[n], c[n])
      let born = 2.2 * Math.max(0, steep - 0.2)
      for (const [from, to] of last) {
        const x = (z - from) / (to - from)
        if (x < -0.04 || x > 1.02) continue
        const beside = Math.max(level[n], level[n + 1], level[n - 1], level[Math.min(N * N - 1, n + N)], level[Math.max(0, n - N)])
        if (beside > 0) born += beside * (1.2 * smooth(0.8, 0.96, x) + 0.1 + 0.5 * (1 - smooth(0, 0.07, x)))
        break
      }
      next[i] = Math.min(1.6, next[i] + power * born * STEP[1])
    }
    const swap = foam
    foam = next
    next = swap
    const rim = smooth(-50, -36, z) * (1 - smooth(6, 9, z))
    for (let i = 0; i < N; i++) {
      const n = j * N + i,
        x = Math.abs((i - N / 2) * STEP[0]),
        w = rim * (1 - smooth(15, 20, x))
      let spray = 0
      if (w > 0 && x < 9) for (const hull of hulls) spray += thrown(hull, (i - N / 2) * STEP[0], z)
      out.set([w * a[n], w * b[n], w * c[n], w * (foam[i] + power * spray)], 4 * n)
    }
  }
  return out
}

self.onmessage = async ({ data: speed }) => {
  try {
    const response = await fetch(new URL('hulls.json', import.meta.url))
    if (!response.ok) throw Error('Could not load the Cape Dory hull')
    const [hull] = await response.json()
    const field = solve(prepare(hull), speed)
    self.postMessage(field, [field.buffer])
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
